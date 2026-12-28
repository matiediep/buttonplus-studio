"""Verify LAN selection and host routing without contacting a panel."""
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from custom_components.buttonplus_studio import controller_network as lan
from custom_components.buttonplus_studio.config_flow import StudioConfigFlow


class ControllerNetwork(IsolatedAsyncioTestCase):
    """Cover native, legacy, forwarded and Docker configuration."""

    def setUp(self):
        """Use two distinct LANs and an isolated environment."""
        self.enterContext(patch.dict(lan.os.environ, {"BUTTONPLUS_HOST_ADDRESS": "", "SUPERVISOR_TOKEN": ""}))
        self.first, self.second = "192.168.1.10", "10.0.0.7"
        self.hass = SimpleNamespace(config=SimpleNamespace(language="de-DE"), async_add_executor_job=AsyncMock(return_value=False))
        self.enterContext(patch.object(lan.network, "async_reload_adapters"))
        self.adapters = self.enterContext(patch.object(lan.network, "async_get_adapters", return_value=[
            {"enabled": True, "name": "eth0", "ipv4": [{"address": self.first}, {"address": "169.254.8.8"}]},
            {"enabled": False, "name": "eth1", "ipv4": [{"address": self.second}]},
            {"enabled": True, "name": "docker0", "ipv4": [{"address": "172.17.0.1"}]},
        ]))
        self.flow = StudioConfigFlow()
        self.flow.hass = self.hass
        self.flow.context = {"source": "user"}
        self.enterContext(patch.object(self.flow, "async_set_unique_id", AsyncMock()))
        self.enterContext(patch.object(self.flow, "_abort_if_unique_id_configured"))

    async def test_native(self):
        """Create immediately, follow DHCP and avoid guessing after ambiguity."""
        result = await self.flow.async_step_user()
        data = result["data"]
        self.assertEqual(data, {"address": self.first, "network_mode": "auto"})
        self.adapters.return_value[0]["ipv4"][0]["address"] = "192.168.1.22"
        self.assertEqual(await lan._current(self.hass, data), "192.168.1.22")
        self.adapters.return_value[1]["enabled"] = True
        with patch.object(lan.network, "async_get_source_ip", return_value=self.second):
            self.assertIsNone(await lan._current(self.hass, data))
            form = await self.flow.async_step_user()
            self.assertEqual(form["data_schema"]({})["network"], self.second)
            result = await self.flow.async_step_user({"network": self.second})
            self.assertEqual(result["data"]["network_mode"], "adapter")
            self.adapters.return_value[1]["ipv4"][0]["address"] = "10.0.0.8"
            self.assertEqual(await lan._current(self.hass, result["data"]), "10.0.0.8")
            self.adapters.return_value[1]["enabled"] = False
            self.assertIsNone(await lan._current(self.hass, result["data"]))

    async def test_container(self):
        """Never trust a lone bridge IP. Require explicit forwarding or the host feed."""
        self.hass.async_add_executor_job.return_value = True
        self.assertEqual((await self.flow.async_step_user())["step_id"], "manual")
        self.assertIn("address", (await self.flow.async_step_manual({"address": "127.0.0.1"}))["errors"])
        data = (await self.flow.async_step_manual({"address": self.first, "forward": True}))["data"]
        self.assertEqual(data["network_mode"], "forward")
        lan.os.environ["BUTTONPLUS_HOST_ADDRESS"] = "file"
        self.hass.async_add_executor_job.return_value = self.second + "\n"
        self.assertEqual((await self.flow.async_step_user())["data"]["address"], self.second)
        self.assertEqual(await lan._current(self.hass, data), self.first)
        self.assertEqual(await lan._current(self.hass, {"address": self.first}), self.second)
        self.hass.async_add_executor_job.return_value = "bad"
        self.assertIsNone(await lan._current(self.hass, {"address": self.first}))

    async def test_route(self):
        """Reject a wrong same-subnet address before provisioning, except explicit NAT."""
        data = {"address": self.first}
        studio = SimpleNamespace(hass=self.hass, entry=SimpleNamespace(data=data))
        self.hass.async_add_executor_job.return_value = "192.168.1.11"
        with self.assertRaisesRegex(ValueError, r"192\.168\.1\.10.*192\.168\.1\.11"):
            await lan._pair_address(studio, "192.168.1.25")
        self.hass.async_add_executor_job.assert_awaited_once_with(lan._route, "192.168.1.25")
        data["network_mode"] = "forward"
        self.assertEqual(await lan._pair_address(studio, "192.168.1.25"), self.first)

    async def test_changed_network(self):
        """Do not advise a different source when the configuration itself is stale."""
        data = {"address": self.first, "network_mode": "auto"}
        studio = SimpleNamespace(hass=self.hass, entry=SimpleNamespace(data=data))
        self.hass.async_add_executor_job.return_value = self.first
        with patch.object(lan, "_current", return_value=None), self.assertRaisesRegex(ValueError, "niet bevestigen"):
            await lan._pair_address(studio, "192.168.1.25")
        self.hass.async_add_executor_job.side_effect = OSError()
        data["network_mode"] = "manual"
        with self.assertRaisesRegex(ValueError, "Geen netwerkroute"):
            await lan._pair_address(studio, "192.168.1.25")

    async def test_reconfigure(self):
        """A reconfiguration preserves pinned choices and remembers the old address."""
        entry = SimpleNamespace(data={"address": self.first, "network_mode": "forward"})
        self.flow.context = {"source": "reconfigure"}
        self.enterContext(patch.object(self.flow, "_get_reconfigure_entry", return_value=entry))
        update = self.enterContext(patch.object(self.flow, "async_update_reload_and_abort"))
        form = await self.flow.async_step_reconfigure()
        self.assertEqual(form["data_schema"]({})["network"], "manual")
        manual = await self.flow.async_step_reconfigure({"network": "manual"})
        self.assertTrue(manual["data_schema"]({})["forward"])
        await self.flow.async_step_manual({"address": self.second, "forward": False})
        update.assert_called_once_with(entry, data_updates={
            "previous_address": self.first, "address": self.second, "network_mode": "manual"})

    async def test_network_notices(self):
        """Show the stored address and a usable recovery step in the HA system language."""
        from custom_components.buttonplus_studio import studio_peers as peers

        for language, action in [("de-DE", "Neu konfigurieren"), ("en", "Reconfigure"),
                                 ("nl", "Herconfigureer"), ("fr", "Reconfigurer"),
                                 ("es", "Reconfigurar"), ("sv", "Reconfigure")]:
            notice = peers._network_notice(language, self.second, None, [])
            self.assertIn(action, notice)
            self.assertIn(self.second, notice)
            changed = peers._network_notice(language, self.second, self.first, ["112233"])
            self.assertIn(self.first, changed)
            self.assertIn("112233", changed)
            self.assertIn("CONFIG", changed)
            self.assertIsNone(peers._network_notice(language, self.first, self.first, []))

    async def test_monitor(self):
        """Warn once for an old callback and clear the message after a fresh pairing."""
        from unittest.mock import Mock
        from custom_components.buttonplus_studio import studio_peers as peers

        entry = SimpleNamespace(data={"address": self.second, "network_mode": "auto"})
        self.hass.config_entries = Mock()
        self.hass.config_entries.async_update_entry.side_effect = lambda entry, data: setattr(entry, "data", data)
        record = {"transport": "http"}
        studio = SimpleNamespace(hass=self.hass, entry=entry, data={"panels": {"112233": record}})
        notice = self.enterContext(patch.object(peers.persistent_notification, "async_create"))
        dismiss = self.enterContext(patch.object(peers.persistent_notification, "async_dismiss"))
        calls = 0

        async def tick(_):
            """Re-pair the old device on the second interval, then stop polling."""
            nonlocal calls
            calls += 1
            if calls == 2:
                record["controllerAddress"] = self.first
            if calls == 3:
                raise StopAsyncIteration

        with patch.object(peers.asyncio, "sleep", tick), self.assertRaises(StopAsyncIteration):
            await peers.StudioPeers(studio).watch_address()
        notice.assert_called_once()
        self.assertIn("112233", notice.call_args.args[1])
        dismiss.assert_called_once()
        self.assertEqual(entry.data["previous_address"], self.second)

"""Exercise the Homey grant and the authenticated direct panel exchange."""
import asyncio
import secrets
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock, patch

from aiohttp import ClientSession, web

from custom_components.buttonplus_studio.homey_status import HomeyPlacementMissing, HomeyUnavailable
from custom_components.buttonplus_studio.panel_automation import PanelAutomation, PanelRgbError
from custom_components.buttonplus_studio.studio_peers import StudioPeers
from custom_components.buttonplus_studio.shared_panel_control import SharedPanelControl, decode_reply
from custom_components.buttonplus_studio.transport import ReplyTimeout, aes, http_mac

PANEL = "12abcd"
PEER = "homey"
NONCE = "a" * 32
NEXT = "b" * 32


def reply(key, data):
    iv = secrets.token_bytes(12)
    result = f"{NONCE}.{NEXT}.{(iv + aes(key).encrypt(iv, data, None)).hex()}"
    return f"{result}.{http_mac(key, 'control-reply', PANEL, result).hex()}"


class SharedPanelControlTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.grant = AsyncMock(return_value={"address": "192.168.1.20", "lifetime": 900})
        self.scan = AsyncMock(return_value=([{"id": PANEL, "name": "Panel 1", "peerId": PEER,
                                            "directControl": True, "rgbConnectors": [1]}], True))
        self.transport = SimpleNamespace(record=Mock(return_value=None), lock=Mock(return_value=asyncio.Lock()),
                                         command=AsyncMock(), endpoint=Mock())
        self.studio = SimpleNamespace(
            hass=SimpleNamespace(bus=SimpleNamespace(async_fire=Mock())),
            transport=self.transport, register=Mock(), update_panel_rgb=Mock(),
            data={"panels": {}, "applied": {}, "studioPeers": {PEER: {"outboundKey": "f" * 64}}},
        )
        self.studio.peers = StudioPeers(self.studio)
        self.studio.peers.scan = self.scan
        self.studio.peers.panel_control_grant = self.grant
        self.control = self.studio.shared_control = SharedPanelControl(self.studio)
        self.studio.confirmed_design = lambda panel: self.studio.data["applied"].get(panel)
        self.studio.confirmed_panel_ids = lambda: tuple(self.studio.data["applied"])
        self.studio.panel_record = lambda panel: self.studio.data["panels"].get(panel)
        self.studio.paired_panel_ids = lambda: tuple(self.studio.data["panels"])
        self.automation = self.studio.automation = PanelAutomation(self.studio)

    async def test_discovers_once_and_uses_panel_socket_for_control(self):
        requested = []
        answers = {"core/restart/set": bytes(1), "core/page/get": b"\x01\x02", "core/sleep/get": b"\x01\x00\x01\x02",
                   "core/sleep/set": b"\0", "core/button/states/get": b"\x02\x02\x01\0\0\0\0\x02\0\0\0\0",
                   "core/lighting/get": bytes([20, 40, 60, 80]),
                   "core/auto-dim/state": b'{"enabled":true,"main":40,"mini":50}',
                   "core/rear-light/get": bytes([1, 0, 0, 0, 25, 25]),
                   "core/illuminance/state": b"100", "core/temperature/state": b"20.5"}

        async def panel_command(request):
            message, signature = (await request.text()).rsplit(".", 1)
            nonce, route, packed = message.split(".")
            key = self.grant.await_args.args[2]
            self.assertEqual(NONCE, nonce)
            self.assertEqual(http_mac(key, "control", PANEL, message).hex(), signature)
            sealed = bytes.fromhex(packed)
            data = aes(key).decrypt(sealed[:12], sealed[12:], None)
            requested.append((route, data))
            prefix = data if route in {"core/restart/set", "core/sleep/get", "core/sleep/set"} else b""
            return web.Response(text=reply(key, prefix + answers[route]))

        async def panel_challenge(_):
            return web.Response(text=NONCE)

        app = web.Application()
        app.router.add_get("/control/challenge", panel_challenge)
        app.router.add_post("/control", panel_command)
        runner = web.AppRunner(app)
        await runner.setup()
        self.addAsyncCleanup(runner.cleanup)
        site = web.TCPSite(runner, "127.0.0.1", 0)
        await site.start()
        self.transport.endpoint.return_value = f"http://127.0.0.1:{runner.addresses[0][1]}"
        session = self.transport.session = ClientSession()
        self.addAsyncCleanup(session.close)
        self.automation.changed = Mock()

        await self.control.poll()
        self.studio.register.assert_called_once()
        self.studio.update_panel_rgb.assert_called_once_with(PANEL, (1,))
        self.assertTrue(self.automation.controllable(PANEL))
        self.assertFalse(self.automation.paired(PANEL))
        self.assertEqual(100, self.automation.metrics[PANEL]["illuminance"])
        async with self.transport.lock(PANEL):
            await self.automation.set_sleep(PANEL, "sleep_once")
            with self.assertRaisesRegex(ValueError, "0.3.395"):
                await self.automation.restart_panel(PANEL)
            self.control.panels[PANEL]["firmware"] = "0.3.395"
            await self.automation.restart_panel(PANEL)
        self.assertEqual([4], [len(data) for route, data in requested if route == "core/restart/set"])
        self.assertEqual(1, dict(requested)["core/sleep/set"][-1])
        self.assertEqual(1, self.grant.await_count)
        self.transport.command.assert_not_awaited()

    async def test_rgb_hardware_does_not_make_old_shared_firmware_controllable(self):
        self.control.panels[PANEL] = {"peerId": PEER, "firmware": "0.3.241"}
        self.automation.record_rgb_connectors(PANEL, (1,))
        with self.assertRaisesRegex(PanelRgbError, "requires firmware 0.3.251"):
            await self.automation.require_rgb(PANEL)
        self.control.panels[PANEL]["firmware"] = "0.3.251"
        await self.automation.require_rgb(PANEL)
        self.grant.assert_not_awaited()

    async def test_homey_runs_deployment_using_separate_permission(self):
        self.control.panels[PANEL] = {"peerId": PEER}
        self.studio.data["studioPeers"][PEER]["address"] = "192.168.1.1"
        self.studio.homey_status = SimpleNamespace(
            panel_id=PANEL, can_place=Mock(return_value=True),
            placement=AsyncMock(side_effect=[
                {"savedRevision": "new", "activeRevision": "old", "expectedRevision": "revision"},
                {"status": "succeeded"},
            ]),
        )
        await self.control.deploy(PANEL)
        request = self.studio.homey_status.placement.await_args.args
        self.assertEqual(("POST", PANEL, "revision"), (request[0], request[1]["panelId"], request[1]["expectedRevision"]))
        self.grant.assert_not_awaited()
        self.studio.homey_status.can_place.return_value = False
        with self.assertRaisesRegex(ValueError, "placement permission"):
            await self.control.deploy(PANEL)

    async def test_reapply_waits_for_a_new_panel_token_after_homey_restarts(self):
        self.control.panels[PANEL] = {"peerId": PEER}
        self.studio.data["studioPeers"][PEER]["address"] = "192.168.1.1"
        before = {"savedRevision": "saved", "activeRevision": "saved", "expectedRevision": "revision",
                  "activeDesignToken": "old-token", "available": True,
                  "designConflict": False, "publishing": False}
        self.studio.homey_status = SimpleNamespace(
            panel_id=PANEL, can_place=Mock(return_value=True),
            placement=AsyncMock(side_effect=[
                before, HomeyUnavailable(), HomeyPlacementMissing(), before,
                HomeyPlacementMissing(), {**before, "activeDesignToken": "new-token"},
            ]),
        )
        with patch("custom_components.buttonplus_studio.shared_panel_control.asyncio.sleep", new_callable=AsyncMock):
            self.assertEqual(await self.control.deploy(PANEL, reapply=True), {"status": "placed", "revision": "saved"})
        calls = self.studio.homey_status.placement.await_args_list
        self.assertEqual([call.args[0] for call in calls], ["GET", "POST", "GET", "GET", "GET", "GET"])
        self.assertTrue(calls[1].args[1]["reapply"])
        self.assertEqual(calls[2].args[1]["operationId"], calls[1].args[1]["operationId"])

    def test_reply_must_match_panel_and_request(self):
        key = b"x" * 32
        body = reply(key, b"success").encode()
        self.assertEqual(b"success", decode_reply(key, PANEL, NONCE, body))
        for panel, nonce in ((PANEL, NEXT), ("654321", NONCE)):
            with self.assertRaises(ReplyTimeout):
                decode_reply(key, panel, nonce, body)

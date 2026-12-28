"""Exercise Home Assistant's address recovery without another controller."""

import asyncio
from collections import deque
from contextlib import asynccontextmanager
from datetime import datetime, timezone
import json
import struct
import time
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock, patch

from aiohttp import web

from custom_components.buttonplus_studio.studio import Studio
from custom_components.buttonplus_studio.transport import PanelTransport, aes, encode_command, http_mac, value_batches

PANEL = "123456"
OLD = "192.168.10.8"
NEW = "192.168.10.16"
MAC = "b81f3f123456"
KEY = b"x" * 32


class TestAddressRecovery(IsolatedAsyncioTestCase):
    def setUp(self):
        self.studio = studio = object.__new__(Studio)
        studio.hass = object()
        studio.data = {"panels": {}, "directLiveInputs": {}, "revision": 7}
        studio.edit = asyncio.Lock()
        studio.save = AsyncMock()
        studio.spawn = asyncio.create_task
        studio.receive = Mock()
        studio.direct_values.direct_live_values = {}
        studio.transport = PanelTransport(studio.hass, studio.data, studio.receive)
        studio.transport.observe_address = studio.panel_registration.observe_panel_address

    async def test_wifi_diagnostics_reads_without_scanning_or_changing_address(self):
        """The owner request selects cached diagnostics and matches the four-byte token."""
        studio = self.studio
        body = {"id": PANEL, "action": "wifi-diagnostics"}
        route = "/studio/panel-transport"
        with self.assertRaises(ValueError):
            await studio._dispatch("POST", route, body)
        studio.data["panels"][PANEL] = {"transport": "http", "address": OLD, "key": KEY.hex()}
        studio.transport.available = Mock(return_value=True)
        async def answer(panel, command, payload, event, matches, timeout):
            """Reply with a cached result without the selector byte."""
            self.assertEqual((panel, command, event), (PANEL, "core/wifi/scan", "core/wifi/networks"))
            self.assertEqual((len(payload), payload[4]), (5, 1))
            reply = payload[:4] + b'{"losses":2,"alternatives":[]}'
            self.assertTrue(matches(reply))
            return reply
        studio.transport.command = answer
        await studio._dispatch("POST", route, body)
        await asyncio.sleep(0)
        job = await studio._dispatch("POST", route, dict(body, action="wifi-status"))
        self.assertEqual(job, {"status": "succeeded", "diagnostics": {"losses": 2, "alternatives": []}})
        studio.save.assert_not_awaited()

    async def test_ethernet_commands_require_a_direct_pairing_and_valid_payload(self):
        studio = self.studio
        transport = studio.transport
        transport._post_command = AsyncMock()
        token = 0xffeeddcc
        body = {"id": PANEL, "action": "ethernet-set", "mode": 2, "token": token}
        with self.assertRaises(ValueError):
            await studio._dispatch("POST", "/studio/panel-transport", body)
        record = {"transport": "http", "address": OLD, "key": KEY.hex()}
        studio.data["panels"][PANEL] = record
        for invalid in (-1, 5, "2", True):
            with self.assertRaises(ValueError):
                await studio._dispatch("POST", "/studio/panel-transport", dict(body, mode=invalid))
        transport._post_command.assert_not_called()
        result = await studio._dispatch("POST", "/studio/panel-transport", body)
        self.assertEqual(result, {"accepted": True})
        transport._post_command.assert_awaited_once_with(PANEL, record, "core/ethernet/set",
                                                         struct.pack("<IB", token, 2))
        transport._post_command.reset_mock()
        result = await studio._dispatch("POST", "/studio/panel-transport",
                                        dict(body, action="ethernet-confirm"))
        self.assertEqual(result, {"accepted": True})
        transport._post_command.assert_awaited_once_with(PANEL, record, "core/ethernet/confirm",
                                                         struct.pack("<I", token))
        transport.probe_info_locked = AsyncMock(return_value={
            "requestId": "123", "ok": True, "network": "ethernet",
            "ethernet": {"present": True, "link": True, "mode": 2},
        })
        result = await studio._dispatch("POST", "/studio/panel-transport",
                                        dict(body, action="ethernet-status"))
        self.assertEqual(result, {"network": "ethernet",
                                  "ethernet": {"present": True, "link": True, "mode": 2}})

    async def test_standby_clock_sends_one_authenticated_time_to_the_connected_panel(self):
        transport = self.studio.transport
        transport.hass = SimpleNamespace(config=SimpleNamespace(time_zone="Europe/Amsterdam"))
        record = {"transport": "http"}
        self.studio.data["panels"][PANEL] = record
        transport._post_command = AsyncMock()
        await transport._sync_standby_clock(PANEL)
        transport._post_command.assert_not_called()
        transport.last_seen[PANEL] = time.monotonic()
        with patch("custom_components.buttonplus_studio.transport.datetime") as clock:
            clock.now.side_effect = lambda zone: datetime(2026, 12, 6, 12, 34, 56, tzinfo=timezone.utc).astimezone(zone)
            await transport._sync_standby_clock(PANEL)
        transport._post_command.assert_awaited_once_with(
            PANEL, record, "core/sleep/clock", struct.pack("<I", 13 * 3600 + 34 * 60 + 56)
        )

    async def test_standby_clock_uses_the_studio_time_zone(self):
        transport = self.studio.transport
        transport.hass = SimpleNamespace(config=SimpleNamespace(time_zone="Europe/Amsterdam"))
        self.studio.data["settings"] = {"timeZone": "America/New_York"}
        record = {"transport": "http"}
        self.studio.data["panels"][PANEL] = record
        transport.last_seen[PANEL] = time.monotonic()
        transport._post_command = AsyncMock()
        with patch("custom_components.buttonplus_studio.transport.datetime") as clock:
            clock.now.side_effect = lambda zone: datetime(2026, 12, 6, 12, 34, 56, tzinfo=timezone.utc).astimezone(zone)
            await transport._sync_standby_clock(PANEL)
        transport._post_command.assert_awaited_once_with(
            PANEL, record, "core/sleep/clock", struct.pack("<I", 7 * 3600 + 34 * 60 + 56)
        )

    async def test_standby_clock_skips_a_confirmed_panel_with_ntp(self):
        from custom_components.buttonplus_studio.panel_clock import has_clock_record

        transport = self.studio.transport
        self.studio.data["panels"][PANEL] = {"transport": "http"}
        transport.last_seen[PANEL] = time.monotonic()
        transport._post_command = AsyncMock()
        wire = b"\x01\x0b\x00\x00" + struct.pack("<I", 1) + b"\x00"
        self.assertTrue(has_clock_record(wire))
        self.assertFalse(has_clock_record(wire[:-1]))
        self.studio.data["applied"] = {PANEL: {"ntpClock": has_clock_record(wire)}}
        await transport._sync_standby_clock(PANEL)
        transport._post_command.assert_not_called()

    async def test_authenticated_incident_dismissal_reaches_the_registered_handler(self):
        transport = self.studio.transport
        self.studio.data["panels"][PANEL] = {"transport": "http", "key": KEY.hex()}
        transport.last_seen[PANEL] = time.monotonic()
        route = "core/incidents/dismiss"
        payload = bytes.fromhex("1234567801") + b"008f469f-6a1e-4e8d-a5a2-fd14508fc205"
        nonce = transport.challenge_for(PANEL)
        message = encode_command(KEY, PANEL, nonce, route, payload, direction="event")
        request = SimpleNamespace(match_info={"panel": PANEL}, json=AsyncMock(return_value={"message": message}))

        response = await transport.event(request)
        self.assertEqual(response.status, 200)
        self.studio.receive.assert_called_once_with(PANEL, route, payload)
        self.assertTrue(json.loads((await transport.event(request)).text)["retry"])
        self.assertEqual(self.studio.receive.call_count, 1)

    async def test_scan_verifies_pairing_on_the_local_subnet_without_mac_prefixes(self):
        studio = self.studio
        studio.entry = SimpleNamespace(data={"address": "192.168.10.1"})
        studio.data["panels"][PANEL] = {"transport": "http"}
        ready = {"id": "7c3184", "mac": "d4:05:92:7c:31:84", "firmware": "0.3.241",
                 "state": "ready", "challenge": "a" * 32, "spake2": "04" + "0" * 128}
        replies = {
            2: ready,
            3: ready,
            4: {**ready, "id": PANEL, "mac": "b8:1f:3f:12:34:56"},
            5: {**ready, "state": "checking"},
            6: {**ready, "id": "abcdef", "mac": "d4:05:92:00:00:01"},
        }
        seen = []

        @asynccontextmanager
        async def get(url, *, timeout, allow_redirects):
            self.assertFalse(allow_redirects)
            self.assertEqual(timeout.total, 1)
            address, endpoint = url.removeprefix("http://").split(":")
            self.assertEqual(endpoint, "8081/studio/pair")
            suffix = int(address.rsplit(".", 1)[1])
            seen.append(suffix)

            async def chunks(_):
                yield json.dumps(replies[suffix]).encode()

            yield SimpleNamespace(status=200, content=SimpleNamespace(iter_chunked=chunks))

        studio.transport.session = SimpleNamespace(get=get)
        adapter = {"ipv4": [{"address": "192.168.10.1", "network_prefix": 29}]}
        with patch("custom_components.buttonplus_studio.panel_registration.async_get_adapters", AsyncMock(return_value=[adapter])):
            result = await studio._dispatch("GET", "/ha/discover-panels", {})

        self.assertEqual(sorted(seen), [2, 3, 4, 5, 6])
        self.assertEqual(result, {"panels": [{"id": "7c3184", "mac": ready["mac"],
                                              "address": "192.168.10.2", "firmware": "0.3.241"}]})

    async def test_wide_pairing_network(self):
        """Detect a panel across octets, reject unrelated replies and verify each address once."""
        studio = self.studio
        host, panel = "192.168.2.105", "192.168.1.69"
        studio.entry = SimpleNamespace(data={"address": host})
        adapter = {"ipv4": [{"address": host, "network_prefix": 22}]}
        sent, seen = [], []
        socket = Mock()

        async def open_socket(factory, *, local_addr, allow_broadcast):
            """Reply to both datagrams without using a real adapter."""
            self.assertEqual(local_addr, (host, 0))
            self.assertTrue(allow_broadcast)
            protocol = factory()

            def send(query, target):
                """Simulate stale, off-subnet, duplicate and unverified devices."""
                sent.append((query[:8], len(query), target))
                reply = b"BP+HERE1" + query[8:]
                for ip in [panel, "192.168.1.0", "192.168.1.255", "192.168.4.1", "192.168.3.255", host]:
                    protocol.datagram_received(reply, (ip, 8081))
                protocol.datagram_received(query, ("192.168.1.3", 8081))
                protocol.datagram_received(reply, ("192.168.1.4", 8082))
                protocol.datagram_received(reply[:-1], ("192.168.1.5", 8081))

            socket.sendto.side_effect = send
            return socket, protocol

        async def identity(ip, timeout):
            """Only the intended panel passes the existing identity check."""
            seen.append(ip)
            if ip != panel:
                raise ValueError
            return {"id": "7064d4", "mac": "aa:bb:cc:70:64:d4", "firmware": "0.3.395"}

        with patch("custom_components.buttonplus_studio.panel_registration.async_get_adapters",
                   AsyncMock(return_value=[adapter])), patch.object(asyncio.get_running_loop(),
                   "create_datagram_endpoint", open_socket), patch.object(studio.transport, "pairing_identity", identity):
            result = await studio._dispatch("GET", "/ha/discover-panels", {})
        self.assertEqual(sent, [(b"BP+FIND1", 16, ("192.168.3.255", 8081))] * 2)
        socket.close.assert_called_once()
        self.assertEqual([item["address"] for item in result["panels"]], [panel])
        self.assertEqual(sorted(ip for ip in seen if not ip.startswith("192.168.2.")),
                         ["192.168.1.0", "192.168.1.255", panel])
        self.assertNotIn(host, seen)

    def heartbeat(self, address, key=KEY, nonce=None):
        transport = self.studio.transport
        return SimpleNamespace(
            remote=address,
            match_info={"panel": PANEL},
            json=AsyncMock(return_value={"message": encode_command(
                key, PANEL, nonce or transport.challenge_for(PANEL),
                "probe/availability", b"online:12345678", direction="event")}),
        )

    async def test_signed_heartbeat_recovers_the_address_without_replacing_pairing(self):
        studio = self.studio
        record = {"address": OLD, "key": KEY.hex(), "transport": "http"}
        studio.data["panels"][PANEL] = record
        studio.transport.remote_challenges[PANEL] = "f" * 32
        studio.transport.request_challenge = AsyncMock(return_value="a" * 32)
        requests = []

        @asynccontextmanager
        async def post(url, *, data, **_):
            requests.append(url)
            nonce, route, wire, signature = data.split(".")
            self.assertEqual((route, nonce), ("probe/info/get", "a" * 32))
            self.assertEqual(signature, http_mac(KEY, "command", PANEL, data[:-65]).hex())
            sealed = bytes.fromhex(wire)
            info = json.loads(aes(KEY).decrypt(sealed[:12], sealed[12:], None))
            callback = encode_command(KEY, PANEL, studio.transport.challenge_for(PANEL),
                                      "probe/info/result", json.dumps(info).encode(), direction="event")
            await studio.transport.event(SimpleNamespace(
                remote=NEW, match_info={"panel": PANEL}, json=AsyncMock(return_value={"message": callback})))

            async def chunks(_):
                yield b"b" * 32

            yield SimpleNamespace(status=202, content=SimpleNamespace(iter_chunked=chunks))

        studio.transport.session = SimpleNamespace(post=post)

        with self.assertRaises(web.HTTPForbidden):
            await studio.transport.event(self.heartbeat(NEW, b"y" * 32))
        await studio.transport.event(self.heartbeat(NEW, nonce="0" * 32))
        self.assertEqual(studio.panel_registration.panel_address_tasks, {})
        await studio.transport.event(self.heartbeat(NEW))
        task = studio.panel_registration.panel_address_tasks[PANEL]
        await studio.transport.event(self.heartbeat(NEW))
        self.assertIs(studio.panel_registration.panel_address_tasks[PANEL], task)
        await task

        self.assertEqual(requests, [f"http://{NEW}:8082/buttonplus/v1/command"])
        self.assertIs(studio.data["panels"][PANEL], record)
        self.assertEqual((record["address"], record["key"]), (NEW, KEY.hex()))
        self.assertEqual(studio.data["revision"], 7)
        self.assertNotIn(PANEL, studio.transport.remote_challenges)
        studio.save.assert_awaited_once()
        self.assertEqual(studio.receive.call_count, 2)
        studio.receive.assert_called_with(PANEL, "probe/availability", b"online")

    async def test_bad_probe_and_failed_storage_leave_the_previous_address(self):
        studio = self.studio
        record = {"address": OLD, "key": KEY.hex(), "transport": "http"}
        studio.data["panels"][PANEL] = record
        studio.transport.probe_info_locked = AsyncMock(side_effect=TimeoutError)
        await studio.panel_registration.recover_panel_address(PANEL, record, NEW)
        studio.save.assert_not_called()
        studio.transport.probe_info_locked.side_effect = None
        studio.save.side_effect = OSError
        await studio.panel_registration.recover_panel_address(PANEL, record, NEW)
        self.assertEqual(record["address"], OLD)
        studio.receive.assert_not_called()

    async def test_direct_live_address_is_saved_only_after_an_unambiguous_accepted_update(self):
        studio = self.studio
        entry = {"address": OLD, "key": KEY.hex()}
        studio.data["directLiveInputs"][PANEL] = entry
        studio.transport.send_live_values = AsyncMock(side_effect=TimeoutError)
        studio.direct_values.direct_live_values[(PANEL, 1)] = ("token", b"on", 0)
        candidate = SimpleNamespace(macaddress=MAC, ip=NEW)
        collision = SimpleNamespace(macaddress="aabbcc123456", ip="192.168.10.24")

        with patch("custom_components.buttonplus_studio.direct_live_values.async_discovered_service_info",
                   return_value=[candidate, collision]):
            self.assertFalse(await studio.direct_values.recover_direct_address(PANEL, entry, [b"\x01\x02on"]))
        studio.transport.send_live_values.assert_not_called()
        with patch("custom_components.buttonplus_studio.direct_live_values.async_discovered_service_info",
                   return_value=[candidate]):
            self.assertFalse(await studio.direct_values.recover_direct_address(PANEL, entry, [b"\x01\x02on"]))
            self.assertEqual(entry["address"], OLD)
            studio.save.assert_not_called()
            studio.transport.send_live_values.side_effect = None
            self.assertTrue(await studio.direct_values.recover_direct_address(PANEL, entry, [b"\x01\x02on"]))
        studio.transport.send_live_values.assert_awaited_with(PANEL, {"address": NEW, "key": KEY.hex()}, [b"\x01\x02on"])
        self.assertEqual((entry["address"], entry["mac"]), (NEW, MAC))
        self.assertEqual(studio.direct_values.direct_live_values, {})
        studio.save.assert_awaited_once()
        with patch("custom_components.buttonplus_studio.direct_live_values.async_discovered_service_info",
                   return_value=[collision]):
            self.assertFalse(await studio.direct_values.recover_direct_address(PANEL, entry, [b"\x01\x02on"]))
        self.assertEqual(entry["address"], NEW)

    def test_value_batches_bound_field_count_and_bytes(self):
        token = "11223344"
        records = [bytes([index, 48]) + b"a" * 48 for index in range(1, 202)]
        batches = list(value_batches(token, records))
        self.assertEqual([batch[12] for batch in batches], [81, 81, 39])
        self.assertTrue(all(batch[:4] == bytes.fromhex(token) and len(batch) <= 4096 for batch in batches))
        self.assertEqual(b"".join(batch[13:] for batch in batches), b"".join(records))
        self.assertEqual(len({batch[4:12] for batch in batches}), len(batches))

    async def test_live_update_shortens_the_initial_value_window(self):
        studio = self.studio
        studio.hass = SimpleNamespace(loop=asyncio.get_running_loop())
        windows = {}
        studio.note_value_change(PANEL, windows, initial=True, live=False)
        pending = asyncio.create_task(studio.wait_value_window(PANEL, windows))
        await asyncio.sleep(.02)
        self.assertFalse(pending.done())
        studio.note_value_change(PANEL, windows, initial=False, live=True)
        await asyncio.wait_for(pending, .25)
        self.assertEqual(windows, {})

        studio.note_value_change(PANEL, windows, initial=False, live=False)
        await asyncio.wait_for(studio.wait_value_window(PANEL, windows), .25)
        self.assertEqual(windows, {})


class TestInitialValues(IsolatedAsyncioTestCase):
    async def test_visible_pages_share_one_queue_and_a_live_update_goes_first(self):
        studio = object.__new__(Studio)
        panels = ("first", "second")
        values = [{"id": index, "source": f"sensor|value{index}"} for index in range(1, 10)]
        state = {
            "panels": [{"id": panel, "pages": [
                {"id": "home", "enabled": True, "screen": "home"},
                {"id": "other", "enabled": True, "screen": "other"},
            ]} for panel in panels],
            "screens": [{"id": "home", "elements": [{"source": "sensor|value1"}]},
                        {"id": "other", "elements": []}],
        }
        studio.data = {"applied": {panel: {"state": state, "values": values} for panel in panels},
                       "placements": {}}
        studio.transport = SimpleNamespace(available=lambda _: True)
        studio.automation = SimpleNamespace(pages={"first": (1, 2), "second": (1, 2)})
        studio.weather = SimpleNamespace(is_source=lambda _: False)
        studio.live_values.initial_value_jobs = {}
        studio.live_values.initial_value_groups = (deque(), deque())
        studio.live_values.initial_value_task = None
        studio.live_values.pending_values = {}
        studio.spawn = asyncio.create_task
        sent = []

        async def send(panel, _, *, fields, initial_job):
            if panel == "first" and fields == {1}:
                studio.live_values.pending_values["second"] = {"sensor|value1"}
                asyncio.get_running_loop().call_soon(send_live)
            sent.append((panel, sorted(fields)))

        def send_live():
            sent.append(("second live", [1]))
            studio.live_values.pending_values.pop("second")

        studio.live_values._send_values = send
        for panel in panels:
            studio.queue_values(panel, initial=True)
        await studio.live_values.initial_value_task
        self.assertEqual(sent[:3], [("first", [1]), ("second live", [1]), ("second", [1])])
        self.assertEqual(len(sent[3:]), 4)
        self.assertTrue(all(len(fields) <= 6 for _, fields in sent))
        self.assertFalse(studio.live_values.initial_value_jobs)

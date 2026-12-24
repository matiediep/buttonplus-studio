"""Regression coverage for issue #2 on both value channels."""
from unittest import IsolatedAsyncioTestCase

from custom_components.buttonplus_studio.values import wire_text
from custom_components.buttonplus_studio.value_delivery import RejectedValues, deliver_values, legacy_record


class DisplayUTF8Test(IsolatedAsyncioTestCase):
    """Check atomic receipts, legacy text and the rejection budget."""

    async def test_agenda(self):
        """Keep valid neighbours and admit a changed title without a delay."""
        title = wire_text("Demo: 🎅🏻 testdata")
        self.assertEqual(len(title), 23)
        self.assertEqual(wire_text("a"*46+"🎅"), b"a"*46)
        self.assertEqual(wire_text("é é"), "é é".encode())
        rows = [b"\x06\x0512:34", b"\x07\x17"+title, b"\x08\x0520\xc2\xb0C"]
        self.assertEqual(legacy_record(rows[1]), b"\x07\x11Demo: ?? testdata")
        calls, cache = set(), {}

        async def send(packet):
            """Reject only the agenda value."""
            calls.add(packet[4:12])
            if title in packet:
                raise RejectedValues()

        async def deliver(direct=False):
            """Collect confirmed indices for this cycle."""
            return [i async for i in deliver_values("abc123", "01020304", rows, send, cache, direct=direct)]

        with self.assertLogs("custom_components.buttonplus_studio.value_delivery", level="WARNING") as logs:
            self.assertEqual(await deliver(), [0, 2])
        self.assertNotIn("Demo", str(logs.output))
        self.assertEqual(len(calls), 5)
        self.assertEqual(await deliver(), [0, 2])
        self.assertEqual(len(calls), 6)
        original = rows[1]
        rows[1] = b"\x07\x02ok"
        self.assertEqual(await deliver(), [0, 1, 2])
        rows[1] = original
        self.assertEqual(await deliver(True), [0, 1, 2])

    async def test_bounded_failures(self):
        """Stop on authentication errors and cap retries on widespread rejections."""
        for error, expected in [(RejectedValues(), 25), (ValueError("403"), 1)]:
            attempts = []

            async def fail(packet):
                """Reject a complete packet."""
                attempts.append(packet)
                raise error

            rows = [bytes([i, 1, 65]) for i in range(1, 101)]
            try:
                async for _ in deliver_values("abc123", "01020304", rows, fail, {}):
                    self.fail("unconfirmed value")
            except ValueError as exc:
                self.assertEqual(str(exc), "403")
            self.assertEqual(len(attempts), expected)

    async def test_authenticated_loopback(self):
        """Send real encrypted HTTP requests to a loopback panel with one rejected field."""
        import secrets
        from aiohttp import ClientSession, web
        from aiohttp.test_utils import TestServer
        from custom_components.buttonplus_studio.transport import PanelTransport, aes, http_mac

        panel = "abc123"
        key = secrets.token_bytes(32)
        record = {"key": key.hex(), "token": "01020304", "address": "192.168.1.12"}
        transport = PanelTransport(None, {}, None)
        challenges = set()
        packets = []

        async def challenge(_):
            """Issue a one-use challenge for each new request chain."""
            nonce = secrets.token_hex(16)
            challenges.add(nonce)
            return web.Response(text=nonce, headers={"X-ButtonPlus-Value-Batch": "1"})

        async def post(request):
            """Acknowledge only subsets that omit the rejected record."""
            body = await request.text()
            message, signature = body.rsplit(".", 1)
            self.assertEqual(http_mac(key, "live", panel, message).hex(), signature)
            nonce, route, sealed = message.split(".")
            challenges.remove(nonce)
            self.assertEqual(route, "core/values/batch")
            wire = bytes.fromhex(sealed)
            data = aes(key).decrypt(wire[:12], wire[12:], None)
            packets.append(data)
            if b"bad" in data[13:]:
                return web.Response(status=422)
            next_nonce = secrets.token_hex(16)
            challenges.add(next_nonce)
            return web.Response(text=next_nonce+"."+data[4:12].hex())

        app = web.Application()
        app.router.add_get("/live/challenge", challenge)
        app.router.add_post("/live", post)
        async with TestServer(app) as server, ClientSession() as session:
            transport.session = session
            transport.endpoint = lambda _: str(server.make_url("/")).rstrip("/")
            rows = [b"\x06\x0512:34", b"\x07\x03bad", b"\x08\x0520\xc2\xb0C"]
            with self.assertRaises(RejectedValues) as error:
                await transport.send_live_values(panel, record, rows)
            self.assertEqual(error.exception.fields, {7})
            self.assertEqual(len({packet[4:12] for packet in packets}), 5)
            self.assertEqual([packet[13:] for packet in packets if b"bad" not in packet[13:]], [rows[0], rows[2]])
            rows[1] = b"\x07\x17" + "Demo: 🎅🏻 testdata".encode()
            await transport.send_live_values(panel, record, rows)
            self.assertEqual(packets[-1][13:], b"".join(rows))

    async def test_staged_utf8_design(self):
        """Use the packaged editor worker for both firmware generations."""
        import base64
        import json
        from pathlib import Path
        from unittest.mock import AsyncMock
        from custom_components.buttonplus_studio.design_compiler import compile_saved_design, validate_draft

        seed = Path(__file__).parents[1] / "custom_components/buttonplus_studio/www/seed.json"
        state = json.loads(seed.read_text())
        panel = "aabbcc"
        state["panels"] = [{"id": panel, "name": "Test", "count": 1, "barSlots": [1],
                            "pages": [{"id": "home", "name": "Home", "enabled": True,
                                       "screen": "welcome", "modules": ["demo-light"]}]}]
        title = "Demo: 🎅🏻 testdata"
        next(e for e in state["screens"][0]["elements"] if e["type"] == "text")["text"] = title
        state["modules"][0]["top"] = "Auto 🚗"
        snapshot = {"state": await validate_draft(state, []), "validated": True, "syncRevision": "17",
                    "customIcons": [], "configuration": {"dateTime": {}}}
        for build in (388, 389):
            inventory = {"info": {"firmware": f"0.3.{build}", "connectors": [{"id": 0, "type": 2}, {"id": 1, "type": 1}]},
                         "designToken": "01234567", "previousValues": []}
            result = await compile_saved_design(panel, snapshot, inventory, AsyncMock(return_value={}))
            wire = base64.b64decode(result["wire"], validate=True)
            self.assertIn(title.encode() if build == 389 else b"Demo: ?? testdata", wire)
            self.assertIn("Auto 🚗".encode() if build == 389 else b"Auto ?", wire)

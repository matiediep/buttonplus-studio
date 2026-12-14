"""Verify that the temporary key authorizes only the direct panel transfer."""

import asyncio
import secrets
import struct
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase

from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

from custom_components.buttonplus_studio.delegated_firmware import DelegatedFirmwareTransport
from custom_components.buttonplus_studio.firmware_update import send_firmware
from custom_components.buttonplus_studio.transport import aes, http_mac, sign


class DelegatedFirmwareTest(IsolatedAsyncioTestCase):
    async def test_authenticated_transfer_and_trial_confirmation(self):
        key, panel, token = b"G" * 32, "aabbcc", 47
        image, manifest = b"test image", b"test manifest"
        received = []
        version, slot, state = 242, 1, 1
        nonce = ""
        invalid_reply = False

        async def challenge(_request):
            nonlocal nonce
            nonce = secrets.token_hex(16)
            return web.Response(text=nonce)

        async def upload(request):
            iv = bytes.fromhex(request.headers["X-BP-IV"])
            body = aes(key).decrypt(iv, await request.read(), None)
            bound = f"BP-FW/1 bulk {panel}{nonce}.firmware.{iv.hex()}.{len(body)}".encode()
            self.assertEqual(request.headers["X-BP-Authorization"], sign(key, bound).hex())
            self.assertEqual(body, struct.pack("<I", token) + bytes([len(manifest)]) + manifest + image)
            received.append("upload")
            return web.json_response({"bytes": len(body)}, status=202)

        async def command(request):
            nonlocal version, slot, state
            message, _, tag = (await request.text()).rpartition(".")
            self.assertEqual(tag, http_mac(key, "firmware", panel, message).hex())
            value, route, sealed = message.split(".")
            self.assertEqual((value, route), (nonce, "firmware/request"))
            encrypted = bytes.fromhex(sealed)
            data = aes(key).decrypt(encrypted[:12], encrypted[12:], None)
            self.assertEqual(struct.unpack_from("<I", data, 1)[0], token)
            received.append(data[0])
            if data[0] == 3:
                self.assertIn("upload", received)
                version, slot, state = 243, 2, 3
            if data[0] == 4:
                self.assertEqual(data[5:], b"test")
                state = 1
            reply = data[:5] + bytes([0, state, slot]) + struct.pack("<I", version) + b"test" + bytes(8)
            result = f"{nonce}.{'a' * 32}.{reply.hex()}"
            signature = '0' * 64 if invalid_reply else http_mac(key, "firmware-reply", panel, result).hex()
            return web.Response(text=result + "." + signature)

        app = web.Application()
        app.add_routes([web.get("/firmware/challenge", challenge), web.post("/firmware/upload", upload),
                        web.post("/firmware/command", command)])
        async with TestClient(TestServer(app)) as client:
            lock = asyncio.Lock()
            transport = SimpleNamespace(session=client.session, lock=lambda _: lock,
                                        endpoint=lambda _: str(client.make_url("/")).rstrip("/"))
            update = DelegatedFirmwareTransport(transport, panel, "192.168.1.25", key)
            result = await send_firmware(update, panel, (243, manifest, image), lambda *_: None,
                                         transfer=token, interval=0)
            self.assertEqual(result, {"firmware": "0.3.243", "slot": "app2"})
            self.assertEqual(received, [0, "upload", 3, 0, 4, 0])
            invalid_reply = True
            with self.assertRaisesRegex(ValueError, "Ongeldige bevestiging"):
                await update.command(panel, "firmware/request", b"\0" + struct.pack("<I", token), "firmware/reply",
                                     lambda data: len(data) == 24)

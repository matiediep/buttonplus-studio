"""Transfer one signed firmware package using a panel-scoped grant."""

import asyncio
import hmac
import json
import re
import secrets

from aiohttp import ClientError, ClientTimeout

from .transport import CONTENT_TYPE, NONCE, ReplyTimeout, aes, encode_command, http_mac, local_ipv4, read_limited, sign

_REPLY = re.compile(r"([a-f0-9]{32})\.([a-f0-9]{32})\.([a-f0-9]{48})\.([a-f0-9]{64})")


class DelegatedFirmwareTransport:
    def __init__(self, transport, panel, address, key):
        self.transport = transport
        self.panel = panel
        self.base = transport.endpoint({"address": local_ipv4(address)}) + "/firmware"
        self.key = key
        self.committing = False

    def lock(self, panel):
        return self.transport.lock(panel)

    async def challenge(self):
        async with self.transport.session.get(self.base + "/challenge", timeout=ClientTimeout(total=4),
                                              allow_redirects=False) as response:
            if response.status != 200:
                if self.committing:
                    raise ReplyTimeout("Het paneel is opnieuw aan het opstarten.")
                raise ValueError("Het paneel accepteert de firmwaretoestemming niet.")
            nonce = (await read_limited(response, 32)).decode("ascii")
            if not NONCE.fullmatch(nonce):
                raise ValueError("Ongeldige firmware-uitdaging.")
            return nonce

    async def command(self, panel, route, payload, reply, predicate, timeout=4.5):
        assert panel == self.panel and route == "firmware/request" and reply == "firmware/reply"
        for _ in range(3):
            try:
                nonce = await self.challenge()
                encoded = encode_command(self.key, panel, nonce, route, payload, direction="firmware")
                if payload[0] == 3:
                    self.committing = True
                async with self.transport.session.post(self.base + "/command", data=encoded,
                        timeout=ClientTimeout(total=timeout), allow_redirects=False) as response:
                    if response.status in (409, 503):
                        await asyncio.sleep(.05)
                        continue
                    if response.status != 200:
                        raise ValueError(f"Firmwareopdracht geweigerd (HTTP {response.status}).")
                    raw = (await read_limited(response, 179)).decode("ascii")
            except (ClientError, TimeoutError) as error:
                raise ReplyTimeout("Geen antwoord op de firmwareopdracht.") from error
            match = _REPLY.fullmatch(raw)
            if not match or match[1] != nonce or not hmac.compare_digest(
                    http_mac(self.key, "firmware-reply", panel, raw[:-65]).hex(), match[4]):
                raise ValueError("Ongeldige bevestiging van de firmwareopdracht.")
            value = bytes.fromhex(match[3])
            if not predicate(value):
                raise ValueError("Het paneel bevestigde een andere firmwareopdracht.")
            return value
        raise ReplyTimeout("De firmwareopdracht is niet bevestigd.")

    async def upload_bulk(self, panel, kind, payload):
        assert panel == self.panel and kind == "firmware"
        for attempt in range(2):
            nonce = await self.challenge()
            iv = secrets.token_bytes(12)
            size = len(payload)
            bound = f"BP-FW/1 bulk {panel}{nonce}.{kind}.{iv.hex()}.{size}".encode()
            headers = {"Content-Type": CONTENT_TYPE, "X-BP-Kind": kind, "X-BP-Challenge": nonce,
                       "X-BP-IV": iv.hex(), "X-BP-Authorization": sign(self.key, bound).hex()}
            async with self.transport.session.post(self.base + "/upload", headers=headers,
                    data=aes(self.key).encrypt(iv, payload, None), timeout=ClientTimeout(total=85),
                    allow_redirects=False) as response:
                if attempt == 0 and response.status in (408, 409):
                    await asyncio.sleep(1.5)
                    continue
                if response.status != 202:
                    raise ValueError(f"Het paneel weigerde het firmwarepakket (HTTP {response.status}).")
                receipt = json.loads(await read_limited(response, 256))
            if not isinstance(receipt, dict) or receipt.get("bytes") != size:
                raise ValueError("Het paneel gaf een ongeldige bevestiging voor het firmwarepakket.")
            return

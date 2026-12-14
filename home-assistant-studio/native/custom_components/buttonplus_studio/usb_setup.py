"""A short-lived, panel-addition grant for Studio Desktop."""
import asyncio
from dataclasses import dataclass
import json
import re
import secrets
from time import monotonic

from aiohttp import web
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from homeassistant.components.http import HomeAssistantView, KEY_HASS

from .runtime import active_studio

_ID = re.compile(r"[0-9a-f]{32}")
_MAC = re.compile(r"(?:[a-f0-9]{2}:){5}[a-f0-9]{2}")
_CODE = re.compile(r"[0-9A-HJKMNP-TV-Z]{5}")
_PREFIX = b"buttonplus-usb-ha/v1/"
_LIMIT = 1024


@dataclass
class Grant:
    key: bytes
    until: float
    claimed: bool = False
    busy: bool = False
    panel: str | None = None


class UsbSetup:
    def __init__(self, studio):
        self.studio = studio
        self.grants: dict[str, Grant] = {}

    def issue(self):
        now = monotonic()
        self.grants = {ident: grant for ident, grant in self.grants.items() if grant.busy or grant.until > now}
        if len(self.grants) >= 16:
            raise ValueError("Er staan te veel USB-installaties open. Probeer het over enkele minuten.")
        ident, key = secrets.token_hex(16), secrets.token_bytes(32)
        self.grants[ident] = Grant(key, now + 300)
        return {"id": ident, "key": key.hex()}

    async def request(self, ident, packet):
        grant = self.grants.get(ident)
        if not grant or grant.until <= monotonic():
            raise web.HTTPNotFound()
        nonce = packet[:12]
        aad = _PREFIX + ident.encode("ascii")
        cipher = AESGCM(grant.key)
        try:
            body = json.loads(cipher.decrypt(nonce, packet[12:], aad + b"/request"))
        except (InvalidTag, ValueError):
            raise web.HTTPNotFound() from None
        if not isinstance(body, dict):
            raise web.HTTPBadRequest()
        try:
            result = await self.perform(grant, body)
        except (ValueError, KeyError, TypeError, TimeoutError, OSError) as error:
            result = {"error": str(error) or "Het paneel reageerde niet op tijd."}
        response_nonce = secrets.token_bytes(12)
        response = json.dumps(result, separators=(",", ":"), ensure_ascii=False).encode()
        return response_nonce + cipher.encrypt(response_nonce, response, aad + b"/response/" + nonce)

    async def perform(self, grant, body):
        action = body.get("action")
        if action == "claim":
            if not grant.claimed:
                grant.claimed = True
                grant.until = monotonic() + 1800
            return {"controller": "home-assistant"}
        if action != "pair" or not grant.claimed:
            raise ValueError("Open de USB-installatie opnieuw vanuit Home Assistant.")
        mac, code = body.get("mac"), body.get("code")
        if not isinstance(mac, str) or not _MAC.fullmatch(mac) or not isinstance(code, str) or not _CODE.fullmatch(code):
            raise ValueError("Ongeldige paneelgegevens.")
        if grant.panel:
            if grant.panel != mac:
                raise ValueError("Deze installatielink is al gebruikt.")
            return {"id": mac.replace(":", "")[-6:]}
        if grant.busy:
            raise ValueError("Home Assistant koppelt het paneel al.")
        grant.busy = True
        try:
            panel = await self.studio.panel_registration.add_usb_panel(body["address"], mac, code, verified_unpaired_usb=body.get("unpaired") is True)
        finally:
            grant.busy = False
        grant.panel = mac
        grant.until = monotonic() + 120
        return {"id": panel}


class UsbSetupView(HomeAssistantView):
    url = "/api/buttonplus_studio/usb-setup/{ident}"
    name = "api:buttonplus_studio:usb_setup"
    requires_auth = False  # The packet must authenticate with a grant issued to an HA administrator.

    async def post(self, request, ident):
        """Handle the encrypted USB request for the loaded Home Assistant entry."""
        studio = active_studio(request.app[KEY_HASS])
        if not studio or not _ID.fullmatch(ident):
            raise web.HTTPNotFound()
        length = request.content_length
        if length is None or not 28 <= length <= _LIMIT:
            raise web.HTTPBadRequest()
        try:
            async with asyncio.timeout(5):
                body = await request.content.readexactly(length)
        except (asyncio.IncompleteReadError, TimeoutError):
            raise web.HTTPBadRequest() from None
        packet = await studio.usb_setup.request(ident, body)
        return web.Response(body=packet, content_type="application/octet-stream", headers={"Cache-Control": "no-store"})

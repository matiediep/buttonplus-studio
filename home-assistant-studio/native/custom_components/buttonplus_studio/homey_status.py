"""Read and edit an explicitly shared remote Homey panel."""
import asyncio
import ipaddress
import json
import logging
from pathlib import Path
import re

from aiohttp import ClientError, ClientTimeout
from homeassistant.helpers.aiohttp_client import async_get_clientsession

_LOGGER = logging.getLogger(__name__)
_CONFIG = "buttonplus_studio_homey_status.json"


class HomeyUnavailable(ValueError):
    """Homey did not provide a definitive reply."""


class HomeyPlacementMissing(ValueError):
    """Homey no longer knows this placement operation."""


class HomeyPanelStatus:
    def __init__(self, hass):
        self.hass = hass
        self.panel = None
        self.connected = False
        self.editor_token = None
        self.workspace_token = None
        self.placement_token = None

    async def start(self, spawn):
        path = Path(self.hass.config.path(_CONFIG))
        try:
            raw = await self.hass.async_add_executor_job(path.read_text)
            config = json.loads(raw)
            address = ipaddress.IPv4Address(config["address"])
            panel_id, token = config["panelId"], config["token"]
            editor_token = config.get("editorToken")
            workspace_token = config.get("workspaceToken")
            placement_token = config.get("placementToken")
            if (not address.is_private or not re.fullmatch(r"(?:btn_)?[a-f0-9]{6}", panel_id)
                    or not re.fullmatch(r"[a-f0-9]{64}", token)
                    or any(grant is not None and not re.fullmatch(r"[a-f0-9]{64}", grant)
                           for grant in (editor_token, placement_token, workspace_token))):
                raise ValueError("Invalid Homey panel status configuration")
        except FileNotFoundError:
            return
        except (OSError, KeyError, TypeError, ValueError):
            _LOGGER.warning("Could not read the Button+ Studio Homey panel status configuration")
            return

        self.panel = {
            "id": panel_id.removeprefix("btn_"),
            "name": config.get("name") or panel_id,
            "controller": "homey",
            "activeRevision": None,
        }
        hostname = str(address).replace(".", "-") + ".homey.homeylocal.com"
        self.address = str(address)
        self.url = f"https://{hostname}/api/app/nl.tielemanbeheer.buttonplus.studio/studio/desktop/request"
        self.panel_id = panel_id
        self.editor_token = editor_token
        self.workspace_token = workspace_token
        self.placement_token = placement_token
        self.status_token = token
        self.poll_lock = asyncio.Lock()
        spawn(self.poll())

    async def request(self, method, route, token, body=None):
        session = async_get_clientsession(self.hass)
        request = {"method": method, "route": route, "token": token,
                   "payload": {**(body or {}), "panelId": self.panel_id}}
        try:
            async with session.post(self.url, json=request, timeout=ClientTimeout(total=10),
                                    allow_redirects=False) as response:
                if response.status >= 500 or response.status == 429:
                    raise HomeyUnavailable("Homey is tijdelijk niet bereikbaar.")
                if response.status != 200:
                    raise ValueError(f"Homey heeft de aanvraag geweigerd (HTTP {response.status}).")
                payload = await response.json()
        except (ClientError, OSError, asyncio.TimeoutError, json.JSONDecodeError) as error:
            raise HomeyUnavailable("Homey is tijdelijk niet bereikbaar.") from error
        if not isinstance(payload, dict) or payload.get("ok") is not True:
            message = payload.get("error") if isinstance(payload, dict) else None
            if (route == "/studio/controller/panel-placement" and method == "GET"
                    and body and "operationId" in body
                    and isinstance(payload, dict) and payload.get("statusCode") == 404):
                raise HomeyPlacementMissing(message)
            raise ValueError(message if isinstance(message, str) else "Homey heeft de aanvraag geweigerd.")
        return payload.get("result")

    async def design(self, method, body):
        if not self.editor_token or body.get("panelId") != self.panel["id"]:
            raise ValueError("Dit Homey-paneel is niet gedeeld voor bewerken.")
        changes = {key: body.get(key) for key in ("expectedRevision", "pageId", "name", "elements")} if method == "POST" else None
        return await self.request(method, "/studio/controller/panel-design", self.editor_token, changes)

    async def workspace(self, method, body):
        if not self.workspace_token or body.get("panelId") != self.panel["id"]:
            raise ValueError("Dit Homey-paneel is niet gedeeld voor volledige Studio-bewerking.")
        fields = ("expectedRevision", "expectedOwner", "state") if method == "POST" else ("knownRevision", "hardwareOnly")
        data = {field: body[field] for field in fields if field in body}
        return await self.request(method, "/studio/controller/panel-workspace", self.workspace_token, data)

    async def placement(self, method, body):
        if not self.placement_token or body.get("panelId") != self.panel["id"]:
            raise ValueError("Dit Homey-paneel is niet gedeeld voor plaatsing.")
        fields = ("operationId", "expectedRevision", "reapply") if method == "POST" else ("operationId",)
        data = {key: body[key] for key in fields if key in body}
        result = await self.request(method, "/studio/controller/panel-placement", self.placement_token, data)
        if isinstance(result, dict) and result.get("status") == "succeeded":
            await self.refresh()
        return result

    def can_place(self, address, panel_id):
        return bool(self.placement_token and self.panel and self.address == address
                    and self.panel_id == panel_id)

    async def refresh(self):
        async with self.poll_lock:
            try:
                panel = await self.request("GET", "/studio/controller/panel-status", self.status_token)
                if not isinstance(panel, dict) or panel.get("id") != self.panel["id"]:
                    raise ValueError("Homey did not confirm the requested panel")
                self.panel = {**panel, "canEdit": bool(self.editor_token), "canPlace": bool(self.placement_token)}
                self.connected = True
            except ValueError:
                self.connected = False
                self.panel = {**self.panel, "activeRevision": None, "available": False}

    async def poll(self):
        while True:
            await self.refresh()
            await asyncio.sleep(10)

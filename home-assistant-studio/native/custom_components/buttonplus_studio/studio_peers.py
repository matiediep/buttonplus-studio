"""Studio-specific grants exchanged by Desktop over its two authenticated links."""

import asyncio
import hmac
import ipaddress
import logging
import json
import re
import secrets
from time import time

from aiohttp import web, ClientError, ClientTimeout
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from homeassistant.components import network, persistent_notification
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from . import light_scenes
from .controller_network import _apply_address, _current, _lan, _mode

_PREFIX = b"buttonplus-studio-peer/v1/"
_KEY = re.compile(r"[a-f0-9]{64}")
_GRANT = re.compile(r"[a-f0-9]{32}")
_PEER = re.compile(r"[a-zA-Z0-9_-]{1,80}")
_PANEL = re.compile(r"(?:btn_)?([a-f0-9]{6})")
_LIMIT = 5 * 1024 * 1024 + 28
_ADDRESS = "/studio/controller/peer-address"

_LOGGER = logging.getLogger(__name__)
_WORKSPACE = "/studio/controller/panel-workspace"
_WORKSPACES = "/studio/controller/workspaces"
_PREVIEW = "/studio/controller/panel-preview"
_HUE_LINKS = "/studio/controller/hue-scene-links"
_LIVE_INPUTS = "/studio/controller/live-inputs"
_TEMPLATE_ACTION = "/studio/controller/template-action"
_TEMPLATE_READ = "/studio/controller/template-read"
_PANEL_ICONS = "/studio/controller/panel-icons"
_PANEL_CONTROL_GRANT = "/studio/controller/panel-control-grant"
_FIRMWARE_GRANT = "/studio/controller/firmware-grant"
_PANEL_INCIDENT = "/studio/controller/panel-incident"


# HA renders persistent notifications outside the editor in the system language.
_NETWORK_NOTICES = {
    "nl": ("Home Assistant kan het ingestelde adres {address} niet bevestigen. Controleer het via "
           "Instellingen → Apparaten en diensten → Button+ Studio → ⋮ → Herconfigureer.",
           "Het adres van Button+ Studio is nu {address}. Blijven deze panelen offline? "
           "Koppel ze opnieuw met een nieuwe CONFIG-code: {panels}."),
    "en": ("Home Assistant cannot verify the configured address {address}. Check it under "
           "Settings → Devices & services → Button+ Studio → ⋮ → Reconfigure.",
           "Button+ Studio now uses {address}. If these panels stay offline, "
           "pair them again with a new CONFIG code: {panels}."),
    "de": ("Home Assistant kann die eingestellte Adresse {address} nicht bestätigen. Prüfe sie unter "
           "Einstellungen → Geräte & Dienste → Button+ Studio → ⋮ → Neu konfigurieren.",
           "Button+ Studio verwendet jetzt {address}. Falls diese Panels offline bleiben, "
           "kopple sie mit einem neuen CONFIG-Code erneut: {panels}."),
    "fr": ("Home Assistant ne peut pas vérifier l’adresse configurée {address}. Vérifiez-la dans "
           "Paramètres → Appareils et services → Button+ Studio → ⋮ → Reconfigurer.",
           "Button+ Studio utilise désormais {address}. Si ces panneaux restent hors ligne, "
           "associez-les à nouveau avec un nouveau code CONFIG : {panels}."),
    "es": ("Home Assistant no puede verificar la dirección configurada {address}. Compruébala en "
           "Ajustes → Dispositivos y servicios → Button+ Studio → ⋮ → Reconfigurar.",
           "Button+ Studio ahora usa {address}. Si estos paneles siguen sin conexión, "
           "vuelve a vincularlos con un nuevo código CONFIG: {panels}."),
}


def _network_notice(language, configured, address, affected):
    """Distinguish an unverified endpoint from panels still using an older address."""
    locale = (language or "en").lower().split("-")[0]
    missing, changed = _NETWORK_NOTICES.get(locale, _NETWORK_NOTICES["en"])
    if not address:
        return missing.format(address=configured)
    if affected:
        return changed.format(address=address, panels=", ".join(affected))
    return None


class StudioPeers:
    def __init__(self, studio):
        self.studio = studio
        self.nonces = {}
        self.reachable = False

    def configured(self):
        """Report whether any Homey controller is configured."""
        return bool(self.studio.data.get("studioPeers"))

    def has_peer(self, identifier):
        """Check registration without returning controller credentials."""
        return identifier in self.studio.data.get("studioPeers", {})

    def peer_address(self, identifier):
        """Return the registered address used to check placement ownership."""
        return self.studio.data.get("studioPeers", {}).get(identifier, {}).get("address")

    def panel_control_key(self, identifier, panel):
        """Derive a panel-control key without exposing the long-lived controller key."""
        peer = self.studio.data["studioPeers"][identifier]
        return hmac.digest(bytes.fromhex(peer["outboundKey"]), f"buttonplus panel control v1/{panel}".encode(), "sha256")

    async def install(self, body):
        identifier, grant, key, outbound = (body.get(field) for field in
                                            ("id", "inboundGrant", "inboundKey", "outboundKey"))
        if (not isinstance(identifier, str) or not _PEER.fullmatch(identifier)
                or not isinstance(grant, str) or not _GRANT.fullmatch(grant)
                or any(not isinstance(value, str) or not _KEY.fullmatch(value) for value in (key, outbound))
                or key == outbound):
            raise ValueError("Ongeldige Studio-koppeling.")
        address = ipaddress.IPv4Address(body["address"])
        if not address.is_private or address.is_loopback or address.is_unspecified:
            raise ValueError("Gebruik het lokale IPv4-adres van Homey.")
        async with self.studio.edit:
            peers = self.studio.data.get("studioPeers", {})
            entry = {"id": identifier, "address": str(address), "inboundGrant": grant,
                     "inboundKey": key, "outboundKey": outbound}
            if peers.get(identifier) == entry:
                return {"linked": True}
            if (identifier not in peers and len(peers) >= 8
                    or any(peer["inboundGrant"] == grant for peer in peers.values() if peer["id"] != identifier)):
                raise ValueError("Er zijn te veel gekoppelde Studio-installaties of deze koppeling bestaat al.")
            self.studio.data["studioPeers"] = {**peers, identifier: entry}
            try:
                await self.studio.save()
            except BaseException:
                self.studio.data["studioPeers"] = peers
                raise
            self.nonces.clear()
        return {"linked": True}

    async def revoke(self, identifier, expected_grant=None):
        if (not isinstance(identifier, str) or not _PEER.fullmatch(identifier)
                or expected_grant is not None and
                (not isinstance(expected_grant, str) or not _GRANT.fullmatch(expected_grant))):
            raise ValueError("Ongeldige Studio-koppeling.")
        async with self.studio.edit:
            data = self.studio.data
            peers = data.get("studioPeers", {})
            if expected_grant is not None and identifier in peers and peers[identifier]["inboundGrant"] != expected_grant:
                return {"revoked": True}
            remaining = {key: value for key, value in peers.items() if key != identifier}
            inventories = data.get("studioPeerPanelInventory", {})
            inputs = data.get("directLiveInputs", {})
            updates = {
                "studioPeers": remaining,
                "studioPeerPanelInventory": {key: value for key, value in inventories.items() if key != identifier},
                "directLiveInputs": {key: value for key, value in inputs.items() if value.get("peer") != identifier},
                "directTemplateDevices": {
                    panel: {key: value for key, value in grants.items() if key != identifier}
                    for panel, grants in data.get("directTemplateDevices", {}).items()
                    if any(key != identifier for key in grants)
                },
            }
            if identifier in peers and not remaining:
                updates["linkedDesktopPanels"] = {
                    key: value for key, value in data.get("linkedDesktopPanels", {}).items()
                    if value.get("controller") != "homey"
                }
            if previous := {key: data.get(key) for key, value in updates.items() if data.get(key, {}) != value}:
                data.update({key: updates[key] for key in previous})
                try:
                    await self.studio.save()
                except BaseException:
                    for key, value in previous.items():
                        if value is None:
                            data.pop(key, None)
                        else:
                            data[key] = value
                    raise
                self.reachable = False
        return {"revoked": True}

    async def request_homey(self, method, body, *, template_route=None):
        peer = self.studio.data.get("studioPeers", {}).get(body["peerId"])
        if not peer:
            raise ValueError("Koppel eerst Homey met Studio.")
        hostname = peer["address"].replace(".", "-") + ".homey.homeylocal.com"
        url = f"https://{hostname}/api/app/nl.tielemanbeheer.buttonplus.studio/studio/desktop/request"
        payload = {field: body[field] for field in ("panelId", "knownRevision", "expectedOwner", "expectedRevision", "state", "hardwareOnly")
                   if field in body}
        route = _WORKSPACE if "panelId" in payload else _WORKSPACES
        if template_route:
            route = template_route
            fields = {
                _ADDRESS: ("address",),
                _FIRMWARE_GRANT: ("panelId", "key", "hash", "version", "transfer"),
                _PANEL_CONTROL_GRANT: ("panelId", "key"),
                _PANEL_INCIDENT: ("panelId", "incidentId", "report"),
            }.get(route, ("panelId", "sources", "action"))
            payload = {field: body[field] for field in fields if field in body}
        request = {"method": method, "route": route, "payload": payload, "token": peer["outboundKey"]}
        if route == _PREVIEW and "action" in payload:
            request["requestId"] = secrets.token_hex(16)
        session = async_get_clientsession(self.studio.hass)
        async with session.post(url, json=request, timeout=ClientTimeout(total=12), allow_redirects=False) as response:
            response.raise_for_status()
            raw = bytearray()
            async for chunk in response.content.iter_chunked(65536):
                raw.extend(chunk)
                if len(raw) > 6 * 1024 * 1024:
                    raise ValueError("Homey stuurde een te groot ontwerp terug.")
            result = json.loads(raw)
        if not isinstance(result, dict):
            raise ValueError("Homey gaf een ongeldig Studio-antwoord terug.")
        if result.get("ok") is not True:
            raise ValueError(result.get("error", "Homey weigerde de Studio-aanvraag."))
        return result["result"]

    async def watch_address(self):
        """Follow automatic addresses and warn when existing panels need a new code."""
        confirmed = {}
        studio = self.studio
        entry = studio.entry
        notice = "buttonplus_studio_network"
        last = object()
        while True:
            try:
                address = await _current(studio.hass, entry.data)
                if _mode(entry.data) == "manual":
                    await network.async_reload_adapters(studio.hass)
                    adapters = await network.async_get_adapters(studio.hass)
                    if not any(item["address"] == address for adapter in adapters for item in adapter["ipv4"]):
                        address = None
                if address:
                    await self.refresh_address(address, confirmed)
                else:
                    confirmed.clear()
                old = entry.data.get("previous_address", address)
                affected = [key for key, record in studio.data["panels"].items()
                            if record.get("transport") == "http" and record.get("controllerAddress", old) != address]
                message = _network_notice(studio.hass.config.language, entry.data["address"], address, affected)
                if message != last:
                    if message:
                        persistent_notification.async_create(studio.hass, message, "Button+ Studio", notice)
                    else:
                        persistent_notification.async_dismiss(studio.hass, notice)
                    last = message
            except (OSError, ValueError, HomeAssistantError):
                confirmed.clear()
            await asyncio.sleep(15 if _mode(entry.data) == "file" else 60)

    async def refresh_address(self, address, confirmed):
        """Update the local controller and ask each paired Homey to verify the new endpoint."""
        address = _lan(address)
        _apply_address(self.studio, address)
        peers = self.studio.data.get("studioPeers", {})
        for old in confirmed.keys() - peers.keys():
            del confirmed[old]
        for identifier, peer in list(peers.items()):
            marker = (address, peer["inboundGrant"], peer["address"])
            if confirmed.get(identifier) == marker:
                continue
            try:
                reply = await self.request_homey("POST", {"peerId": identifier, "address": address}, template_route=_ADDRESS)
                if reply.get("verified") is True:
                    confirmed[identifier] = marker
            except (ClientError, TimeoutError, ValueError, OSError, KeyError):
                _LOGGER.debug("Homey address verification deferred")

    async def preview_homey(self, body):
        panel, peer = body.get("panelId"), body.get("peerId")
        if not isinstance(panel, str) or not _PANEL.fullmatch(panel) or not isinstance(peer, str):
            raise ValueError("Kies een gedeeld Homey-paneel.")
        return await self.request_homey("POST", body, template_route=_PREVIEW)

    async def read_homey_icons(self, peer, panel):
        if not isinstance(peer, str) or not isinstance(panel, str) or not _PANEL.fullmatch(panel):
            raise ValueError("Kies een gedeeld Homey-paneel.")
        return await self.request_homey("GET", {
            "peerId": peer, "panelId": panel,
        }, template_route=_PANEL_ICONS)

    async def panel_control_grant(self, peer, panel, key):
        return await self.request_homey("POST", {"peerId": peer, "panelId": panel, "key": key.hex()},
                                        template_route=_PANEL_CONTROL_GRANT)

    async def firmware_grant(self, peer, panel, key, digest, version, transfer):
        if not isinstance(peer, str) or not isinstance(panel, str) or not _PANEL.fullmatch(panel):
            raise ValueError("Kies een gedeeld Homey-paneel.")
        return await self.request_homey("POST", {"peerId": peer, "panelId": panel, "key": key.hex(),
            "hash": digest.hex(), "version": version, "transfer": transfer}, template_route=_FIRMWARE_GRANT)

    def template_peer(self):
        peers = self.studio.data.get("studioPeers", {})
        if len(peers) != 1:
            raise ValueError("Koppel één Homey voor deze Homey-apparaten.")
        return next(iter(peers))

    async def set_homey_incident(self, peer, panel, incident_id, report):
        """Send a panel-specific incident command and verify the Homey acknowledgement."""
        outcome = await self.request_homey("POST", {
            "peerId": peer, "panelId": panel, "incidentId": incident_id, "report": report,
        }, template_route=_PANEL_INCIDENT)
        if (not isinstance(outcome, dict) or outcome.get("panelId") != panel
                or type(outcome.get("acknowledgedFrames")) is not int or outcome["acknowledgedFrames"] < 1):
            raise ValueError("Homey heeft de ontvangst op het paneel niet bevestigd.")
        return {"controller": "Homey", "panel_id": panel, "acknowledged_frames": outcome["acknowledgedFrames"]}

    async def template_read(self, panel, sources):
        if not sources:
            return {}
        response = await self.request_homey("POST", {
            "peerId": self.template_peer(), "panelId": panel, "sources": sorted(sources),
        }, template_route=_TEMPLATE_READ)
        return {device["id"] + "|" + cap["id"]: cap for device in response["devices"] for cap in device["capabilities"]}

    async def template_action(self, panel, action):
        return await self.request_homey("POST", {
            "peerId": self.template_peer(), "panelId": panel, "action": action,
        }, template_route=_TEMPLATE_ACTION)

    async def scan(self):
        async def list_panels(identifier, peer):
            result = await self.request_homey("GET", {"peerId": identifier})
            if not isinstance(result.get("panels"), list):
                raise ValueError("Homey gaf een ongeldige paneellijst terug.")
            panels = [panel for panel in result["panels"]
                      if isinstance(panel, dict) and panel.get("controller") == "homey"
                      and isinstance(panel.get("id"), str) and _PANEL.fullmatch(panel["id"])]
            owned = result.get("ownedPanelIds")
            complete = isinstance(owned, list) and all(
                isinstance(panel, str) and re.fullmatch(r"[a-f0-9]{6}", panel) for panel in owned)
            async with self.studio.edit:
                if self.studio.data.get("studioPeers", {}).get(identifier) != peer:
                    raise ValueError("De Studio-koppeling is gewijzigd.")
                inventory = self.studio.data.get("studioPeerPanelInventory", {})
                ids = sorted(set(owned) if complete else set(inventory.get(identifier, []))
                             | {panel["id"].removeprefix("btn_") for panel in panels})
                if inventory.get(identifier, []) != ids:
                    self.studio.data["studioPeerPanelInventory"] = {**inventory, identifier: ids}
                    try:
                        await self.studio.save()
                    except BaseException:
                        self.studio.data["studioPeerPanelInventory"] = inventory
                        raise
            return complete, [{**panel, "peerId": identifier} for panel in panels]

        peers = self.studio.data.get("studioPeers", {})
        results = await asyncio.gather(*(list_panels(identifier, peer) for identifier, peer in peers.items()),
                                       return_exceptions=True)
        self.reachable = any(isinstance(group, tuple) for group in results)
        complete = (peers == self.studio.data.get("studioPeers", {})
                    and all(isinstance(group, tuple) and group[0] for group in results))
        return [panel for group in results if isinstance(group, tuple) for panel in group[1]], complete

    async def index(self):
        panels, _ = await self.scan()
        return panels

    async def check_new_panel_owner(self, panel, verify_unpaired):
        peers = self.studio.data.get("studioPeers", {})
        inventory = self.studio.data.get("studioPeerPanelInventory", {})
        linked = self.studio.controller_links.foreign_registration(panel)
        if ((linked.get("controller") == "homey" and panel not in self.studio.data.get("applied", {}))
                or any(panel in inventory.get(peer, []) for peer in peers)):
            raise ValueError("Dit paneel wordt beheerd door Homey. Open het gedeelde paneel in Studio.")
        if peers and not await verify_unpaired():
            raise ValueError("Studio kan op het paneel niet bevestigen dat het nog vrij is om te koppelen.")

    async def check_pairing_owner(self, panel, *, verified_unpaired_usb=False):
        _, complete = await self.scan()
        peers = self.studio.data.get("studioPeers", {})
        inventory = self.studio.data.get("studioPeerPanelInventory", {})
        linked = self.studio.controller_links.foreign_registration(panel)
        hint = ((not peers or not complete) and linked.get("controller") == "homey"
                and panel not in self.studio.data.get("applied", {}))
        if hint or any(panel in inventory.get(peer, []) for peer in peers):
            raise ValueError("Dit paneel wordt beheerd door Homey. Open het gedeelde paneel in Studio.")
        if not complete and not verified_unpaired_usb:
            raise ValueError("Studio kan de paneeleigenaar niet controleren. Maak de gekoppelde Homey bereikbaar en probeer opnieuw.")

    async def receive(self, grant, packet):
        peer = next((entry for entry in self.studio.data.get("studioPeers", {}).values()
                     if entry["inboundGrant"] == grant), None)
        if not peer:
            raise web.HTTPNotFound()
        nonce = packet[:12]
        aad = _PREFIX + grant.encode("ascii")
        cipher = AESGCM(bytes.fromhex(peer["inboundKey"]))
        try:
            request = json.loads(cipher.decrypt(nonce, packet[12:], aad + b"/request"))
        except (InvalidTag, ValueError):
            raise web.HTTPNotFound() from None
        now = int(time() * 1000)
        if (not isinstance(request, dict) or type(request.get("time")) is not int
                or abs(now - request["time"]) > 60_000
                or not isinstance(request.get("body"), dict)
                or (request.get("method"), request.get("route")) not in
                (("GET", _WORKSPACES), ("GET", _WORKSPACE), ("POST", _WORKSPACE), ("POST", _LIVE_INPUTS), ("POST", _TEMPLATE_ACTION), ("POST", _HUE_LINKS), ("POST", _TEMPLATE_READ))):
            raise web.HTTPBadRequest()
        self.nonces = {key: expiry for key, expiry in self.nonces.items() if expiry >= now}
        index = (grant, nonce)
        if index in self.nonces:
            raise web.HTTPConflict()
        if len(self.nonces) >= 1024:
            raise web.HTTPTooManyRequests()
        self.nonces[index] = request["time"] + 60_000
        try:
            if request["route"] == _LIVE_INPUTS:
                result = {"result": await self.studio.controller_links.set_live_inputs(peer["id"], request["body"])}
            elif request["route"] == _HUE_LINKS:
                result = {"result": light_scenes.hue_links(self.studio.devices, request["body"])}
            elif request["route"] == _TEMPLATE_READ:
                result = {"result": self.studio.controller_links.read_peer_template_power(peer["id"], request["body"])}
            elif request["route"] == _TEMPLATE_ACTION:
                result = {"result": await self.studio.controller_links.run_peer_template_action(peer["id"], request["body"])}
            else:
                result = {"result": await self.studio.dispatch(request["method"], request["route"], request["body"])}
        except (ValueError, KeyError, TypeError, OSError, TimeoutError) as error:
            result = {"error": str(error) or "Studio kon de aanvraag niet afhandelen."}
        response_nonce = secrets.token_bytes(12)
        response = json.dumps(result, separators=(",", ":"), ensure_ascii=False).encode()
        return response_nonce + cipher.encrypt(response_nonce, response, aad + b"/response/" + nonce)


    async def handle_http(self, request):
        grant = request.match_info["grant"]
        if (not _GRANT.fullmatch(grant)
                or not any(peer["inboundGrant"] == grant for peer in self.studio.data.get("studioPeers", {}).values())):
            raise web.HTTPNotFound()
        length = request.content_length
        if length is None or not 28 <= length <= _LIMIT:
            raise web.HTTPBadRequest()
        try:
            async with asyncio.timeout(5):
                packet = await request.content.readexactly(length)
        except (asyncio.IncompleteReadError, TimeoutError):
            raise web.HTTPBadRequest() from None
        wire = await self.receive(grant, packet)
        return web.Response(body=wire, content_type="application/octet-stream", headers={"Cache-Control": "no-store"})

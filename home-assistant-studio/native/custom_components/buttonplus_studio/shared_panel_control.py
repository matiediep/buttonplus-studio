"""Owner-approved access to runtime functions on a panel paired to Homey."""
import asyncio
from dataclasses import dataclass
import hmac
import re
import secrets
from time import monotonic

from aiohttp import ClientError, ClientTimeout
from cryptography.exceptions import InvalidTag

from .homey_status import HomeyPlacementMissing, HomeyUnavailable
from .transport import MAC, NONCE, ReplyTimeout, aes, encode_command, http_mac, local_ipv4, read_limited

from .panel_automation import detected_rgb_connectors

TIMEOUT = ClientTimeout(total=3)
LIFETIME = 900
RENEW_EARLY = 120
PLACEMENT_TIMEOUT = 180
SEALED = re.compile(r"(?:[a-f0-9]{2}){29,110}")


def decode_reply(key, panel, nonce, body):
    try:
        echoed, next_nonce, packed, signature = body.decode("ascii").split(".")
        if (echoed != nonce or not NONCE.fullmatch(next_nonce) or not MAC.fullmatch(signature)
                or not SEALED.fullmatch(packed)
                or not hmac.compare_digest(bytes.fromhex(signature),
                                           http_mac(key, "control-reply", panel, body[:-65].decode("ascii")))):
            raise ValueError
        sealed = bytes.fromhex(packed)
        return aes(key).decrypt(sealed[:12], sealed[12:], None)
    except (ValueError, InvalidTag) as error:
        raise ReplyTimeout("The panel did not authenticate the control response.") from error


@dataclass
class ControlLease:
    peer: str
    key: bytes
    address: str | None = None
    expires: float = 0
    renew_after: float = 0


class SharedPanelControl:
    def __init__(self, studio):
        self.studio = studio
        self.panels = {}
        self.leases = {}
        self.poll_task = None

    def known(self, panel):
        record = self.panels.get(panel)
        return bool(record and self.studio.peers.has_peer(record["peerId"]))

    async def set_incident(self, panel, incident_id, report):
        """Send an incident command to the Homey controller that owns the shared panel."""
        if not self.known(panel) or self.studio.automation.paired(panel):
            raise ValueError("Kies een via Homey gedeeld Button+-paneel.")
        return await self.studio.peers.set_homey_incident(self.panels[panel]["peerId"], panel, incident_id, report)

    def supports_control_firmware(self, panel, minimum=251):
        """Check the advertised firmware for a delegated control feature."""
        version = self.panels.get(panel, {}).get("firmware")
        match = re.fullmatch(r"0\.3\.(\d+)", version) if isinstance(version, str) else None
        return bool(match and int(match[1]) >= minimum)

    def schedule(self):
        if self.poll_task is None or self.poll_task.done():
            self.poll_task = self.studio.spawn_background(self.poll())

    async def poll(self):
        rows, complete = await self.studio.peers.scan()
        found, ambiguous = {}, set()
        for row in rows:
            if row.get("directControl") is not True:
                continue
            panel = row["id"].removeprefix("btn_")
            if panel in found and found[panel]["peerId"] != row["peerId"]:
                ambiguous.add(panel)
            found[panel] = row
        for panel in ambiguous:
            found.pop(panel, None)
        for panel in tuple(self.panels):
            old = self.panels[panel]
            owner_changed = panel in found and found[panel]["peerId"] != old["peerId"]
            if panel in ambiguous or not self.known(panel) or owner_changed or (complete and panel not in found):
                self.panels.pop(panel)
                self.leases.pop(panel, None)
                if not self.studio.automation.paired(panel):
                    self.studio.automation.record_rgb_connectors(panel, None)
                    self.studio.automation.clear(panel)
        for panel, row in found.items():
            previous = self.panels.get(panel, {})
            self.panels[panel] = row
            if (not self.studio.automation.paired(panel)
                    and (not previous or any(row.get(field) != previous.get(field) for field in ("name", "firmware")))):
                self.studio.register({"id": panel, "name": row.get("name") or f"Button+ {panel}",
                                      "firmware": row.get("firmware")})
            if not self.studio.automation.paired(panel) and "rgbConnectors" in row:
                reported = row["rgbConnectors"]
                connectors = tuple(reported) if isinstance(reported, list) and all(
                    type(position) is int and 0 <= position < 6 for position in reported) else None
                self.studio.automation.record_rgb_connectors(panel, connectors)
        await asyncio.gather(*(self.refresh(panel) for panel in tuple(self.panels)
                               if not self.studio.automation.paired(panel)))

    async def read_rgb_connectors(self, panel):
        row = self.panels.get(panel)
        if not self.known(panel):
            raise ValueError("This panel is no longer shared by Homey.")
        peer = row["peerId"]
        result = await self.studio.peers.request_homey("GET", {
            "peerId": peer, "panelId": row["id"], "hardwareOnly": True,
        })
        if (result.get("owner") != {"kind": "homey", "id": peer}
                or result.get("panelId") != row["id"] or not self.known(panel)):
            raise ValueError("Homey did not confirm the requested panel hardware.")
        connectors = result.get("hardware", {}).get("connectors")
        if not isinstance(connectors, list) or not all(
                isinstance(item, dict) and type(item.get("id")) is int and 0 <= item["id"] < 6
                and type(item.get("type")) is int for item in connectors):
            raise ValueError("Homey did not report valid panel hardware.")
        return detected_rgb_connectors(connectors)

    async def refresh(self, panel):
        automation = self.studio.automation
        async with self.studio.transport.lock(panel):
            if panel not in automation.rgb_connectors:
                try:
                    await automation.read_rgb_connectors(panel)
                except (ClientError, OSError, ValueError):
                    pass
            try:
                await automation.refresh_shared(panel)
            except (ClientError, OSError, ValueError):
                if panel in automation.pages:
                    automation.clear(panel)

    async def lease(self, panel, *, force=False):
        if not self.known(panel):
            raise ValueError("This panel is no longer shared by Homey.")
        peer = self.panels[panel]["peerId"]
        lease = self.leases.get(panel)
        key = self.studio.peers.panel_control_key(peer, panel)
        if not lease or lease.peer != peer or lease.key != key:
            lease = self.leases[panel] = ControlLease(peer, key)
        now = monotonic()
        if not force and lease.expires > now and lease.renew_after > now:
            return lease
        lease.renew_after = now + 30
        try:
            grant = await self.studio.peers.panel_control_grant(peer, panel, lease.key)
            if not isinstance(grant, dict) or grant.get("lifetime") != LIFETIME:
                raise ValueError("Homey did not issue a valid panel control grant.")
            address = local_ipv4(grant.get("address"))
            if not self.known(panel) or self.leases.get(panel) is not lease:
                raise ValueError("The Homey panel share changed.")
            lease.address = address
            lease.expires = now + LIFETIME
            lease.renew_after = lease.expires - RENEW_EARLY
        except (ClientError, OSError, ValueError):
            if force or not self.known(panel) or lease.expires <= monotonic():
                raise
        return lease

    async def deploy(self, panel, *, reapply=False):
        record = self.panels.get(panel)
        address = self.studio.peers.peer_address(record["peerId"]) if record else None
        placement = self.studio.homey_status
        panel_id = getattr(placement, "panel_id", None)
        if (not address or not panel_id or panel_id.removeprefix("btn_") != panel
                or not placement.can_place(address, panel_id)):
            raise ValueError("This Homey panel has no design placement permission.")
        target = {"panelId": panel}
        deadline = monotonic() + PLACEMENT_TIMEOUT
        while True:
            try:
                before = await placement.placement("GET", target)
                break
            except HomeyUnavailable:
                if monotonic() >= deadline:
                    raise
                await asyncio.sleep(4)
        revision = before["savedRevision"]
        if not reapply and revision and revision == before["activeRevision"]:
            return {"status": "already_active", "revision": revision}

        operation = secrets.token_hex(16)
        job = {**target, "operationId": operation}
        request = {**job, "expectedRevision": before["expectedRevision"]}
        if reapply:
            request["reapply"] = True
        deadline = monotonic() + PLACEMENT_TIMEOUT
        try:
            status = await placement.placement("POST", request)
        except HomeyUnavailable:
            # A lost POST reply can follow an accepted placement.
            status = None

        while True:
            if status and status["status"] == "succeeded":
                return {"status": "placed", "revision": revision}
            if status and status["status"] != "running":
                raise ValueError(status.get("error") or "Homey heeft de plaatsing niet bevestigd.")
            if monotonic() >= deadline:
                raise ValueError("Homey heeft de plaatsing niet op tijd bevestigd. Controleer het actieve ontwerp op het paneel.")
            await asyncio.sleep(1 if status else 4)
            try:
                status = await placement.placement("GET", job)
            except HomeyUnavailable:
                status = None
            except HomeyPlacementMissing:
                status = None
                try:
                    after = await placement.placement("GET", target)
                except HomeyUnavailable:
                    continue
                # The job can disappear on restart. Require physical evidence of a new placement.
                new_token = after.get("activeDesignToken")
                old_token = before.get("activeDesignToken")
                changed = (before["activeRevision"] != revision
                           or old_token and new_token and new_token != old_token)
                if (revision and changed and after["activeRevision"] == revision and after["available"]
                        and not after["designConflict"] and not after["publishing"]):
                    return {"status": "placed", "revision": revision}

    async def command(self, panel, route, payload):
        lease = await self.lease(panel)
        try:
            return await self.exchange(panel, lease, route, payload)
        except LeaseRejected:
            return await self.exchange(panel, await self.lease(panel, force=True), route, payload)
        except (ClientError, OSError):
            # Request a fresh address next time. A lost reply can follow an executed command.
            lease.renew_after = 0
            raise

    async def exchange(self, panel, lease, route, payload):
        transport = self.studio.transport
        session = transport.session
        base = transport.endpoint({"address": lease.address})
        for _ in range(3):
            async with session.get(f"{base}/control/challenge", timeout=TIMEOUT, allow_redirects=False) as response:
                if response.status == 403:
                    raise LeaseRejected
                response.raise_for_status()
                nonce = (await read_limited(response, 32)).decode("ascii", errors="replace")
            if not NONCE.fullmatch(nonce):
                raise ReplyTimeout("The panel did not provide a valid control challenge.")
            packet = encode_command(lease.key, panel, nonce, route, payload, direction="control")
            async with session.post(f"{base}/control", data=packet, timeout=TIMEOUT, allow_redirects=False) as response:
                if response.status == 409:
                    continue
                if response.status == 403:
                    raise LeaseRejected
                response.raise_for_status()
                if response.status != 200:
                    raise ReplyTimeout("The panel did not confirm the command.")
                return decode_reply(lease.key, panel, nonce, await read_limited(response, 351))
        raise ReplyTimeout("The panel control challenge changed repeatedly.")


class LeaseRejected(ReplyTimeout):
    """The panel rejected the current grant before executing an operation."""

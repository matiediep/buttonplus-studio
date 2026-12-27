"""Controller ownership, Desktop handover and Homey source permissions."""
from copy import deepcopy
import re

from aiohttp import ClientError

from . import light_scenes
from .catalogue import room_id, source_parts
from .design_snapshot import compact, read_desktop_archive
from .controller_network import _pair_address
from .pairing import local_ipv4
from .source_actions import config_value
from .values import derived_sources


def homey_template_source(source):
    """Recognize a source identifier belonging to a Homey device."""
    if not isinstance(source, str):
        return False
    identifier, separator, capability = source.partition("|")
    if not (separator and capability):
        return False
    return bool(re.fullmatch(r"(?:studio-light-room:)?[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}", identifier))



class ControllerLinks:
    """Own controller transfers and permissions in the existing Studio store."""

    def __init__(self, studio):
        """Keep transfer jobs separate from the durable pairing information."""
        self.studio = studio
        self.handover_jobs = {}

    def display_inventory(self):
        """Merge the persisted Desktop inventory with the current Homey status."""
        linked = dict(self.studio.data.get("linkedDesktopPanels", {}))
        if live := self.studio.homey_status.panel:
            linked[live["id"]] = {**linked.get(live["id"], {"pages": []}), **live}
        return list(linked.values())

    def foreign_registration(self, panel):
        """Read ownership metadata without returning pairing credentials."""
        return self.studio.data.get("linkedDesktopPanels", {}).get(panel, {})

    def transfer_for_placement(self, panel):
        """Expose the transfer attributes needed to authorize design placement."""
        transfer = self.studio.data.get("desktopHandovers", {}).get(panel, {})
        return {"mode": transfer.get("mode"), "completed": transfer.get("completed")}

    def forget_local_panel(self, panel):
        """Discard completed transfer metadata as part of the panel removal transaction."""
        handover = self.studio.data.get("desktopHandovers", {}).get(panel)
        if handover and not handover.get("completed"):
            raise ValueError("Rond de Desktop-paneeloverdracht eerst af.")
        self.studio.data.get("desktopHandovers", {}).pop(panel, None)
        self.studio.data.get("linkedDesktopPanels", {}).pop(panel, None)

    def direct_panels(self):
        """List Homey-managed panels with a direct live-value configuration."""
        return tuple(self.studio.data.get("directLiveInputs", {}))

    def direct_input(self, panel):
        """Return the current authorization and delivery record for the sender."""
        return self.studio.data.get("directLiveInputs", {}).get(panel)

    async def confirm_direct_address(self, panel, entry, address, mac):
        """Persist a verified new address only while the same grant is active."""
        async with self.studio.edit:
            if self.direct_input(panel) is not entry:
                return False
            previous = {**entry}
            entry.update(address=address, mac=mac)
            try:
                await self.studio.save()
            except BaseException:
                entry.clear()
                entry.update(previous)
                raise
            return True

    async def allow_live_inputs(self, body):
        """Grant access to specific Home Assistant sources on the selected panel."""
        panel, sources = body.get("panelId"), body.get("sources")
        if (not isinstance(panel, str) or not re.fullmatch(r"[a-f0-9]{6}", panel)
                or not isinstance(sources, list) or len(sources) > 128
                or any(not source_parts(source) or not self.studio.devices.reading(source)[1].get("getable") for source in sources)):
            raise ValueError("Kies geldige Home Assistant-entiteiten voor dit paneel.")
        async with self.studio.edit:
            allowed = self.studio.data.get("directLiveAllowed", {})
            if panel not in allowed and len(allowed) >= 13:
                raise ValueError("Te veel gekoppelde panelen.")
            selected = list(dict.fromkeys([*allowed.get(panel, []), *sources]))
            if len(selected) > 128:
                raise ValueError("Te veel rechtstreekse Home Assistant-bronnen.")
            self.studio.data["directLiveAllowed"] = {**allowed, panel: selected}
            try:
                await self.studio.save()
            except BaseException:
                self.studio.data["directLiveAllowed"] = allowed
                raise
        return {"configured": True}

    async def link_desktop(self, panels):
        """Validate and remember the display-only inventory supplied by Desktop."""
        def text(value):
            return isinstance(value, str) and 0 < len(value) <= 160

        revision_keys = ("savedRevision", "activeRevision")

        if not isinstance(panels, list) or len(panels) > 100:
            raise ValueError("Ongeldige lijst met panelen uit Button+ Studio Desktop.")
        for panel in panels:
            if (not isinstance(panel, dict) or not isinstance(panel.get("id"), str)
                or not re.fullmatch(r"[a-f0-9]{6}", panel["id"]) or panel.get("controller") not in {"homey", "desktop"}
                or not text(panel.get("name")) or not isinstance(panel.get("token"), str)
                or not re.fullmatch(r"[a-f0-9]{8}", panel["token"]) or panel["token"] == "00000000"
                or not text(panel.get("firmware")) or not isinstance(panel.get("pages"), list) or len(panel["pages"]) > 64
                or any(panel.get(key) is not None and (not isinstance(panel[key], str)
                       or not re.fullmatch(r"[a-f0-9]{1,16}", panel[key])) for key in revision_keys)
                or any(not isinstance(page, dict) or not text(page.get("name"))
                       or not isinstance(page.get("devices"), list) or len(page["devices"]) > 30
                       or any(not text(name) for name in page["devices"]) for page in panel["pages"])):
                raise ValueError("Ongeldig paneelontwerp uit Button+ Studio Desktop.")
        # This inventory is display-only. Never copy it into Studio's deployable state.
        async with self.studio.edit:
            stored = self.studio.data.get("linkedDesktopPanels", {})
            linked = {**stored}
            for panel in panels:
                linked[panel["id"]] = {**{key: panel[key] for key in ("id", "controller", "name", "token", "firmware")},
                    **{key: panel[key] for key in revision_keys if key in panel},
                    "pages": [{"name": page["name"], "devices": page["devices"]} for page in panel["pages"]]}
            if len(linked) > 100:
                raise ValueError("Te veel gekoppelde panelen.")
            if linked != stored:
                self.studio.data["linkedDesktopPanels"] = linked
                try:
                    await self.studio.save()
                except BaseException:
                    self.studio.data["linkedDesktopPanels"] = stored
                    raise
        return {"panels": await self.studio.confirmed_panel_summaries()}


    def check_pairing_owner(self, panel, allow_desktop=False, *, only_desktop=False):
        """Reject a pairing when the known owner cannot be replaced."""
        linked = self.studio.data.get("linkedDesktopPanels", {}).get(panel)
        if only_desktop and linked and linked["controller"] == "homey":
            return
        if linked and panel not in self.studio.data["applied"] and not (allow_desktop and linked["controller"] == "desktop"):
            raise ValueError("Dit paneel wordt beheerd via Button+ Studio Desktop of Homey.")


    async def verify_pairing_owner(self, panel, allow_desktop=False, *, verified_unpaired_usb=False):
        """Verify Desktop and Homey ownership for an existing pairing."""
        self.check_pairing_owner(panel, allow_desktop, only_desktop=True)
        await self.studio.peers.check_pairing_owner(panel, verified_unpaired_usb=verified_unpaired_usb)


    async def verify_add_panel_owner(self, panel, address, *, verified_unpaired_usb=False):
        """Verify ownership and the pairing condition of a new panel."""
        if panel in self.studio.data["panels"]:
            await self.verify_pairing_owner(panel, allow_desktop=True)
            return
        self.check_pairing_owner(panel, allow_desktop=True, only_desktop=True)

        async def verify_unpaired():
            return verified_unpaired_usb or await self.studio.transport.confirm_unpaired(address)

        await self.studio.peers.check_new_panel_owner(panel, verify_unpaired)


    def desktop_handover_status(self, panel):
        """Expose the current result of a Desktop controller transfer."""
        transfer = self.studio.data.get("desktopHandovers", {}).get(panel)
        if not transfer:
            return {"status": "missing"}
        if transfer.get("completed"):
            return {"status": "completed", "mode": transfer["mode"]}
        record = self.studio.data["panels"].get(panel)
        if record and record.get("desktopHandover") == transfer["token"]:
            return {"status": "paired", "mode": transfer["mode"]}
        job = self.handover_jobs.get(panel)
        if job:
            return job
        return {"status": "pending", "mode": transfer["mode"]}


    async def desktop_handover(self, body):
        """Validate and coordinate an explicitly requested Desktop transfer."""
        panel, token, mac = body.get("panelId"), body.get("token"), body.get("mac")
        if (not isinstance(panel, str) or not re.fullmatch(r"[a-f0-9]{6}", panel)
                or not isinstance(mac, str) or not re.fullmatch(r"(?:[a-f0-9]{2}:){5}[a-f0-9]{2}", mac)
                or not mac.replace(":", "").endswith(panel)
                or not isinstance(token, str) or not re.fullmatch(r"[a-f0-9]{8}", token) or token == "00000000"):
            raise ValueError("Ongeldige paneeloverdracht.")
        transfers = self.studio.data.setdefault("desktopHandovers", {})
        transfer = transfers.get(panel)
        if transfer and (transfer["token"], transfer["mac"]) != (token, mac):
            raise ValueError("Het paneel is gewijzigd sinds de overdracht.")
        if body.get("action") == "complete":
            if not transfer:
                raise ValueError("Geen paneeloverdracht gevonden.")
            if transfer.get("completed"):
                return self.desktop_handover_status(panel)
            async with self.studio.transport.lock(panel), self.studio.edit:
                active = await self.studio.transport.status(panel)
                applied = self.studio.data["applied"].get(panel, {})
                if (active[:4].hex() == token or active[:4].hex() != applied.get("token")
                        or int.from_bytes(active[4:], "little") != applied.get("size")):
                    raise ValueError("De nieuwe indeling is nog niet bevestigd door het paneel.")
                pairing = transfer.pop("pairing", None)
                transfer["completed"] = True
                try:
                    await self.studio.save()
                except BaseException:
                    transfer.pop("completed")
                    if pairing is not None:
                        transfer["pairing"] = pairing
                    raise
            return self.desktop_handover_status(panel)
        if not transfer:
            mode, fingerprint = body.get("mode"), body.get("fingerprint")
            snapshots = body.get("snapshots")
            linked = self.studio.data.get("linkedDesktopPanels", {}).get(panel, {})
            if linked.get("controller") != "desktop" or linked.get("token") != token or panel in self.studio.data["panels"]:
                raise ValueError("Koppel eerst het actieve Desktop-paneel.")
            if (mode not in ("starter", "preserve") or not isinstance(snapshots, dict)
                    or set(snapshots) != {"active", "saved", "icons"}
                    or not isinstance(snapshots["icons"], list) or len(compact(snapshots)) > 4 * 1024 * 1024
                    or any(not isinstance(snapshots[key], dict) or snapshots[key].get("version") != 1
                           or [item.get("id") for item in snapshots[key].get("panels", [])] != [panel]
                           for key in ("active", "saved"))
                    or (mode == "starter" and (not isinstance(fingerprint, str)
                                              or not re.fullmatch(r"[a-f0-9]{64}", fingerprint)))):
                raise ValueError("Ongeldige reservekopie voor de paneeloverdracht.")
            transfer = {"mode": mode, "fingerprint": fingerprint, "token": token, "mac": mac,
                        "address": local_ipv4(body.get("address")), "snapshots": snapshots}
            async with self.studio.edit:
                if panel in transfers or len(transfers) >= 13:
                    raise ValueError("Er loopt al een paneeloverdracht.")
                transfers[panel] = transfer
                try:
                    await self.studio.save()
                except BaseException:
                    transfers.pop(panel)
                    raise
        status = self.desktop_handover_status(panel)
        if status["status"] in {"paired", "running", "completed"}:
            return status
        if not isinstance(body.get("code"), str) and not transfer.get("pairing"):
            return {"status": "code-required"}
        self.handover_jobs[panel] = {"status": "running", "mode": transfer["mode"]}
        self.studio.spawn(self.pair_desktop_handover(panel, transfer, body.get("code")))
        return self.handover_jobs[panel]


    async def pair_desktop_handover(self, panel, transfer, code):
        """Pair or recover the staged controller transfer and register the panel."""
        async def verify(ident):
            await self.verify_pairing_owner(ident, allow_desktop=True)
            if ident in self.studio.data["panels"]:
                raise ValueError("Dit paneel is al gekoppeld aan Home Assistant.")

        async def register(record, inventory):
            archive = read_desktop_archive(await self.studio.transport.archive(panel), panel)
            if (inventory["designToken"] != transfer["token"] or not archive
                    or (transfer["mode"] == "starter" and archive.get("starterFingerprint") != transfer["fingerprint"])):
                raise ValueError("De actieve Desktop-configuratie is gewijzigd.")
            await self.studio.panel_registration.register_pairing(record, inventory, handover=transfer)

        async def stage(record):
            async with self.studio.edit:
                old = transfer.get("pairing")
                transfer["pairing"] = record
                try:
                    await self.studio.save()
                except BaseException:
                    if old:
                        transfer["pairing"] = old
                    else:
                        transfer.pop("pairing")
                    raise

        try:
            if pending := transfer.get("pairing"):
                # Recover an authenticated pairing if the controller accepted it before a restart.
                async with self.studio.transport.lock(panel):
                    try:
                        inventory = await self.studio.transport.inventory_locked(panel)
                    except (OSError, ClientError, TimeoutError, ValueError):
                        if not code:
                            self.handover_jobs[panel] = {"status": "code-required"}
                            return
                    else:
                        await register(pending, inventory)
                        self.handover_jobs.pop(panel, None)
                        return
            await self.studio.transport.pair(transfer["address"], await _pair_address(self.studio, transfer["address"]), code, "", register,
                                      expected_id=panel, expected_mac=transfer["mac"], verify=verify, stage=stage)
            self.handover_jobs.pop(panel, None)
        except Exception as error:
            self.handover_jobs[panel] = {"status": "failed", "error": str(error) or "Paneel reageert niet."}


    @staticmethod
    def template_target(source):
        """Identify the entity or light area addressed by a shared source."""
        if not isinstance(source, str):
            return None
        if parts := source_parts(source):
            return parts[2]
        identifier, _, capability = source.partition("|")
        if capability and room_id(identifier):
            return identifier
        return None


    def template_targets(self, panel, peer):
        """Return the devices authorized for a specific panel and Homey installation."""
        return self.studio.data.get("directTemplateDevices", {}).get(panel, {}).get(peer, [])


    async def allow_template_devices(self, body):
        """Grant the selected entity or area access for this Homey panel."""
        panel, peer, sources = (body.get(key) for key in ("panelId", "peerId", "sources"))
        if (not isinstance(panel, str) or not re.fullmatch(r"[a-f0-9]{6}", panel)
                or not isinstance(peer, str) or not self.studio.peers.has_peer(peer)
                or not isinstance(sources, list) or not 1 <= len(sources) <= 128):
            raise ValueError("Kies apparaten voor een gekoppeld Homey-paneel.")
        targets = []
        for source in sources:
            target = self.template_target(source)
            if not target or not (self.studio.devices.reading(source)[1] or {}).get("getable"):
                raise ValueError("Kies een geldig Home Assistant-apparaat voor dit paneel.")
            targets.append(target)
        async with self.studio.edit:
            if not self.studio.peers.has_peer(peer):
                raise ValueError("Koppel eerst Homey met Studio.")
            records = self.studio.data.get("directTemplateDevices", {})
            previous = records.get(panel, {})
            selected = list(dict.fromkeys([*previous.get(peer, []), *targets]))
            if len(selected) > 256 or panel not in records and len(records) >= 13:
                raise ValueError("Te veel rechtstreekse Home Assistant-apparaten.")
            if previous.get(peer) != selected:
                self.studio.data["directTemplateDevices"] = {**records, panel: {**previous, peer: selected}}
                try:
                    await self.studio.save()
                except BaseException:
                    self.studio.data["directTemplateDevices"] = records
                    raise
        return {"configured": True}


    def allow_direct_binding(self, panel, peer, row):
        """Validate all dependencies of one direct live-value binding."""
        targets = self.template_targets(panel, peer)
        allowed = self.studio.data.get("directLiveAllowed", {}).get(panel, [])
        dependencies = {item for source in self.studio.binding_sources(row) for item in derived_sources(source)}
        return bool(dependencies and all(
            item in allowed or self.template_target(item) in targets for item in dependencies))


    def read_peer_template_power(self, peer, body):
        """Read only active power bindings granted to this peer for the confirmed panel."""
        panel, token, sources = (body.get(field) for field in ("panelId", "token", "sources"))
        entry = self.direct_input(panel) if isinstance(panel, str) else None
        if (not entry or entry["peer"] != peer or entry["token"] != token or not isinstance(sources, list)
                or not 1 <= len(sources) <= 30 or not all(isinstance(source, str) for source in sources)):
            raise ValueError("Deze paneelwaarden zijn niet gedeeld.")
        active = {item for row in entry["rows"] for source in self.studio.binding_sources(row)
                  for item in derived_sources(source)}
        targets = self.template_targets(panel, peer)
        if any(source not in active or self.template_target(source) not in targets
               or source.split("|", 1)[-1].split(".")[0] != "onoff" for source in sources):
            raise ValueError("Dit apparaat is niet gedeeld voor het actieve ontwerp.")
        return [self.studio.reading(source, panel).get("value") for source in sources]


    async def run_peer_template_action(self, peer, body):
        """Validate the owner, active design and permitted device before dispatch."""
        panel, token, action = (body.get(field) for field in ("panelId", "token", "action"))
        entry = self.direct_input(panel) if isinstance(panel, str) else None
        if (not entry or entry["peer"] != peer or entry["token"] != token or not isinstance(action, str)
                or len(action) > 1024):
            raise ValueError("Deze paneelactie is niet gedeeld.")
        config = config_value(action)
        fields = action.split("|")
        target = config["topic"] if config else self.template_target("|".join(fields[1:3]))
        active_targets = {
            self.template_target(item) for row in entry["rows"]
            for source in self.studio.binding_sources(row) for item in derived_sources(source)
        }
        if not target or target not in active_targets or target not in self.template_targets(panel, peer):
            raise ValueError("Dit apparaat is niet gedeeld voor het actieve ontwerp.")
        if config:
            if target.partition(".")[0] not in {"light", "switch", "fan", "input_boolean"} or config["payload"] not in ("toggle", "turn_on", "turn_off"):
                raise ValueError("Kies een geldige lampactie.")
            return await self.studio.source_actions.action(config)
        if fields[0] == "scene-list" and len(fields) == 3:
            return light_scenes.labels(light_scenes.choices(self.studio.devices), "|".join(fields[1:3]))
        if fields[0] == "scene" and len(fields) == 4:
            return await light_scenes.activate(self.studio, "|".join(fields[1:3]), fields[3])
        if self.studio.source_actions.is_room_action(action):
            return await self.studio.source_actions.room_action(action)
        if action.startswith("media-group-control|"):
            allowed = active_targets & set(self.template_targets(panel, peer))
            return await self.studio.source_actions.control_media_group(action, allowed)
        if action.startswith(("media-toggle|", "media-press|", "media-play|", "media-pause|")):
            return await self.studio.source_actions.media_action(action)
        if action.startswith("cover|"):
            return await self.studio.source_actions.cover_action(action)
        if action.startswith("heat-mode|"):
            return await self.studio.source_actions.heat_mode_action(action)
        if action.startswith(("adjust|", "set|")):
            return await self.studio.source_actions.numeric_action(action)
        raise ValueError("Deze apparaatfunctie is niet beschikbaar.")


    async def set_live_inputs(self, peer, body):
        """Validate and store the requested live inputs granted to a Homey panel."""
        panel, key, token = (body.get(field) for field in ("panelId", "key", "token"))
        address = local_ipv4(body.get("address"))
        rows = body.get("rows")
        if (not all(isinstance(value, str) and re.fullmatch(pattern, value)
                    for value, pattern in ((panel, "[a-f0-9]{6}"), (key, "[a-f0-9]{64}"), (token, "[a-f0-9]{8}")))
                or not isinstance(rows, list) or not 1 <= len(rows) <= 128):
            raise ValueError("Ongeldige paneelkoppeling voor livewaarden.")
        identifiers = set()
        for row in rows:
            if (not isinstance(row, dict) or type(row.get("id")) is not int or not 1 <= row["id"] <= 65535
                    or row["id"] in identifiers or not isinstance(row.get("source"), str)
                    or not (isinstance(row.get("item"), dict) or row.get("devicePage") is True
                            or isinstance(row.get("mediaArt"), dict))
                    or not self.allow_direct_binding(panel, peer, row)):
                raise ValueError("Kies deze livebronnen eerst in Home Assistant.")
            if "mediaArt" in row:
                from .media_artwork import valid_binding
                if not valid_binding(row):
                    raise ValueError("Ongeldige media-afbeelding.")
            identifiers.add(row["id"])
        if body.get("validateOnly") is True:
            return {"configured": True}
        entry = {"peer": peer, "address": address, "key": key, "token": token, "rows": deepcopy(rows)}
        async with self.studio.edit:
            if not self.studio.peers.has_peer(peer):
                raise ValueError("Koppel eerst Homey met Studio.")
            records = self.studio.data.get("directLiveInputs", {})
            if panel in records and records[panel]["peer"] != peer:
                raise ValueError("Het ontwerp van dit paneel staat op een andere installatie.")
            if mac := records.get(panel, {}).get("mac"):
                entry["mac"] = mac
            if len(records) >= 13 and panel not in records:
                raise ValueError("Te veel gekoppelde panelen.")
            self.studio.data["directLiveInputs"] = {**records, panel: entry}
            try:
                await self.studio.save()
            except BaseException:
                self.studio.data["directLiveInputs"] = records
                raise
        self.studio.queue_direct_values(panel, initial=records.get(panel) != entry)
        return {"configured": True}


    async def place_peer_workspace(self, method, body):
        """Forward placement only when the permitted owner and revisions match."""
        peer_id, panel_id = body.get("peerId"), body.get("panelId")
        address = self.studio.peers.peer_address(peer_id) if isinstance(peer_id, str) else None
        if not address or not self.studio.homey_status.can_place(address, panel_id):
            raise ValueError("Dit Homey-paneel is niet gedeeld voor plaatsing.")
        payload = {"panelId": panel_id.removeprefix("btn_")}
        if "operationId" in body:
            payload["operationId"] = body["operationId"]
        if method == "GET" and "operationId" in payload:
            return await self.studio.homey_status.placement(method, payload)

        revision = body.get("workspaceRevision")
        if not isinstance(revision, str) or not re.fullmatch(r"[a-f0-9]{64}", revision):
            raise ValueError("Open eerst de nieuwste versie van het ontwerp.")
        status = await self.studio.homey_status.placement("GET", {"panelId": payload["panelId"]})
        workspace = await self.studio.peers.request_homey("GET", {
            "peerId": peer_id, "panelId": panel_id, "knownRevision": revision,
        })
        if (workspace.get("unchanged") is not True or workspace.get("revision") != revision
                or workspace.get("owner") != {"kind": "homey", "id": peer_id}
                or workspace.get("panelId") != panel_id
                or method == "POST" and body.get("expectedRevision") != status.get("expectedRevision")):
            raise ValueError("Dit paneelontwerp is elders gewijzigd. Open de nieuwste versie.")
        if method == "GET":
            return status
        payload["expectedRevision"] = status["expectedRevision"]
        return await self.studio.homey_status.placement(method, payload)

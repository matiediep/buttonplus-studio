"""Place and recover panel designs through the native Home Assistant controller."""
import asyncio
import base64
from copy import deepcopy
import re
import secrets
import struct

from . import light_scenes
from . import media_favorites
from .deployment_result import DeploymentResult
from .design_compiler import compile_saved_design
from .design_snapshot import compact, contextual_screen_faces, encode_archive, prune_unused_starter, read_desktop_archive
from .firmware_packages import BUNDLED_BUILD, STARTER_MIGRATION_BUILD, build
from .panel_automation import validate_switches
from .panel_clock import has_clock_record
from .template_names import normalize_template_names
from .transport import DESIGN_MAX, MINIMUM_BUILD
from .values import temperature_offset

STARTER_VERSION = 1
AUDIO_LAYOUT_BUILD = 339


class Placement:
    """Own local deployment jobs and the transition from pending to confirmed designs."""

    def __init__(self, studio):
        """Use the native controller for persistence, transport and lifecycle."""
        self.studio = studio
        self._jobs = {}

    def clear(self):
        """Discard operation results after the controller has stopped its tasks."""
        self._jobs.clear()

    def has_running(self):
        """Report whether a placement prevents incompatible controller operations."""
        return any(job["status"] == "running" for job in self._jobs.values())

    def start(self, body):
        """Start or resume observation of an editor placement operation."""
        operation = body["operationId"]
        if self._begin_deployment(operation, body["panelId"], reset=body.get("resetDefault") is True):
            self.studio.spawn(self._deploy_job(operation, body))
        return {"operationId": operation}

    async def status(self, operation):
        """Return the existing editor response for a running or completed operation."""
        status = self._jobs[operation]
        if status["status"] == "succeeded":
            result = await self.studio.hass.async_add_executor_job(status["storedResult"].read)
            return {"status": "succeeded", "result": result}
        return status

    def can_deploy(self, panel, token, size):
        """Check whether the panel is empty or runs a design owned by this controller."""
        if token == "00000000" and size == 0:
            return True
        applied = self.studio.data["applied"].get(panel, {})
        return applied.get("token") == token and not applied.get("foreign")

    def can_place_starter(self, panel, token, size):
        """Check whether the active design may be replaced by the starter layout."""
        record = self.studio.data["panels"].get(panel, {})
        if build(record.get("firmware")) < BUNDLED_BUILD or record.get("foreignDesign"):
            return False
        if token == "00000000" and size == 0:
            return True
        if self.can_replace_desktop_design(panel, token):
            return True
        migration = record.get("starterMigration195") or {}
        return (not migration.get("completed") and migration.get("token") == token
                and self.can_deploy(panel, token, size))

    def can_replace_desktop_design(self, panel, token):
        """Check whether a staged Desktop starter transfer matches the panel."""
        record = self.studio.data["panels"].get(panel, {})
        return record.get("starterDesktopBase") == token and not record.get("starterVersion")

    async def reconcile_placement(self, panel, status):
        """Promote an interrupted or completed placement when token and size match."""
        data = self.studio.data
        if panel not in data["placements"]:
            return
        async with self.studio.edit:
            placement = data["placements"].get(panel)
            if (not placement or status[:4].hex() != placement["token"]
                    or int.from_bytes(status[4:], "little") != placement["size"]):
                return
            previous_applied = data["applied"].copy()
            previous_designs = data.get("previousDesigns", {})
            if previous_applied.get(panel, {}).get("state"):
                data["previousDesigns"] = {**previous_designs, panel: {
                    "state": previous_applied[panel]["state"], "token": previous_applied[panel].get("token"),
                }}
            data["applied"][panel] = placement
            data["placements"].pop(panel)
            previous_state = data["state"]
            previous_revision = data["revision"]
            placed = next(item for item in placement["state"]["panels"] if item["id"] == panel)
            if placement.get("resetDefault") and placement["revision"] == previous_revision:
                data["state"] = deepcopy(placement["state"])
                data["revision"] += 1
                placement["revision"] = data["revision"]
                for other, applied in previous_applied.items():
                    if other != panel and applied.get("revision") == previous_revision:
                        data["applied"][other] = {**applied, "revision": data["revision"]}
            target = next((item for item in data["state"]["panels"] if item["id"] == panel), None)
            original = target.copy() if target is not None else None
            if target is not None and placement["revision"] == data["revision"]:
                target["dirty"] = False
            record = data["panels"].get(panel, {})
            original_version = record.get("starterVersion")
            original_migration = record.get("starterMigration195")
            original_desktop_base = record.get("starterDesktopBase")
            original_usb_recovery = record.get("usbRecoveryStarter")
            if placement.get("usbRecovery"):
                record.pop("usbRecoveryStarter", None)
            if placement.get("resetDefault"):
                record["starterVersion"] = STARTER_VERSION
            if (placement.get("starter") or placement.get("resetDefault")) and original_migration:
                record["starterMigration195"] = {**original_migration, "completed":True}
            if (target is not None and target.get("starterVersion") == STARTER_VERSION
                    and placed.get("initialDeployPending") and placed.get("starterBase") == target.get("starterBase")):
                target.pop("initialDeployPending", None)
                target.pop("starterBase", None)
                record["starterVersion"] = STARTER_VERSION
            if placement.get("starter"):
                record.pop("starterDesktopBase", None)
            try:
                await self.studio.save()
            except BaseException:
                data["previousDesigns"] = previous_designs
                if data["state"] is not previous_state:
                    placement["revision"] = previous_revision
                    data["state"] = previous_state
                    data["revision"] = previous_revision
                data["placements"][panel] = placement
                if target is not None:
                    target.clear()
                    target.update(original)
                if original_version is None:
                    record.pop("starterVersion", None)
                else:
                    record["starterVersion"] = original_version
                if original_migration is not None:
                    record["starterMigration195"] = original_migration
                if original_desktop_base is not None:
                    record["starterDesktopBase"] = original_desktop_base
                if original_usb_recovery is not None:
                    record["usbRecoveryStarter"] = original_usb_recovery
                data["applied"] = previous_applied
                raise
        self.studio.placement_confirmed(panel)

    def resetting_panel(self):
        """Return whether a running placement restores a default layout."""
        return any(job["status"] == "running" and job.get("resetDefault") for job in self._jobs.values())

    async def reset_firmware(self, panel):
        """Verify that a paired panel supports restoring a default layout."""
        if panel not in self.studio.data["panels"]:
            raise ValueError("Kies een bestaand Button+-paneel.")
        job = getattr(getattr(self.studio, "firmware", None), "last", None) or {}
        if job.get("panelId") == panel and job.get("status") == "running":
            raise ValueError("Wacht tot de paneelbewerking klaar is.")
        firmware = await self.studio.transport.firmware_version(panel)
        if build(firmware) < STARTER_MIGRATION_BUILD:
            raise ValueError("Voor het herstellen van de standaardconfiguratie is paneelfirmware 0.3.195 of hoger nodig. Werk het paneel bij en probeer opnieuw.")
        return firmware

    def _apply_reset_design(self, snapshot, panel, design):
        """Build and validate the replacement default layout within a draft snapshot."""
        if (not isinstance(design, dict) or not isinstance(target := design.get("panel"), dict)
                or target.get("id") != panel or target.get("demo") or not target.get("pages")
                or target.get("initialDeployPending") or target.get("starterVersion") != STARTER_VERSION):
            raise ValueError("Ongeldig Button+ Studio-ontwerp.")
        prune_unused_starter(snapshot, panel)
        snapshot["panels"] = [target if item["id"] == panel else item for item in snapshot["panels"]]
        for key in ("screens", "modules", "pageTemplates"):
            added = design.get(key)
            existing = snapshot.get(key, [])
            ids = {item["id"] for item in existing}
            if not isinstance(added, list):
                raise ValueError("Ongeldig Button+ Studio-ontwerp.")
            for item in added:
                if not isinstance(item, dict) or not isinstance(item.get("id"), str) or item["id"] in ids:
                    raise ValueError("Ongeldig Button+ Studio-ontwerp.")
                ids.add(item["id"])
            if key == "pageTemplates":
                normalize_template_names({"panels": [target], "pageTemplates": added}, existing=existing)
            snapshot[key] = [*existing, *added]
        if len(compact(snapshot)) > 4*1024*1024:
            raise ValueError("Het ontwerp is te groot.")

    async def deploy(self, panel, body, *, saved_inputs=None, confirmed=None):
        """Validate, upload and confirm a compiled design for a single panel."""
        def check_placement():
            """Recheck the draft and the inputs used by the headless compiler."""
            if confirmed is None:
                self.studio.check(body)
            elif self.studio.confirmed_design(panel) is not confirmed or panel in self.studio.data["placements"]:
                raise ValueError("Het actieve ontwerp is intussen gewijzigd.")
            if saved_inputs is not None:
                record, icons, settings, _hardware = saved_inputs
                if (self.studio.data["panels"].get(panel) is not record or self.studio.data["icons"] != icons
                        or self.studio.data["settings"] != settings):
                    raise ValueError("Het paneel of de ontwerpinstellingen zijn gewijzigd. Probeer opnieuw.")

        check_placement()
        revision = self.studio.data["revision"] if confirmed is None else confirmed["revision"]
        snapshot = deepcopy(self.studio.data["state"] if confirmed is None else confirmed["state"])
        reset = body.get("resetDefault") is True
        usb_recovery = body.get("usbRecovery") is True
        if reset:
            firmware = await self.reset_firmware(panel)
            if firmware != body.get("resetFirmware"):
                raise ValueError("De firmware is intussen gewijzigd. Probeer opnieuw.")
            self._apply_reset_design(snapshot, panel, body.get("resetDesign"))
        target = next(item for item in snapshot["panels"] if item["id"] == panel)
        for page in target["pages"]:
            for device in page.get("devices", []):
                if device.get("coverType") == "shutter":
                    device.pop("tilt", None)
                    device.update(adjustPosition=False, adjustTilt=False, tiltSet=False,
                                  tiltDirections=[None, None])
        if saved_inputs is not None and body.get("sceneSnapshot"):
            if light_scenes.populate(self.studio, snapshot, panel) != body["sceneSnapshot"]:
                raise ValueError("De scènes zijn intussen gewijzigd. Probeer opnieuw.")
        favorites = body.get("mediaFavorites", {})
        if not isinstance(favorites, dict):
            raise ValueError("Ongeldige mediafavorieten.")
        media_devices = list(self.studio.media_devices(target))
        for entity, device in media_devices:
            if entity not in favorites or favorites[entity] is None:
                continue
            options = favorites[entity]
            categorized = isinstance(options, dict) and set(options) == {"items"}
            if categorized:
                options = options["items"]
            if not isinstance(options, list) or len(options) > media_favorites.MAX_FAVORITES or not all(isinstance(item, dict) for item in options):
                raise ValueError("Ongeldige mediafavorieten.")
            device["favorites"] = media_favorites.clean(options)
            if "favoriteArtwork" in body:
                for favorite in device["favorites"]:
                    favorite.pop("image", None)
            if categorized:
                device["favoriteCategories"] = True
            else:
                device.pop("favoriteCategories", None)
            if len(device["favorites"]) != len(options):
                raise ValueError("Ongeldige mediafavorieten.")
        # Accept only references to favourites belonging to this panel's placed players.
        references = body.get("favoriteArtwork", {})
        allowed = {(entity, item["id"]) for entity, device in media_devices for item in device.get("favorites", [])}
        if not isinstance(references, dict) or any(
            not isinstance(refs, dict) or not refs or any(
                (entity, identifier) not in allowed or type(slot) is not int or not 1 <= slot <= 255
                for identifier, slot in refs.items()
            ) for entity, refs in references.items()
        ):
            raise ValueError("Ongeldige verwijzing naar een favoriet.")
        groups = body.get("mediaGroups", {})
        if not isinstance(groups, dict):
            raise ValueError("Ongeldige kamergroepen.")
        catalogue = self.studio.media_groups.catalogue() if any(groups.get(entity) for entity, _ in media_devices) else {}
        for entity, device in media_devices:
            peers = groups.get(entity, [])
            allowed = {peer["id"] for peer in catalogue.get(entity, [])}
            if (not isinstance(peers, list) or len(peers) > 30 or
                    any(not isinstance(peer, dict) or not isinstance(peer.get("id"), str) or
                        not isinstance(peer.get("name"), str) or not 0 < len(peer["name"]) <= 120 for peer in peers) or
                    len({peer["id"] for peer in peers}) != len(peers)):
                raise ValueError("Ongeldige kamergroepen.")
            device["groups"] = [{"id": peer["id"], "name": peer["name"]} for peer in peers if peer["id"] in allowed]
        encoded=body["wire"]
        if len(encoded)>DESIGN_MAX*4//3+8:
            raise ValueError("Het ontwerp is te groot.")
        wire=base64.b64decode(encoded,validate=True)
        ntp_clock=has_clock_record(wire)
        values=body.get("values",[])
        switches = validate_switches(body.get("switches", []), sum(bool(page["enabled"]) for page in target["pages"]))
        if not isinstance(values, list) or any(
            not isinstance(row, dict) or type(row.get("id")) is not int or not 1 <= row["id"] <= 65535 for row in values
        ) or len({row["id"] for row in values}) != len(values):
            raise ValueError("Ongeldige schermwaarden.")
        if target.get("demo"):
            self.studio.data["applied"][panel]={"revision":revision,"values":[]}
            await self.studio.save()
            return {"bytes":len(wire)}
        async with self.studio.transport.lock(panel):
            check_placement()
            firmware = None
            if saved_inputs is not None or "backupFirmware" in target:
                firmware = (await self.studio.transport.probe_info_locked(panel)).get("firmware")
            if "backupFirmware" in target:
                self.studio.backups.check_firmware(target, firmware)
            if saved_inputs is not None:
                hardware = saved_inputs[3]
                current = await self.studio.transport.inventory_locked(panel)
                if firmware != hardware["firmware"] or current["connectors"] != hardware["connectors"]:
                    raise ValueError("De firmware of modules van het paneel zijn gewijzigd. Probeer opnieuw.")
                status = bytes.fromhex(current["designToken"]) + struct.pack("<I", current["designSize"])
            else:
                status = await self.studio.transport.status(panel)
            await self.reconcile_placement(panel, status)
            if status[:4].hex() != body.get("designToken"):
                raise ValueError("Het paneel is elders bijgewerkt. Open de nieuwe configuratie.")
            size = int.from_bytes(status[4:], "little")
            token = status[:4].hex()
            if usb_recovery and (not reset or token != "00000000" or size != 0
                                 or not self.studio.data["panels"][panel].get("usbRecoveryStarter")):
                raise ValueError("Het paneel is niet meer leeg. Lees de configuratie eerst terug.")
            replace_desktop = body.get("starter") is True and self.can_replace_desktop_design(panel, token)
            transfer = self.studio.controller_links.transfer_for_placement(panel)
            preserve_desktop = (body.get("preserveDesktop") is True
                                and transfer.get("mode") == "preserve" and not transfer.get("completed")
                                and self.studio.data["panels"][panel].get("desktopHandover") == token)
            if not self.can_deploy(panel, token, size) and not (replace_desktop or preserve_desktop):
                raise ValueError("Dit paneel heeft al een ontwerp van een andere installatie.")
            if body.get("starter") and (target.get("starterBase") != token or not self.can_place_starter(panel, token, size)):
                raise ValueError("Het paneelontwerp is veranderd sinds Button+ Studio de startindeling maakte.")
            archive=await self.studio.transport.archive(panel)
            if (replace_desktop or preserve_desktop) and not read_desktop_archive(archive, panel):
                raise ValueError("De actieve configuratie komt niet van Button+ Studio Desktop.")
            valid_archive = len(archive) >= 46 and archive[0] == 1
            if archive and not valid_archive and not target.get("initialDeployPending"):
                raise ValueError("Het bestaande herstelarchief is ongeldig.")
            archive_revision=struct.unpack_from("<I",archive,1)[0]+1 if valid_archive else 1
            sorted_presets = body.get("sortedCoverPresets") is True
            local_page_routes=body.get("localPageRoutes") is True
            context_buttons = body.get("contextButtons") or {}
            available_faces = contextual_screen_faces(snapshot)
            if (not isinstance(context_buttons, dict) or any(
                not re.fullmatch(r"[1-9]\d?|100", key) or face not in available_faces
                for key, face in context_buttons.items()
            )):
                raise ValueError("Ongeldige alternatieve knopacties.")
            archived_target={key:value for key,value in target.items()
                             if key not in {"initialDeployPending", "starterBase"}}
            wire+=encode_archive(snapshot,archived_target,self.studio.data["icons"],values,archive_revision,
                                 status[:4],local_page_routes,context_buttons,self.studio.entry.entry_id,switches,sorted_presets)

            wire_size = len(wire)

            async def remember(token):
                """Persist the pending design before the panel activates it."""
                nonlocal wire
                wire = None
                check_placement()
                self.studio.data["placements"][panel] = {
                    "favoriteArtwork": references,
                    "configurationRevision": archive_revision,
                    "revision": None if usb_recovery else revision, "token": token, "size": wire_size, "state": snapshot, "starter": body.get("starter") is True, "resetDefault": reset and not usb_recovery, "usbRecovery": usb_recovery, "values": values, "ntpClock": ntp_clock, "switches": switches, "sortedCoverPresets": sorted_presets, "localPageRoutes": local_page_routes, "contextButtons": context_buttons,
                }
                if confirmed is not None:
                    self.studio.data["placements"][panel]["audioLayout"] = AUDIO_LAYOUT_BUILD
                await self.studio.save()

            token=await self.studio.transport.deploy_locked(panel,wire,remember)
            await self.reconcile_placement(panel, bytes.fromhex(token) + struct.pack("<I", wire_size))
        self.studio.queue_values(panel, initial=True)
        return {"bytes":wire_size}

    async def placement_inventory(self, panel, *, reset=False, verify_firmware=False, target=None):
        """Read the hardware and current design required by either compiler path."""
        firmware = await self.reset_firmware(panel) if reset else None
        if panel not in self.studio.data["panels"]:
            return {"info": {"id": panel, "firmware": f"0.3.{MINIMUM_BUILD}", "connectors": [
                {"id":0,"type":2},{"id":1,"type":1},{"id":2,"type":1},
            ]}, "core": {}}
        if target is None:
            target = next(item for item in self.studio.data["state"]["panels"] if item["id"] == panel)
        diagnostics = {}
        if verify_firmware or any(self.studio.media_devices(target)):
            async with self.studio.transport.lock(panel):
                diagnostics = await self.studio.transport.probe_info_locked(panel)
                firmware = diagnostics.get("firmware")
                info = await self.studio.transport.inventory_locked(panel)
            if not isinstance(firmware, str) or not re.fullmatch(r"0\.3\.\d+", firmware):
                raise ValueError("Het paneel gaf geen geldige firmwareversie terug.")
        else:
            info = await self.studio.transport.inventory(panel)
        if "backupFirmware" in target:
            firmware = firmware or await self.studio.transport.firmware_version(panel)
            self.studio.backups.check_firmware(target, firmware)
        applied = self.studio.data["applied"].get(panel, {})
        token, size = info["designToken"], info["designSize"]
        same_design = applied.get("token") == token and not applied.get("foreign")
        return {
            "previousValues": applied.get("values", []) if same_design else [],
            "temperatureOffset": temperature_offset(self.studio.data["panels"][panel]),
            "info": {"id": panel, "firmware": firmware or self.studio.data["panels"][panel]["firmware"],
                     "connectors": info["connectors"], "diagnostics": {"favoriteCache": diagnostics.get("favoriteCache")}},
            "designToken": token, "designSize": size, "core": {},
            "canPlaceStarter": self.can_place_starter(panel, token, size),
            "canDeploy": self.can_deploy(panel, token, size),
        }

    def _begin_deployment(self, operation, panel, *, reset=False):
        """Reserve an operation and reject overlapping panel work."""
        if operation in self._jobs:
            return False
        if (getattr(self.studio.firmware, "installing", False) or self.resetting_panel()
                or any(job["status"] == "running" and (reset or job.get("panelId") == panel)
                       for job in self._jobs.values())):
            raise ValueError("Er loopt al een paneelbewerking.")
        if len(self._jobs) >= 64:
            completed = next((key for key, job in self._jobs.items() if job["status"] != "running"), None)
            if completed is None:
                raise ValueError("Er lopen te veel paneelbewerkingen.")
            self._jobs.pop(completed)
        self._jobs[operation] = {"status": "running", "panelId": panel, "resetDefault": reset}
        return True

    async def upgrade_audio_design(self, panel, firmware, *, verify_boot=False):
        """Recompile the confirmed audio layout without reading or publishing a saved draft."""
        if build(firmware) < AUDIO_LAYOUT_BUILD:
            return
        confirmed = self.studio.confirmed_design(panel)
        if (not confirmed or not confirmed.get("token") or confirmed.get("foreign")
                or confirmed.get("audioLayout", 0) >= AUDIO_LAYOUT_BUILD
                or panel in self.studio.data["placements"]):
            return
        state = confirmed.get("state", {})
        target = next((item for item in state.get("panels", ()) if item["id"] == panel), None)
        if not target or not any(self.studio.media_devices({"pages": [
                page for page in target["pages"] if page["enabled"]]})):
            return
        if not verify_boot:
            return await self._upgrade_confirmed_audio(panel, confirmed, target)
        firmware_owner = self.studio.firmware
        for attempt in range(5):
            if firmware_owner.installing or self.has_running():
                return
            if await firmware_owner.bundled_confirmed(panel):
                if firmware_owner.installing or self.has_running():
                    return
                firmware_owner.updates.reserve()
                try:
                    return await self._upgrade_confirmed_audio(panel, confirmed, target)
                finally:
                    firmware_owner.updates.release()
            if attempt < 4:
                await asyncio.sleep(0.8)

    async def _upgrade_confirmed_audio(self, panel, confirmed, target):
        """Compile the selected confirmed snapshot and place it against the same active token."""
        async with self.studio.compiler_slot:
            inventory = await self.placement_inventory(panel, verify_firmware=True, target=target)
            if (not inventory["canDeploy"] or inventory["designToken"] != confirmed["token"]
                    or build(inventory["info"]["firmware"]) < AUDIO_LAYOUT_BUILD
                    or self.studio.confirmed_design(panel) is not confirmed):
                return
            record = self.studio.data["panels"][panel]
            icons = deepcopy(self.studio.data["icons"])
            settings = deepcopy(self.studio.data["settings"])
            snapshot = {"state": deepcopy(confirmed["state"]), "syncRevision": str(confirmed["revision"]),
                        "customIcons": icons, "configuration": {"dateTime": self.studio.settings()["dateTime"]}}
            # Resolve the current group catalogue before entering the compiler's optional editor reads.
            groups = self.studio.media_groups.catalogue()

            async def read(method, route, body):
                """Resolve enrichment against the active panel and its controller."""
                if route == "/ha/media/groups":
                    return groups
                if route == "/ha/media/favorites":
                    return await self.studio.placement_favorites(target, body)
                return await self.studio.dispatch(method, route, body)

            scenes = {} if build(inventory["info"]["firmware"]) >= 354 else light_scenes.populate(self.studio, snapshot["state"], panel)
            placement = await compile_saved_design(panel, snapshot, inventory, read)
            if scenes:
                placement["sceneSnapshot"] = scenes
        await self.deploy(panel, placement, saved_inputs=(record, icons, settings, inventory["info"]), confirmed=confirmed)

    async def deploy_saved_design(self, panel):
        """Compile and place the saved draft and wait for the outcome."""
        operation = secrets.token_hex(16)
        self._begin_deployment(operation, panel)
        job = self.studio.spawn(self._deploy_job(operation, {"panelId": panel}, saved=True))
        failure = await asyncio.shield(job)
        if failure:
            raise ValueError(failure)

    async def _prepare_saved_design(self, panel):
        """Compile the saved draft against a snapshot of the panel and its inputs."""
        async with self.studio.compiler_slot:
            record = self.studio.data["panels"].get(panel)
            if (not record or self.studio.transport.record(panel) is not record
                    or not any(item["id"] == panel and not item.get("demo") for item in self.studio.data["state"]["panels"])):
                raise ValueError("Kies een rechtstreeks gekoppeld paneel met een opgeslagen ontwerp.")
            revision = self.studio.data["revision"]
            icons = deepcopy(self.studio.data["icons"])
            settings = deepcopy(self.studio.data["settings"])
            snapshot = {"state": deepcopy(self.studio.data["state"]), "syncRevision": str(revision),
                        "validated": self.studio.data.get("validatedDesignRevision") == revision,
                        "customIcons": icons, "configuration": {"dateTime": self.studio.settings()["dateTime"]}}
            inventory = await self.placement_inventory(panel, verify_firmware=True)
            if not inventory["canDeploy"]:
                raise ValueError("Dit paneel heeft al een ontwerp van een andere installatie.")
            scenes = {} if build(inventory["info"]["firmware"]) >= 354 else light_scenes.populate(self.studio, snapshot["state"], panel)
            placement = await compile_saved_design(panel, snapshot, inventory, self.studio.dispatch)
            if scenes:
                placement["sceneSnapshot"] = scenes
            self.studio.check(placement)
            return placement, (record, icons, settings, inventory["info"])

    async def _deploy_job(self, operation, body, *, saved=False):
        """Run a placement and publish its result or failure."""
        try:
            if saved:
                body, saved_inputs = await self._prepare_saved_design(body["panelId"])
                result = await self.deploy(body["panelId"], body, saved_inputs=saved_inputs)
            else:
                result = await self.deploy(body["panelId"], body)
            reply = {"state": self.studio.data["state"], "syncRevision": str(self.studio.data["revision"]),
                     "status": {"publication": self.studio.public_panels()}, "warnings": [], **result}
            stored_result = await self.studio.hass.async_add_executor_job(DeploymentResult, compact(reply))
            self._jobs[operation] = {"status": "succeeded", "storedResult": stored_result}
            self.studio.record_diagnostic("placement-completed", outcome="succeeded")
            return None
        except asyncio.CancelledError:
            self._jobs[operation] = {"status": "failed", "error": "De plaatsing is onderbroken."}
            raise
        except Exception as error:
            failure = str(error) or "Het paneel reageerde niet op tijd."
            self._jobs[operation] = {"status": "failed", "error": failure}
            self.studio.record_diagnostic("placement-completed", outcome="failed")
            return failure

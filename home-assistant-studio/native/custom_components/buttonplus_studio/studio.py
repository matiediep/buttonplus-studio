"""Shared Studio configuration and Home Assistant-backed panel actions."""
import asyncio
from functools import cached_property
from decimal import Decimal, ROUND_HALF_UP
import json
import logging
from pathlib import Path
import re
from time import monotonic

from . import sonos_group_mute
from homeassistant.core import callback

from .homey_status import HomeyPanelStatus
from .controller_links import ControllerLinks, homey_template_source
from .button_actions import ButtonActions
from .source_actions import SourceActions, config_value
from .diagnostics import OPERATIONS, StudioDiagnostics
from .configuration_backup import ConfigurationBackups
from .custom_icons import CustomIcons
from .designs import Designs
from .studio_storage import StudioStorage
from .incident_model import DISMISS_ROUTE
from .pin_prompts import RESULT as PIN_RESULT, publish_result as publish_pin_result
from .incidents import IncidentStore
from .mqtt_sources import BROKER as HA_MQTT_BROKER, MqttSources, source_config as mqtt_source
from .usb_setup import UsbSetup
from .panel_registration import PanelRegistration
from .panel_automation import PanelAutomation, switch_entity
from .shared_panel_control import SharedPanelControl
from .studio_peers import StudioPeers
from .catalogue import DeviceCatalogue, numeric, source_parts
from .waste_schedule import WasteSchedule
from .direct_live_values import DirectLiveValues
from .live_values import LiveValues
from .runtime import StudioRuntime
from .placement import STARTER_VERSION, Placement
from .firmware import FirmwareReleases
from .firmware_packages import BUNDLED_BUILD, STARTER_MIGRATION_BUILD, UPGRADE_BUILD, build, starter_pending
from . import favorite_artwork, media_favorites
from .media_groups import MediaGroups
from .transport import PORT, PanelTransport
from .values import (CLOCK_SOURCES, clock_reading, derived_sources, solar_reading, solar_source,
                     temperature_offset, valid_temperature_offset)
from .weather import InternetWeather, place
from .weather_history import WeatherHistory
from .energy_prices import EnergyPrices
from .energy_sources import EnergySources
from .editor_sources import EditorSources

LOGGER = logging.getLogger(__name__)
PANEL_TEMPERATURE_SOURCE = "studio-system|panel_temperature"
PANEL_LUX_SOURCE = "studio-system|panel_lux"
VERSION = json.loads(Path(__file__).with_name("manifest.json").read_text(encoding="utf-8"))["version"]


class Studio:
    def __init__(self, hass, entry, store):
        """Build the controller and its Home Assistant feature components."""
        self.hass, self.entry = hass, entry
        self.storage = StudioStorage(hass, store)
        self.data = {}
        self.edit=asyncio.Lock()
        self.compiler_slot = asyncio.Semaphore(1)
        self.placement = Placement(self)
        self.tasks=set()
        self.favorite_requests = {}
        self.runtime = StudioRuntime(self)
        self.transport=PanelTransport(hass,self.data,self.receive)
        self.transport.observe_address=self.panel_registration.observe_panel_address
        self.automation = PanelAutomation(self)
        self.devices=DeviceCatalogue(hass)
        self.waste = WasteSchedule(self)
        self.media_groups=MediaGroups(hass,self.devices.entities)
        self.energy_prices = EnergyPrices(hass)
        self.weather=InternetWeather(hass, lambda: self.data.get("weatherPlaces", []))
        self.weather_history = WeatherHistory(hass, self.devices)
        self.firmware=FirmwareReleases(self, VERSION)
        self.usb_setup=UsbSetup(self)
        self.peers = StudioPeers(self)
        self.shared_control = SharedPanelControl(self)
        self.transport.studio_peer_handler = self.peers.handle_http
        self.homey_status=HomeyPanelStatus(hass)
        self.mqtt = MqttSources(hass, self.live_values.mqtt_changed, self.incidents.mqtt_changed)
        self.diagnostics = StudioDiagnostics(hass, lambda: self.data.get("logEnabled", False), VERSION)

    async def start(self):
        """Load the persisted controller data and start its runtime."""
        await self.load()
        await self.runtime.start()

    async def load(self):
        """Load the Studio configuration and normalize existing template names."""
        self.data.update(await self.storage.load())
        normalized = self.designs.normalize_loaded()
        before = self.data.copy()
        try:
            if await self.designs.upgrade_pages():
                await self.save()
                return
        except (ValueError, KeyError, OSError, RuntimeError):
            self.data.clear()
            self.data.update(before)
            LOGGER.warning("Studio page conversion deferred until next startup")
        if normalized:
            await self.save()

    async def close(self):
        """Stop the entry's runtime and release its resources."""
        await self.runtime.close()

    def spawn(self, awaitable):
        task=self.hass.async_create_task(awaitable)
        return self.track_task(task)

    def spawn_background(self, awaitable):
        task=self.hass.async_create_background_task(awaitable, "Button+ Homey panel status")
        return self.track_task(task)

    def track_task(self, task):
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)
        return task

    async def save(self):
        """Persist a snapshot through the native Home Assistant storage component."""
        await self.storage.save(self.data)

    @cached_property
    def designs(self):
        """Provide revision and workspace management for the editor."""
        return Designs(self)

    @cached_property
    def backups(self):
        """Provide import, export and recovery for the controller configuration."""
        return ConfigurationBackups(self, VERSION)

    @cached_property
    def custom_icons(self):
        """Use the native custom icon library and panel recovery routes."""
        return CustomIcons(self)

    @cached_property
    def live_values(self):
        """Create the local live-value controller for this Studio instance."""
        return LiveValues(self)

    def queue_values(self, panel, *, initial=False, live=False):
        """Request a refresh through the local live-value component."""
        self.live_values.queue_values(panel, initial=initial, live=live)

    @cached_property
    def direct_values(self):
        """Create the sender for authorized values on Homey-managed panels."""
        return DirectLiveValues(self)

    def queue_direct_values(self, panel, *, initial=False, live=False):
        """Refresh values for a Homey-managed panel through its authorized connection."""
        self.direct_values.queue_direct_values(panel, initial=initial, live=live)

    @cached_property
    def source_actions(self):
        """Provide HA and MQTT source operations to editor and panel callers."""
        return SourceActions(self)

    @cached_property
    def button_actions(self):
        """Provide physical button input dispatch for this controller."""
        return ButtonActions(self)

    @cached_property
    def controller_links(self):
        """Provide ownership, transfer and shared source permissions."""
        return ControllerLinks(self)

    @cached_property
    def incidents(self):
        """Provide incident observation, persistence and delivery for this entry."""
        return IncidentStore(self)

    def confirmed_design(self, panel):
        """Return the confirmed panel layout used to guard controller actions."""
        return self.data["applied"].get(panel)

    @cached_property
    def panel_registration(self):
        """Manage local pairing, registration and address changes."""
        return PanelRegistration(self)

    def panel_record(self, panel):
        """Return the native registration of a directly paired panel."""
        return self.panel_registration.record(panel)

    def paired_panel_ids(self):
        """List the panels that this controller manages directly."""
        return self.panel_registration.paired_ids()

    def confirmed_panel_ids(self):
        """List panels with a saved confirmation of their active design."""
        return tuple(self.data.get("applied", {}))

    def register(self, record):
        """Publish the panel in the Home Assistant device registry."""
        self.panel_registration.register(record)

    def update_panel_rgb(self, panel, connectors):
        """Update the panel model used by Home Assistant's device registry."""
        self.panel_registration.update_panel_rgb(panel, connectors)

    def check(self, body):
        """Check the existing revision precondition for a Studio operation."""
        self.designs.check(body)

    def active_revision(self, panel):
        applied = self.data["applied"].get(panel, {})
        revision = applied.get("revision")
        if revision is None or applied.get("foreign") or not self.transport.available(panel):
            return None
        return str(revision)

    def _configuration_revision(self, panel):
        """Return the last confirmed archive number, independent of draft revisions."""
        applied = self.data["applied"].get(panel, {})
        if applied.get("foreign") or self.data["panels"].get(panel, {}).get("foreignDesign"):
            return None
        number = applied.get("configurationRevision")
        return number if type(number) is int and 0 < number <= 0xFFFFFFFF else None

    def temperature_placement_pending(self, panel):
        offset = temperature_offset(self.data["panels"].get(panel, {}))
        return any("panelTemperatureOffset" in row and row["panelTemperatureOffset"] != offset
                   for row in self.data["applied"].get(panel, {}).get("values", []))

    def public_panels(self):
        automation = getattr(self, "automation", None)
        return [{
            "id":panel["id"],"name":panel["name"],"demo":bool(panel.get("demo")),
            "available":bool(panel.get("demo") or self.transport.available(panel["id"])),
            "firmware":self.data["panels"].get(panel["id"],{}).get("firmware","Demo"),
            "ip":self.data["panels"].get(panel["id"],{}).get("address"),
            "diagnostics":{"temperatureC":automation.metrics.get(panel["id"], {}).get("temperature") if automation else None,
                           "lux":automation.metrics.get(panel["id"], {}).get("illuminance") if automation else None,
                           "temperatureOffset":temperature_offset(self.data["panels"].get(panel["id"], {}))},
            "transport":self.data["panels"].get(panel["id"],{}).get("transport"),
            "autoBrightness":automation.auto_brightness(panel["id"]) if automation else None,
            "rearLighting":automation.rear.get(panel["id"]) if automation else None,
            "hasApplied":panel["id"] in self.data["applied"],
            "configurationRevision": None if panel.get("demo") else self._configuration_revision(panel["id"]),
            "savedRevision": None if panel.get("demo") else str(self.data["revision"]),
            "activeRevision": self.active_revision(panel["id"]) if not panel.get("demo") else None,
            "appliedTemplateIds":sorted(self.designs.placed_template_ids(panel["id"])),
            "barSlots":self.data["panels"].get(panel["id"],{}).get("barSlots"),
            "connectors":self.data["panels"].get(panel["id"],{}).get("connectors"),
            "temperaturePlacementPending":self.temperature_placement_pending(panel["id"]),
            "needsDeploy":(self.data["applied"].get(panel["id"],{}).get("revision")!=self.data["revision"]
                           or self.temperature_placement_pending(panel["id"])),
            "foreignDesign":self.data["panels"].get(panel["id"],{}).get("foreignDesign",False),
        } for panel in self.data["state"]["panels"]]

    def settings(self):
        return {"panels":self.public_panels(),"linkedDesktopPanels":self.controller_links.display_inventory(),
                "brokers":[{"brokerid":HA_MQTT_BROKER,"enabled":True}],
                "mqttConnected":bool(getattr(self, "mqtt", None) and self.mqtt.connected()),"logEnabled":self.data.get("logEnabled", False),"dateTime":{
            "timeZone":self.hass.config.time_zone,"langCode":"nl","timeFormat":"T24","weekdayFormat":"long",
            "dateFormat":"2-digit","monthFormat":"short","yearFormat":"numeric",
            **self.data["settings"],
        }}

    @staticmethod
    def record_firmware(record, firmware):
        record["firmware"] = firmware

    async def refresh_panel_firmware(self, panel):
        record = self.data["panels"].get(panel)
        if not record:
            return
        try:
            firmware = await self.transport.firmware_version(panel)
            if self.data["panels"].get(panel) is not record:
                return
            inventory = await self.transport.inventory(panel)
            if self.data["panels"].get(panel) is not record:
                return
            self.automation.confirm_design(panel, inventory["designToken"])
            connectors = inventory["connectors"]
            slots = [item["id"] for item in connectors if item["type"] == 1]
            if firmware != record["firmware"] or slots != record.get("barSlots") or connectors != record.get("connectors"):
                if record.get("starterMigration195") and build(record["firmware"]) < BUNDLED_BUILD <= build(firmware):
                    if not await self.firmware.bundled_confirmed(panel):
                        return
                self.record_firmware(record, firmware)
                record["barSlots"] = slots
                record["connectors"] = connectors
                await self.save()
                self.register(record)
            await self.placement.upgrade_audio_design(panel, firmware, verify_boot=True)
        except (OSError, TimeoutError, ValueError) as error:
            LOGGER.debug("Could not refresh Button+ firmware for %s: %s", panel, error)

    async def confirmed_panel_summaries(self):
        async def confirmed(panel, placed):
            record = self.data["panels"].get(panel)
            if not record or record.get("foreignDesign") or not self.transport.available(panel):
                return None
            try:
                async with self.transport.lock(panel):
                    status = await self.transport.status(panel)
            except (OSError, TimeoutError, ValueError):
                return None
            if status[:4].hex() != placed.get("token"):
                return None
            draft = next(item for item in placed["state"]["panels"] if item["id"] == panel)
            return {"id": panel, "controller": "home-assistant", "name": draft["name"],
                    "token": placed["token"], "firmware": record["firmware"],
                    "savedRevision": str(self.data["revision"]), "activeRevision": self.active_revision(panel),
                    "pages": [{"name": page["name"], "devices": [item["name"] for item in page.get("devices", [])]}
                              for page in draft["pages"] if page["enabled"]]}

        rows = await asyncio.gather(*(confirmed(panel, placed) for panel, placed in self.data["applied"].items()))
        return [row for row in rows if row]

    def can_deploy(self, panel, token, size):
        """Check placement ownership for callers such as firmware management."""
        return self.placement.can_deploy(panel, token, size)

    def starter_panels(self):
        drafts = {panel["id"]: panel for panel in self.data["state"]["panels"]}
        panels = []
        for ident, record in self.data["panels"].items():
            if not self.transport.available(ident) or record.get("foreignDesign"):
                continue
            draft = drafts.get(ident, {})
            migration = record.get("starterMigration195") or {}
            generated = draft.get("starterVersion") == STARTER_VERSION and "starterBase" in draft
            pending = draft.get("initialDeployPending") is True
            new_panel = bool(record.get("starterNew")) and record.get("starterVersion") != STARTER_VERSION
            updating = getattr(getattr(self, "firmware", None), "last", None) or {}
            firmware_build = build(record["firmware"])
            if (firmware_build < STARTER_MIGRATION_BUILD or firmware_build < BUNDLED_BUILD and starter_pending(record)
                    or updating.get("panelId") == ident and updating.get("status") == "running"):
                panels.append({"id": ident, "waitingFirmware": True})
            elif pending or migration and not migration.get("completed") or new_panel or record.get("usbRecoveryStarter"):
                panels.append({"id": ident, "name": record["name"], "firmware": record["firmware"],
                               "newPanel": new_panel,
                               "usbRecovery": record.get("usbRecoveryStarter") is True,
                               "pending": generated and pending and migration.get("token", draft.get("starterBase")) == draft.get("starterBase")})
        return panels

    def design_support(self):
        """Advertise design features independently of the current draft revision."""
        return {"schema": 1, "platform": "home-assistant", "installed": VERSION,
                "features": ["pages64", "artwork", "mqttArtwork", "camera", "buttonLabelPosition", "textFit",
                             "mainSheets", "pageBrightness", "dynamicStyle", "statusLight", "statusValues", "statusComparisons", "sheetLight", "pinAttention", "verticalAlign", "incidentBannerOff"]}

    def bootstrap(self):
        """Return the editor snapshot and controller capabilities."""
        return {"designSupport": self.design_support(), "state":self.data["state"],"syncRevision":str(self.data["revision"]),"customIcons":self.data["icons"],
                "configuration":self.settings(),"starterPanels":self.starter_panels(),"catalog":self.editor_sources.metadata()}

    def receive(self,panel,route,payload):
        """Route authenticated panel messages to their owning feature."""
        if route == "core/media/favorite":
            if len(payload) == 13 and payload[12]:
                pending = self.favorite_requests.get(panel)
                if pending is None:
                    self.favorite_requests[panel] = [payload, None]
                    self.spawn(favorite_artwork.respond(self, panel))
                elif pending[0] != payload:
                    pending[1] = payload
            return
        if route == PIN_RESULT:
            publish_pin_result(self.hass, panel, payload)
            return
        if route == DISMISS_ROUTE:
            self.spawn(self.incidents.dismiss_from_panel(panel,payload))
            return
        if route=="probe/availability":
            self.live_values.invalidate(panel)
            self.queue_values(panel, initial=True)
            self.incidents.panel_reconnected(panel)
            self.spawn(self.refresh_panel_firmware(panel))
            self.spawn(self.automation.refresh(panel))
            return
        if route != "core/button/input":
            source = {"core/temperature/state": PANEL_TEMPERATURE_SOURCE,
                      "core/illuminance/state": PANEL_LUX_SOURCE}.get(route)
            metric = "temperature" if source == PANEL_TEMPERATURE_SOURCE else "illuminance"
            before = self.automation.metrics.get(panel, {}).get(metric) if source else None
            self.automation.receive(panel, route, payload)
            if source and before != self.automation.metrics.get(panel, {}).get(metric):
                self.live_values.queue_source_values(panel, {source})
            return
        self.button_actions.receive(panel, payload)

    @staticmethod
    def binding_sources(row):
        source = row.get("source")
        media = row.get("valueMedia") or {}
        reference = row.get("carGoal") or (media.get("meter") or {}).get("reference")
        return source, reference

    @callback
    def entity_changed(self, event):
        """Route Home Assistant events to the interested Studio features."""
        entity=event.data["entity_id"]
        if automation := getattr(self, "automation", None):
            automation.entity_changed(entity, event.data.get("old_state"), event.data.get("new_state"))
        self.incidents.entity_changed(entity, event.data.get("new_state"))
        area = self.devices.light_area(entity) if entity.startswith("light.") else None
        self.direct_values.entity_changed(entity, area)
        before = event.data.get("old_state")
        after = event.data.get("new_state")
        self.source_actions.entity_changed(entity, before, after)
        group_changed = False
        if entity.startswith("media_player."):
            def group_state(state):
                if not state or state.state in {"unknown", "unavailable"}:
                    return None
                return state.attributes.get("group_members"), state.attributes.get("supported_features")
            group_changed = group_state(before) != group_state(after)
        peers = sonos_group_mute.anchors(entity, before, after) - {entity}
        self.live_values.entity_changed(entity, area, group_changed, peers)

    @staticmethod
    def entity_for(source):
        if parts := source_parts(source):
            return parts[2]
        if config := config_value(source):
            return config["topic"]
        return None

    async def sync_mqtt_sources(self):
        targets = {}
        for collection in ("applied", "placements"):
            for panel, design in self.data[collection].items():
                for row in design.get("values", []):
                    if row.get("mediaArt"):
                        continue
                    for binding in self.binding_sources(row):
                        for source in derived_sources(binding):
                            if config := mqtt_source(source):
                                targets.setdefault(config["topic"], set()).add(panel)
        for topic in self.incidents.mqtt_topics():
            targets.setdefault(topic, set()).add(None)
        await self.mqtt.sync(targets)

    async def refresh_clock(self, _):
        """Refresh sources that require a time-based reconciliation."""
        await self.sync_mqtt_sources()
        await self.incidents.refresh_and_publish()
        for panel in self.controller_links.direct_panels():
            self.queue_direct_values(panel)
        self.live_values.refresh_periodic()
        await self.waste.reminders()

    def note_value_change(self, panel, windows, initial, live):
        """Coalesce updates briefly and wake a queued initial send for live input."""
        now = self.hass.loop.time()
        first, _, interrupt = windows.get(panel, (now, now, None))
        if panel not in windows and initial:
            interrupt = asyncio.Event()
        if live and interrupt is not None:
            interrupt.set()
            interrupt = None
        windows[panel] = first, now, interrupt

    async def wait_value_window(self, panel, windows):
        """Wait for the shared coalescing window to expire or be interrupted."""
        while panel in windows:
            first, last, interrupt = windows[panel]
            if interrupt is not None:
                try:
                    async with asyncio.timeout(max(0, first + 1 - self.hass.loop.time())):
                        await interrupt.wait()
                except TimeoutError:
                    windows.pop(panel, None)
                    return
                continue
            remaining = min(first + .1, last + .005) - self.hass.loop.time()
            if remaining <= 0:
                windows.pop(panel, None)
                return
            await asyncio.sleep(remaining)

    @cached_property
    def energy_sources(self):
        """Use the loaded Home Assistant energy configuration and source readers."""
        return EnergySources(self)

    def battery_inputs(self):
        """Return the configured Home Assistant battery source references."""
        return self.energy_sources.battery_inputs()

    def battery_readings(self):
        """Read the current Home Assistant battery values."""
        return self.energy_sources.battery_readings()

    @cached_property
    def editor_sources(self):
        """Provide the existing catalogues and live editor projections."""
        return EditorSources(self)

    def reading(self, source, panel, rooms=None):
        if spec := solar_source(source):
            return solar_reading(spec, lambda key: self.reading(key, panel, rooms))
        if config := config_value(source):
            current = self.hass.states.get(config["topic"])
            value = current.state if current and current.state not in {"unknown", "unavailable"} else None
            kind = config.get("type")
            return {"type": kind, "value": numeric(value) if kind == "number" else value}
        if config := mqtt_source(source):
            return {"type": config["type"], **self.mqtt.reading(config)}
        if source in CLOCK_SOURCES:
            return clock_reading(source, self.settings()["dateTime"])
        if source == "studio-system|panel_ip":
            return {"value": self.data["panels"][panel]["address"]}
        if source == PANEL_TEMPERATURE_SOURCE:
            temperature = self.automation.metrics.get(panel, {}).get("temperature")
            if temperature is None:
                return {}
            offset = temperature_offset(self.data["panels"].get(panel, {}))
            corrected = Decimal(str(temperature)) + Decimal(str(offset))
            text = str(corrected.quantize(Decimal(".1"), rounding=ROUND_HALF_UP))
            if self.settings()["dateTime"]["langCode"] in {"nl", "fr"}:
                text = text.replace(".", ",")
            return {"type": "string", "value": text + " °C"}
        if source == PANEL_LUX_SOURCE:
            lux = self.automation.metrics.get(panel, {}).get("illuminance")
            return {"type": "string", "value": f"{lux:g} lx"} if lux is not None else {}
        return self.devices.reading(source, rooms)[1] or {}

    def placement_confirmed(self, panel):
        """Notify panel automation and discard state tied to the previous design."""
        self.live_values.invalidate(panel, clear_history=True)
        if automation := getattr(self, "automation", None):
            automation.design_changed(panel)

    @staticmethod
    def is_homey_binding(source):
        """Identify a source owned by a linked Homey controller."""
        return homey_template_source(source)

    def homey_binding_sources(self, rows):
        return {item for row in rows for source in self.binding_sources(row)
                for item in derived_sources(source) if homey_template_source(item)}

    def media_devices(self, target):
        for page in target.get("pages", []):
            for device in page.get("devices", []):
                status = device.get("status", "")
                parts = source_parts(status)
                if parts and parts[1].startswith("state.media_player.") and len(device.get("actions", [])) == 7:
                    yield parts[2], device

    async def placement_favorites(self, target, request):
        """Return favorite metadata for the chosen panel layout and artwork size."""
        favorites = await media_favorites.catalogue(self.hass, self.devices.entities,
            (entity for entity, _device in self.media_devices(target)))
        if request.get("includeArtwork") is True:
            edge = favorite_artwork.LARGE_EDGE if request.get("largeArtwork") is True else favorite_artwork.EDGE
            return {"favorites": favorites, "artwork": await favorite_artwork.prepare(self.hass, favorites, edge)}
        return favorites

    async def panel_hardware(self, panel_id):
        if not isinstance(panel_id, str) or panel_id not in self.data["panels"]:
            raise ValueError("Dit paneel is niet gekoppeld aan Button+ Studio.")
        return await self.transport.hardware_report(panel_id)

    def record_diagnostic(self, event, **fields):
        if diagnostics := getattr(self, "diagnostics", None):
            diagnostics.record(event, **fields)

    async def dispatch(self, method, route, body):
        event = OPERATIONS.get(route) if method == "POST" else None
        if route == "/studio/firmware/releases" and body.get("action") in ("state", "upgrade-status"):
            event = None
        if event is None:
            return await self._dispatch(method, route, body)
        started = monotonic()
        outcome = "failed"
        try:
            result = await self._dispatch(method, route, body)
            outcome = "accepted"
            return result
        finally:
            self.record_diagnostic(event, outcome=outcome, durationMs=round((monotonic() - started) * 1000))

    async def _dispatch(self, method, route, body):
        """Route an authenticated Studio request to its feature."""
        if route == "/ha/handover":
            if method == "POST":
                return await self.controller_links.desktop_handover(body)
            if method == "GET":
                return self.controller_links.desktop_handover_status(body.get("panelId"))
        if route=="/studio/controller/allow-template-devices" and method=="POST":
            return await self.controller_links.allow_template_devices(body)
        if route == "/studio/controller/allow-live-inputs" and method == "POST":
            return await self.controller_links.allow_live_inputs(body)
        if route=="/studio/incidents/dismiss" and method=="POST":
            return {"dismissed": await self.incidents.dismiss(body.get("key"), body.get("generation"))}
        if route=="/studio/controller/identity" and method=="GET":
            return {"kind": "home-assistant", "id": self.entry.entry_id,
                    "address": self.entry.data["address"], "studioPort": PORT}
        if route=="/studio/controller/peer" and method=="POST":
            return await self.peers.install(body)
        if route=="/studio/controller/peer/revoke" and method=="POST":
            if body.get("expectedController", self.entry.entry_id) != self.entry.entry_id:
                raise ValueError("Open dezelfde Home Assistant-installatie om de koppeling in te trekken.")
            return await self.peers.revoke(body["id"], body.get("expectedGrant"))
        if route=="/studio/controller/peer-workspaces" and method=="GET":
            return await self.peers.index()
        if route=="/studio/controller/peer-workspace":
            return await self.peers.request_homey(method, body)
        if route=="/studio/controller/peer-preview" and method=="POST":
            return await self.peers.preview_homey(body)
        if route=="/studio/controller/peer-placement":
            return await self.controller_links.place_peer_workspace(method, body)
        if route=="/studio/controller/workspaces" and method=="GET":
            panels = [{"id": panel["id"], "name": panel["name"], "controller": "home-assistant"}
                      for panel in self.data["state"]["panels"] if not panel.get("demo")]
            return {"panels": panels, "ownedPanelIds": sorted(self.data["panels"])}
        if route=="/ha/shared-homey/design":
            return await self.homey_status.design(method, body)
        if route=="/ha/shared-homey/workspace":
            return await self.homey_status.workspace(method, body)
        if route=="/ha/shared-homey/placement":
            return await self.homey_status.placement(method, body)
        if method=="GET":
            if route.startswith("/studio/firmware/status/"):
                return self.firmware.manual_status(route.rsplit("/", 1)[-1])
            if route=="/desktop/version": return VERSION
            if route=="/desktop/firmware/bundled": return {"version":f"0.3.{UPGRADE_BUILD}"}
            if route in {"/studio","/studio/editor"}: return self.bootstrap()
            if route=="/studio/controller/panel-workspace":
                if body.get("hardwareOnly") is True:
                    panel_id = body["panelId"]
                    return {"panelId": panel_id, "owner": {"kind": "home-assistant", "id": self.entry.entry_id},
                            "hardware": await self.panel_hardware(panel_id)}
                return self.designs.read_workspace(body["panelId"], body.get("knownRevision"))
            if route=="/studio/status": return {"syncRevision":str(self.data["revision"]),"panels":self.public_panels(),"busy":False}
            if route=="/ha/starter/catalogue": return self.editor_sources.starter_catalogue()
            if route=="/studio/editor/catalogue": return await self.editor_sources.catalogue()
            if route=="/studio/weather/home": return await self.weather.home_location()
            if route=="/studio/live": return await self.editor_sources.live_catalogue()
            if route=="/studio/configuration": return self.settings()
            if route=="/ha/status":
                return {"managed": True, "connected": True, "configured": True,
                        "homeyConnected": self.homey_status.connected or self.peers.reachable,
                        "homeyConfigured": bool(self.peers.configured() or self.homey_status.panel)}
            if route=="/ha/entities": return self.editor_sources.entities()
            if route.startswith("/studio/deploy/status/"):
                return await self.placement.status(route.rsplit("/", 1)[1])
            if route=="/desktop/networks": return {"networks":[{"name":"Home Assistant","address":self.entry.data["address"]}]}
            if route=="/ha/discover-panels": return await self.panel_registration.discover_pairing_panels()
            if route.startswith("/studio/panel/") and route.endswith("/brightness"):
                panel = route.split("/")[3]
                if not self.automation.paired(panel) or not self.transport.available(panel):
                    return {"autoBrightness": None, "rearBrightness": None}
                return {"autoBrightness": self.automation.auto_brightness(panel),
                        "rearBrightness": self.automation.rear.get(panel, {}).get("actual")}
        if method=="POST":
            if route=="/studio/weather/search": return await self.weather.search(body.get("query"), body.get("provider"))
            if route in {"/studio/weather/select", "/ha/starter/weather"}:
                raw = body.get("location")
                location = place(raw, raw.get("provider", "open-meteo") if isinstance(raw, dict) else None)
                ident = location["id"]
                if len(self.weather.places()) >= 8 and not any(item["id"] == ident for item in self.weather.places()):
                    raise ValueError("Maximum eight saved weather places.")
                if route=="/studio/weather/select":
                    await self.weather.refresh(location, strict=True)
                async with self.edit:
                    previous = self.weather.places()
                    places = [item for item in previous if item["id"] != ident]
                    if len(places) >= 8:
                        raise ValueError("Maximum eight saved weather places.")
                    self.data["weatherPlaces"] = [*places, location]
                    try:
                        await self.save()
                    except BaseException:
                        self.data["weatherPlaces"] = previous
                        raise
                return {"sourceId": ident, "device": self.weather.device(location)}
            if route=="/studio/firmware/releases": return await self.firmware.request(body)
            if route=="/studio/firmware/upload": return self.firmware.receive_upload(body)
            if route=="/studio/firmware/start": return await self.firmware.start_upload(body.get("operationId"))
            if route=="/ha/controller/link": return await self.controller_links.link_desktop(body.get("panels"))
            if route=="/ha/usb-setup": return self.usb_setup.issue()
            if route=="/desktop/pair":
                await self.panel_registration.pair(body)
                return self.bootstrap()
            if route == "/studio/panel-transport" and body.get("action") in {
                    "ethernet-status", "ethernet-set", "ethernet-confirm"}:
                panel = body.get("id")
                if not isinstance(panel, str) or not self.panel_registration.record(panel):
                    raise ValueError("Het paneel moet rechtstreeks gekoppeld zijn.")
                return await self.transport.ethernet(panel, body["action"], body.get("mode"), body.get("token"))
            if route=="/studio/panel-transport" and body.get("action") in {"wifi-status", "wifi-diagnostics", "wifi-scan", "wifi-change"}:
                return self.panel_registration.panel_wifi(body)
            if route=="/studio/panel-transport" and body.get("action")=="pair":
                return await self.panel_registration.reconnect(body)
            if route=="/studio/panel/remove":
                await self.panel_registration.remove(body)
                return self.bootstrap()
            if route == "/studio/backup/export":
                return self.backups.export(previous=body.get("previous"))
            if route == "/studio/backup/preview":
                return await self.backups.preview(body.get("backup"))
            if route == "/studio/backup/import":
                return await self.backups.restore(body)
            if route in ("/studio/state", "/studio/controller/panel-workspace"):
                return await self.designs.save(body, workspace=route.endswith("/panel-workspace"))
            if route == "/studio/configuration" and body.get("section") == "rearLighting":
                panel = body["panelId"]
                if not self.automation.paired(panel):
                    raise ValueError("Kies een rechtstreeks gekoppeld paneel.")
                lighting = body.get("lighting") or {}
                async with self.transport.lock(panel):
                    await self.automation.set_rear_lighting(panel, lighting.get("mode"),
                                                           lighting.get("color"), lighting.get("percent"))
                    return {"rearLighting": self.automation.rear[panel]}
            if route=="/studio/configuration" and body.get("section")=="panelTemperature":
                panel = body.get("panelId")
                offset = body.get("temperatureOffset")
                if not valid_temperature_offset(offset):
                    raise ValueError("Vul een waarde van −30,0 tot +30,0 °C in met maximaal één decimaal.")
                async with self.edit:
                    if not isinstance(panel, str) or panel not in self.data["panels"]:
                        raise ValueError("Kies een bestaand Button+-paneel.")
                    record = self.data["panels"][panel]
                    previous = record.get("temperatureOffset")
                    record["temperatureOffset"] = offset
                    try:
                        await self.save()
                    except BaseException:
                        if previous is None:
                            record.pop("temperatureOffset", None)
                        else:
                            record["temperatureOffset"] = previous
                        raise
                self.live_values.queue_source_values(panel, {PANEL_TEMPERATURE_SOURCE})
                applied = self.data["applied"].get(panel, {})
                if not any("panelTemperatureOffset" in row for row in applied.get("values", [])):
                    return {"temperatureOffset": offset}
                pending = self.temperature_placement_pending(panel)
                return {"temperatureOffset": offset, "temperaturePlacementPending": pending,
                        "needsDeploy": pending or applied.get("revision") != self.data["revision"]}
            if route=="/studio/configuration" and body.get("section")=="manage":
                enabled = body.get("logEnabled")
                if type(enabled) is not bool:
                    raise ValueError("Ongeldige instelling voor Studio-logboek.")
                async with self.edit:
                    previous = self.data.get("logEnabled", False)
                    self.data["logEnabled"] = enabled
                    try:
                        await self.save()
                    except BaseException:
                        self.data["logEnabled"] = previous
                        raise
                self.record_diagnostic("diagnostics-enabled")
                return self.settings()
            if route=="/studio/configuration" and body.get("section")=="dateTime":
                await self._settings(body.get("dateTime",{}))
                await self.live_values.refresh_price_clock(None)
                return self.settings()
            if route=="/studio/mqtt/preview":
                if config := config_value(body.get("source")):
                    entity = self.hass.states.get(config["topic"])
                    return {"connected": True, "value": entity.state if entity else None,
                            "at": entity.last_updated.isoformat() if entity else None}
                if config := mqtt_source(body.get("source")):
                    return await self.mqtt.preview(config)
                raise ValueError("Kies een geldige MQTT-bron.")
            if route=="/ha/media/favorites":
                target = body.get("resetPanel")
                if target is None:
                    target = next(item for item in self.data["state"]["panels"] if item["id"] == body.get("panelId"))
                elif not isinstance(target, dict) or target.get("id") != body.get("panelId"):
                    raise ValueError("Ongeldig Button+ Studio-ontwerp.")
                return await self.placement_favorites(target, body)
            if route=="/ha/media/groups":
                return self.media_groups.catalogue()
            if route=="/studio/preview/action" and str(body.get("action","")).startswith("media-group-control|"):
                return await self.source_actions.control_media_group(body["action"])
            if route=="/studio/preview/action" and str(body.get("action","")).startswith("media-group-"):
                return await self.source_actions.media_group_command(body["action"])
            if route=="/studio/preview/action" and str(body.get("action","")).startswith("media-favorite|"):
                return await self.source_actions.play_media_favorite(body["action"])
            if route=="/studio/preview/action" and str(body.get("action","")).startswith(("media-toggle|","media-press|", "media-play|", "media-pause|")):
                return await self.source_actions.media_action(body["action"])
            if route=="/studio/preview/action" and self.source_actions.is_room_action(body.get("action")):
                return await self.source_actions.room_action(body["action"])
            if route=="/studio/preview/action" and str(body.get("action","")).startswith("cover|"):
                return await self.source_actions.cover_action(body["action"])
            if route=="/studio/preview/action" and str(body.get("action","")).startswith("heat-mode|"):
                return await self.source_actions.heat_mode_action(body["action"])
            if route=="/studio/preview/action" and str(body.get("action","")).startswith(("adjust|","set|")):
                return await self.source_actions.numeric_action(body["action"])
            if route == "/studio/preview/action":
                power, _, source = str(body.get("action", "")).partition("|")
                if power in ("toggle", "on", "off") and switch_entity(source):
                    await self.automation.control_entity(source, power)
                    return {"ok": True}
            if route=="/studio/preview/action" and (config := config_value(body.get("action")) or
                                                     mqtt_source(body.get("action"), action=True)):
                await self.source_actions.action(config)
                return {"ok":True}
            if route=="/studio/live/artwork":
                from .media_artwork import preview
                return await preview(self, body)
            if route=="/studio/editor/devices": return await self.editor_sources.device_choices(body.get("kind"))
            if route == "/studio/live/recent":
                return await self.live_values.recent(body)
            if route=="/studio/live/values": return await self.editor_sources.live_values(body.get("sources", []))
            if route=="/ha/hardware":
                return await self.placement.placement_inventory(body["id"], reset=body.get("resetDefault") is True)
            if route=="/studio/deploy/start":
                return self.placement.start(body)
            if route=="/studio/icons/upload": return await self.custom_icons.upload(body)
            if route=="/studio/icons/sync": return await self.custom_icons.recover(body)
            if route=="/studio/icons/remove": return await self.custom_icons.remove(body["id"])
            if route=="/studio/diagnostics" and body.get("action")=="panel-permanent-selection":
                return await self.incidents.permanent_for_panel(body.get("panelId"), selection=body)
            if route=="/studio/diagnostics" and body.get("action")=="panel-permanent-incidents":
                return await self.incidents.permanent_for_panel(body.get("panelId"), body.get("key"))
            if route == "/studio/diagnostics" and body.get("action") == "panel-restart":
                panel = body.get("panelId")
                if body.get("ownerId", self.entry.entry_id) != self.entry.entry_id:
                    raise ValueError("Controleer het gekozen paneel.")
                if not isinstance(panel, str) or not self.automation.controllable(panel):
                    raise ValueError("Kies een gekoppeld of gedeeld paneel met bedieningsrechten.")
                async with self.transport.lock(panel):
                    await self.automation.restart_panel(panel)
                return True
            if route=="/studio/diagnostics" and body.get("action")=="panel-hardware":
                return await self.panel_hardware(body.get("panelId"))
            if route == "/studio/diagnostics" and body.get("action") == "migrate-layout":
                from .firmware_update import migrate_firmware_layout
                if not re.fullmatch(r"[a-f0-9]{64}", body.get("backupSha256") or "") or self.placement.has_running():
                    raise ValueError("Controleer de geverifieerde USB-back-up en wacht tot Studio klaar is.")
                panel = body.get("panelId")
                hardware = await self.panel_hardware(panel)
                if hardware.get("firmware") != "0.3.237" or hardware.get("diagnostics", {}).get("appBytes") != 0x200000:
                    raise ValueError("Dit paneel draait de overgangsfirmware niet op de oude indeling.")
                return await migrate_firmware_layout(self.transport, panel)
            if route=="/studio/diagnostics":
                return await self.diagnostics.request(body)
        raise ValueError("Deze functie is nog niet beschikbaar in de native Home Assistant-editie.")

    async def deploy_saved_design(self, panel):
        """Place the saved design via the existing Home Assistant automation entry."""
        return await self.placement.deploy_saved_design(panel)

    async def _settings(self,settings):
        self.data["settings"]={str(key):value for key,value in settings.items() if key in self.settings()["dateTime"] and isinstance(value,str)}
        await self.save()

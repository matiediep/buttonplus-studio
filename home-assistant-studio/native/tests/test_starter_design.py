import asyncio
from contextlib import asynccontextmanager
from copy import deepcopy
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch
import hashlib
import json
import struct
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
import zlib

from custom_components.buttonplus_studio.firmware_packages import BUNDLED_BUILD
from custom_components.buttonplus_studio.design_versions import DesignVersions
from custom_components.buttonplus_studio.design_snapshot import contextual_screen_faces, linked_screens, panel_archive_state
from custom_components.buttonplus_studio.placement import Placement
from custom_components.buttonplus_studio.studio import (
    PANEL_LUX_SOURCE, PANEL_TEMPERATURE_SOURCE, Studio,
)
from custom_components.buttonplus_studio.template_names import normalize_template_names, require_unique_template_names


class TemplateNamesTest(unittest.TestCase):
    def test_normalizes_legacy_duplicates_and_preserves_links(self):
        state = {
            "pageTemplates": [
                {"id": "older", "name": "LA\u0301MP  EN KEUKEN"},
                {"id": "detail", "name": "Lámp en Keuken"},
                {"id": "copy", "name": "Lámp en Keuken (2)"},
                {"id": "list", "name": "Lampen", "kind": "list", "detail": "detail"},
            ],
            "panels": [{"id": "panel", "pages": [{"templateId": "list"}]}],
        }
        before = deepcopy(state)
        with self.assertRaisesRegex(ValueError, "deze naam"):
            require_unique_template_names(state)
        self.assertTrue(normalize_template_names(state))
        before["pageTemplates"][0]["name"] = "LA\u0301MP  EN KEUKEN (3)"
        self.assertEqual(state, before)
        self.assertFalse(normalize_template_names(state))
        require_unique_template_names(state)


class StarterDesignTest(unittest.IsolatedAsyncioTestCase):
    def test_design_storage_reuses_content_for_draft_and_placement(self):
        state = {"version": 1, "panels": [{"id": "p", "dirty": True}], "screens": [], "modules": []}
        placed = deepcopy(state)
        placed["panels"][0]["dirty"] = False
        data = {"state": state, "placements": {"p": {"token": "11223344", "state": placed}}}
        with TemporaryDirectory() as directory:
            versions = DesignVersions(Path(directory) / "controller")
            encoded = versions.prepare(data)
            self.assertEqual(encoded["state"]["designVersion"],
                             encoded["placements"]["p"]["state"]["designVersion"])
            self.assertEqual(len(list(versions.directory.glob("*.json"))), 1)
            self.assertEqual(versions.load(encoded), data)

    def test_panel_archive_keeps_library_assets_for_local_and_shared_images(self):
        panel = {"id": "p", "pages": [{"screen": "main", "modules": ["buttons"]}]}
        state = {"panels": [panel], "screens": [{"id": "main", "backgroundId": "main-bg",
                 "elements": [{"type": "image", "imageAssetId": "local-svg"}]}],
                 "modules": [{"id": "buttons", "backgroundIds": ["button-bg", None]}],
                 "globalElements": [{"type": "image", "imageAssetId": "shared-svg"}],
                 "backgroundAssets": [{"id": ident} for ident in
                     ("main-bg", "button-bg", "local-svg", "shared-svg", "unused-svg")]}
        archive = panel_archive_state(state, panel)
        self.assertEqual([asset["id"] for asset in archive["backgroundAssets"]],
                         ["main-bg", "button-bg", "local-svg", "shared-svg"])

    def test_alternate_screen_faces_follow_each_action_and_preserve_legacy_routes(self):
        controls = {"actions": ["toggle|lamp|onoff", "none"]}
        legacy = {"actions": ["none", "off|lamp|onoff"], "useOnAlternate": True}
        state = {"screens": [{"id": "lights", "mainButtons": controls},
                             {"id": "legacy", "mainButtons": legacy}],
                 "modules": [{"actions": ["screen|lights|current", "screen|legacy"],
                              "doubleActions": ["screen|lights|screen", "none"]}]}
        face = state["modules"][0]
        self.assertEqual(linked_screens(face), {"lights", "legacy"})
        self.assertCountEqual(contextual_screen_faces(state), [legacy, controls])
        face["doubleActions"][0] = "screen|lights|current"
        face["actions"][1] = "screen|legacy|current"
        self.assertEqual(contextual_screen_faces(state), [])

    def fixture(self, firmware):
        studio = object.__new__(Studio)
        studio.entry = SimpleNamespace(entry_id="ha-test")
        studio.edit = asyncio.Lock()
        studio.placement = Placement(studio)
        studio.panel_temperatures = {}
        studio.transport = SimpleNamespace(available=lambda _: True)
        record = {"id": "abcdef", "name": "Panel", "firmware": firmware}
        draft = {"id": "abcdef", "pages": [], "dirty": True}
        studio.data = {"panels": {"abcdef": record}, "state": {"panels": [draft]},
                       "applied": {}, "placements": {}, "revision": 2}
        return studio, record, draft

    async def test_usb_repair_keeps_the_saved_draft_and_marks_blank_hardware(self):
        studio, record, draft = self.fixture(f"0.3.{BUNDLED_BUILD}")
        ident = record["id"]
        mac = "00:11:22:ab:cd:ef"
        record.update(mac=mac, starterVersion=1)
        studio.data["applied"][ident] = {"token": "11223344"}

        async def save():
            return None

        studio.save = save
        studio.panel_registration.register = lambda _: None
        paired = dict(record, address="192.0.2.21")
        await studio.panel_registration.register_pairing(
            paired, {"connectors": [], "designToken": "00000000", "designSize": 0}, usb=True,
        )
        self.assertIs(studio.data["state"]["panels"][0], draft)
        self.assertNotIn(ident, studio.data["applied"])
        self.assertTrue(studio.starter_panels()[0]["usbRecovery"])

    async def test_failed_registration_keeps_the_existing_pairing_and_confirmed_design(self):
        studio, record, draft = self.fixture(f"0.3.{BUNDLED_BUILD}")
        ident = record["id"]
        confirmed = {"token": "11223344"}
        studio.data["applied"][ident] = confirmed
        revision = studio.data["revision"]

        async def fail_save():
            raise OSError("Storage unavailable")

        studio.save = fail_save
        registration = studio.panel_registration
        with self.assertRaisesRegex(OSError, "Storage unavailable"):
            await registration.register_pairing(
                dict(record, address="192.0.2.21"),
                {"connectors": [], "designToken": "00000000", "designSize": 0},
            )
        self.assertIs(registration.record(ident), record)
        self.assertIs(studio.data["applied"][ident], confirmed)
        self.assertIs(studio.data["state"]["panels"][0], draft)
        self.assertEqual(studio.data["revision"], revision)

    async def test_home_screen_sends_all_clock_values_in_local_time(self):
        studio, record, _draft = self.fixture("0.3.223")
        panel = record["id"]
        token = bytes.fromhex("12345678")
        studio.data["applied"][panel] = {
            "token": token.hex(), "state": {"panels": []},
            "values": [{"id": number, "source": "studio-system|" + key} for number, key in
                       enumerate(("date-day", "date-month", "time", "date-weekday"), 1)],
        }
        studio.weather = SimpleNamespace(is_source=lambda source: False, readings=lambda sources: {})
        studio.settings = lambda: {"dateTime": {"langCode": "nl", "timeZone": "Europe/Amsterdam"}}

        @asynccontextmanager
        async def lock(_panel):
            yield

        async def status(_panel):
            return token + b"\0" * 4

        batches = []

        async def send_batch(_panel, _record, payload):
            batches.append(payload)

        studio.transport = SimpleNamespace(lock=lock, status=status, record=lambda _: record,
                                           value_batch_locked=send_batch)
        instant = datetime(2026, 12, 1, 23, 7, tzinfo=timezone.utc)
        with patch("custom_components.buttonplus_studio.values.datetime") as clock:
            clock.now.side_effect = instant.astimezone
            await studio.live_values.send_values(panel)
            await studio.live_values.send_values(panel)

        self.assertEqual(len(batches), 1)
        self.assertEqual(batches[0][:4], token)
        self.assertEqual([studio.live_values.pose[(panel, index)].decode() for index in range(1, 5)],
                         ["2", "december", "00:07", "woensdag"])

    async def test_panel_temperature_uses_telemetry_and_skips_locally_rendered_values(self):
        studio, record, _draft = self.fixture("0.3.204")
        panel = record["id"]
        token = bytes.fromhex("12345678")
        studio.data["applied"][panel] = {
            "token": token.hex(), "values": [{"id": 7, "source": PANEL_TEMPERATURE_SOURCE}],
            "state": {"panels": []},
        }
        studio.weather = SimpleNamespace(is_source=lambda source: False, readings=lambda sources: {})
        studio.settings = lambda: {"dateTime": {"langCode": "nl"}}
        writes = []
        studio.automation = SimpleNamespace(metrics={panel: {"temperature": 24.15}})

        @asynccontextmanager
        async def lock(_panel):
            yield

        async def status(_panel):
            return token + b"\0" * 4

        async def command(_panel, route, payload, _reply, matches):
            self.assertEqual(route, "core/values/set")
            ack = b"\x07\0"
            self.assertTrue(matches(ack))
            self.assertEqual(payload[1], len(payload[2:]))
            writes.append(payload[2:].decode())
            return ack

        studio.transport = SimpleNamespace(lock=lock, status=status, command=command)
        await studio.live_values.send_values(panel)
        async def save():
            return None

        studio.save = save
        queued = []
        studio.live_values.queue_source_values = lambda panel, sources: queued.append((panel, sources))
        route = "/studio/configuration"
        correction = {"section": "panelTemperature", "panelId": panel, "temperatureOffset": -2.1}
        self.assertEqual(await studio.dispatch("POST", route, correction), {"temperatureOffset": -2.1})
        self.assertEqual(record["temperatureOffset"], -2.1)
        self.assertEqual(queued, [(panel, {PANEL_TEMPERATURE_SOURCE})])
        with self.assertRaises(ValueError):
            await studio.dispatch("POST", route, {**correction, "temperatureOffset": -2.15})
        await studio.live_values.send_values(panel)
        studio.automation.metrics[panel]["temperature"] = None
        await studio.live_values.send_values(panel)
        self.assertEqual(writes, ["24,2 °C", "22,1 °C", "—"])
        applied = studio.data["applied"][panel]
        local_binding = {**applied["values"][0], "panelLocal": "sensor"}
        studio.data["applied"][panel] = {**applied, "values": [local_binding]}
        studio.transport = None
        await studio.live_values.send_values(panel)
        self.assertEqual(writes, ["24,2 °C", "22,1 °C", "—"])

    async def test_one_sensor_update_reads_only_its_controller_bindings(self):
        studio, record, _draft = self.fixture("0.3.223")
        panel = record["id"]
        token = bytes.fromhex("12345678")
        studio.data["applied"][panel] = {
            "token": token.hex(), "state": {"panels": []},
            "values": [{"id": 1, "source": PANEL_TEMPERATURE_SOURCE},
                       {"id": 2, "source": PANEL_LUX_SOURCE},
                       {"id": 3, "source": PANEL_LUX_SOURCE, "panelLocal": "sensor"}],
        }
        studio.weather = SimpleNamespace(is_source=lambda source: False, readings=lambda sources: {})
        studio.settings = lambda: {"dateTime": {"langCode": "nl"}}
        studio.automation = SimpleNamespace(metrics={panel: {"illuminance": 12}})

        @asynccontextmanager
        async def lock(_panel):
            yield

        async def status(_panel):
            return token + b"\0" * 4

        async def send_batch(_panel, _record, payload):
            self.assertEqual(payload[12:], b"\x01\x02\x05" + b"12 lx")

        studio.transport = SimpleNamespace(lock=lock, status=status, record=lambda _: record,
                                           value_batch_locked=send_batch)
        await studio.live_values._send_values(panel, {PANEL_LUX_SOURCE})
        self.assertEqual(studio.live_values.pose, {(panel, 2): b"12 lx"})

    async def test_value_queue_combines_updates_and_keeps_changes_during_a_send(self):
        studio, record, _draft = self.fixture("0.3.223")
        panel = record["id"]
        studio.transport = SimpleNamespace(available=lambda _: True)
        studio.hass = SimpleNamespace(loop=asyncio.get_running_loop())
        studio.live_values.pending_values = {}
        studio.live_values.value_windows = {}
        tasks = []
        studio.spawn = lambda coroutine: tasks.append(asyncio.create_task(coroutine))
        sent = []

        async def send(_panel, sources):
            sent.append(sources)
            if len(sent) == 1:
                studio.queue_values(panel)

        studio.live_values._send_values = send
        studio.live_values.queue_source_values(panel, {PANEL_LUX_SOURCE})
        studio.live_values.queue_source_values(panel, {PANEL_TEMPERATURE_SOURCE})
        await asyncio.gather(*tasks)
        self.assertEqual(sent, [{PANEL_LUX_SOURCE, PANEL_TEMPERATURE_SOURCE}, None])
        self.assertEqual(studio.live_values.pending_values, {})

    def test_uses_live_solar_power_from_the_energy_dashboard(self):
        studio, _record, _draft = self.fixture("0.3.195")
        studio.energy_manager = SimpleNamespace(data={"energy_sources": [
            {"type": "grid", "stat_rate": "sensor.grid"},
            {"type": "solar", "name": "Roof", "stat_rate": "sensor.solar"},
            {"type": "solar", "stat_rate": "sensor.lifetime"},
            {"type": "solar", "stat_energy_from": "sensor.lifetime"},
        ]})
        devices = [{"id": "ha-device:inverter", "name": "Inverter", "capabilities": [
            {"id": "measure_power.sensor.solar", "type": "number", "units": "kW", "getable": True},
            {"id": "measure_energy.sensor.lifetime", "type": "number", "units": "kWh", "getable": True},
            {"id": "measure_power.sensor.other", "type": "number", "units": "W", "getable": True},
        ]}]
        self.assertEqual(studio.energy_sources.starter_suggestions(devices)["solar"], [
            {"name": "Roof", "power": "ha-device:inverter|measure_power.sensor.solar"},
        ])

    async def test_migrates_once_after_upgrade_and_retries_unconfirmed_placement(self):
        studio, record, draft = self.fixture("0.3.158")
        self.assertTrue(studio.starter_panels()[0]["waitingFirmware"])
        record["starterMigration195"] = {"token":"aabbccdd", "from":"0.3.158"}
        studio.data["applied"]["abcdef"] = {"token":"aabbccdd"}
        self.assertFalse(studio.placement.can_place_starter("abcdef", "aabbccdd", 70))
        studio.record_firmware(record, f"0.3.{BUNDLED_BUILD}")
        self.assertTrue(studio.placement.can_place_starter("abcdef", "aabbccdd", 70))
        self.assertFalse(studio.placement.can_place_starter("abcdef", "00112233", 70))
        self.assertEqual(len(studio.starter_panels()), 1)
        self.assertFalse(studio.starter_panels()[0]["newPanel"])
        draft.update(starterVersion=1, initialDeployPending=True, starterBase="aabbccdd")
        self.assertTrue(studio.starter_panels()[0]["pending"])
        placement = {"token": "11223344", "size": 100, "revision": 2, "starter": True,
                     "state": {"panels": [{**draft, "pages": [{"devices": [{"favorites": []}]}]}]}}
        studio.data["placements"]["abcdef"] = placement

        async def fail():
            raise OSError("storage unavailable")

        async def save():
            return None

        studio.save = fail
        status = bytes.fromhex(placement["token"]) + struct.pack("<I", placement["size"])
        with self.assertRaises(OSError):
            await studio.placement.reconcile_placement("abcdef", status)
        self.assertTrue(studio.starter_panels()[0]["pending"])
        self.assertNotIn("starterVersion", record)

        studio.save = save
        await studio.placement.reconcile_placement("abcdef", status)
        self.assertFalse(studio.starter_panels())
        self.assertEqual(record["starterVersion"], 1)
        self.assertTrue(record["starterMigration195"]["completed"])
        self.assertFalse(studio.placement.can_place_starter("abcdef", "11223344", 100))

    async def test_confirmation_rechecks_pending_design_under_the_edit_lock(self):
        studio, _, draft = self.fixture("0.3.263")
        panel = draft["id"]
        previous = {"token": "11223344", "state": {"panels": [deepcopy(draft)]}}
        pending = {"token": "aabbccdd", "size": 100, "revision": 2, "state": {"panels": [deepcopy(draft)]}}
        studio.data["applied"][panel] = previous
        studio.data["placements"][panel] = pending
        studio.save = AsyncMock()
        status = bytes.fromhex(pending["token"]) + struct.pack("<I", pending["size"])

        async with studio.edit:
            confirmations = [asyncio.create_task(studio.placement.reconcile_placement(panel, status))
                             for _ in range(2)]
            await asyncio.sleep(0)
        await asyncio.gather(*confirmations)

        studio.save.assert_awaited_once()
        self.assertIs(studio.data["applied"][panel], pending)
        self.assertNotIn(panel, studio.data["placements"])
        self.assertEqual(studio.data["previousDesigns"][panel]["token"], previous["token"])

    def test_new_pairing_creates_defaults_on_newer_firmware(self):
        studio, record, _draft = self.fixture(f"0.3.{BUNDLED_BUILD}")
        self.assertFalse(studio.starter_panels())
        record["starterNew"] = True
        self.assertEqual(len(studio.starter_panels()), 1)
        self.assertTrue(studio.starter_panels()[0]["newPanel"])
        studio.transport.available = lambda _: False
        self.assertFalse(studio.starter_panels())

    async def test_confirmed_handover_places_a_starter_over_a_verified_desktop_design(self):
        studio, record, draft = self.fixture(f"0.3.{BUNDLED_BUILD}")
        panel = record["id"]
        studio.data["panels"].clear()
        token = "11223344"
        def encoded(owner):
            plain = json.dumps({"format": "buttonplus-panel-config", "version": 1,
                                "panelId": panel, "controller": owner}).encode()
            return (b"\x01" + struct.pack("<I", 1) + bytes.fromhex(token)
                    + struct.pack("<I", len(plain)) + hashlib.sha256(plain).digest() + zlib.compress(plain))

        payload = encoded({"kind": "desktop"})
        async def archive(_):
            return payload
        async def save():
            return None
        studio.transport.archive = archive
        studio.save = save
        studio.panel_registration.register = lambda _: None
        inventory = {"connectors": [], "designToken": token, "designSize": 100}
        await studio.panel_registration.register_pairing(record, inventory, handover={"mode": "starter"})
        self.assertTrue(studio.starter_panels()[0]["newPanel"])
        self.assertTrue(studio.placement.can_place_starter(panel, token, 100))
        self.assertFalse(studio.placement.can_place_starter(panel, "11112222", 100))
        self.assertFalse(studio.can_deploy(panel, token, 100))

        studio.transport.lock = lambda _: asyncio.Lock()
        async def status(_):
            return bytes.fromhex(token) + struct.pack("<I", 100)
        studio.transport.status = status
        studio.media_groups = SimpleNamespace(catalogue=lambda: {})
        draft.update(starterVersion=1, initialDeployPending=True, starterBase=token)
        attempt = {"expectedRevision": studio.data["revision"], "wire": "AAAA", "designToken": token, "starter": True}
        payload = encoded({"kind": "desktop", "host": "home-assistant"})
        with self.assertRaisesRegex(ValueError, r"komt niet van Button\+ Studio Desktop"):
            await studio.placement.deploy(panel, attempt)
        payload = encoded({"kind": "desktop"})
        studio.data["state"].update(screens=[], modules=[])
        draft.update(pages=[{"enabled": True, "modules": []}])
        studio.data["icons"] = []
        async def deploy(_panel, wire, remember):
            await remember("12345678")
            return "12345678"
        studio.transport.deploy_locked = deploy
        studio.queue_values = lambda _, **options: None
        await studio.placement.deploy(panel, attempt)
        self.assertEqual(studio.data["applied"][panel]["token"], "12345678")
        self.assertNotIn("starterDesktopBase", record)
        self.assertFalse(studio.starter_panels())

    async def test_interrupted_handover_recovers_with_the_staged_key_and_confirms_placement(self):
        studio, record, _ = self.fixture(f"0.3.{BUNDLED_BUILD}")
        panel = record["id"]
        studio.data["panels"].clear()
        token, active = "11223344", "44332211"
        record.update(mac="00:11:22:ab:cd:ef")
        transfer = {"mode": "starter", "token": token, "mac": record["mac"], "pairing": record,
                    "fingerprint": "a" * 64}
        studio.data["desktopHandovers"] = {panel: transfer}
        studio.controller_links.handover_jobs = {}
        studio.transport.lock = lambda _: asyncio.Lock()
        async def save():
            return None
        async def inventory(_):
            return {"connectors": [], "designToken": token, "designSize": 100}
        async def archive(_):
            plain = json.dumps({"format": "buttonplus-panel-config", "version": 1, "panelId": panel,
                                "controller": {"kind": "desktop"}, "starterFingerprint": "a" * 64}).encode()
            return (b"\x01" + struct.pack("<I", 1) + bytes.fromhex(token)
                    + struct.pack("<I", len(plain)) + hashlib.sha256(plain).digest() + zlib.compress(plain))
        async def status(_):
            return bytes.fromhex(active) + struct.pack("<I", 123)
        studio.save = save
        studio.transport.inventory_locked = inventory
        studio.transport.archive = archive
        studio.transport.status = status
        studio.panel_registration.register = lambda _: None

        await studio.controller_links.pair_desktop_handover(panel, transfer, None)
        self.assertEqual(studio.controller_links.desktop_handover_status(panel)["status"], "paired")
        complete = {"panelId": panel, "mac": record["mac"], "token": token, "action": "complete"}
        with self.assertRaisesRegex(ValueError, "nog niet bevestigd"):
            await studio.controller_links.desktop_handover(complete)
        studio.data["applied"][panel] = {"token": active, "size": 123}
        self.assertEqual((await studio.controller_links.desktop_handover(complete))["status"], "completed")
        self.assertNotIn("pairing", transfer)

    async def test_manual_pairing_cannot_replace_an_unclassified_desktop_design(self):
        studio, record, _ = self.fixture(f"0.3.{BUNDLED_BUILD}")
        studio.data["panels"].clear()
        async def save():
            return None
        studio.save = save
        studio.panel_registration.register = lambda _: None
        await studio.panel_registration.register_pairing(record, {"connectors": [], "designToken": "11223344", "designSize": 100})
        self.assertTrue(record["foreignDesign"])
        self.assertFalse(studio.placement.can_place_starter(record["id"], "11223344", 100))

    async def test_a_linked_desktop_panel_is_visible_without_becoming_deployable(self):
        studio, _record, draft = self.fixture("0.3.194")
        async def saved():
            return None
        studio.save = saved
        state = studio.data["state"].copy()
        panel = {"id": "112233", "controller": "homey", "name": "Placed Homey design",
                 "token": "11223344", "firmware": "0.3.194", "pages": [
                     {"name": "Multimedia", "devices": ["Kitchen audio"]},
                     {"name": "Verlichting", "devices": ["Kitchen"]},
                 ]}
        self.assertEqual(await studio.controller_links.link_desktop([panel]), {"panels": []})
        self.assertEqual(studio.data["linkedDesktopPanels"][panel["id"]], panel)
        self.assertEqual(studio.data["state"], state)
        self.assertFalse(studio.can_deploy(draft["id"], panel["token"], 32))
        with self.assertRaisesRegex(ValueError, "Studio Desktop of Homey"):
            studio.controller_links.check_pairing_owner(panel["id"])

    async def test_an_existing_unrecognised_design_blocks_normal_and_starter_placement(self):
        studio, _record, draft = self.fixture("0.3.194")
        studio.transport.lock = lambda _: asyncio.Lock()
        async def status(_):
            return bytes.fromhex("11223344") + struct.pack("<I", 100)
        studio.transport.status = status
        studio.media_groups = SimpleNamespace(catalogue=lambda: {})
        draft.update(starterVersion=1, initialDeployPending=True, starterBase="00000000")
        attempt = {"expectedRevision": 2, "wire": "AAAA", "designToken": "11223344", "starter": True}
        with self.assertRaisesRegex(ValueError, "een andere installatie"):
            await studio.placement.deploy(draft["id"], attempt)
        studio.data["applied"][draft["id"]] = {"token": "11223344"}
        with self.assertRaisesRegex(ValueError, r"sinds Button\+ Studio de startindeling maakte"):
            await studio.placement.deploy(draft["id"], attempt)
        self.assertFalse(studio.data["placements"])

    async def test_completed_placement_reads_a_snapshot_without_a_retained_buffer(self):
        studio, _, draft = self.fixture("0.3.197")
        studio.hass = SimpleNamespace(async_add_executor_job=asyncio.to_thread)
        studio.public_panels = lambda: []
        studio.data["state"]["backgroundAssets"] = [{"data": "image" * 20000}]

        async def deploy(_panel, _body):
            return {"test": True}

        studio.placement.deploy = deploy
        await studio.placement._deploy_job("placement", {"panelId": draft["id"]})
        self.assertEqual(studio.placement._jobs["placement"]["storedResult"].buffer_bytes, 0)
        draft["dirty"] = False
        status = await studio.dispatch("GET", "/studio/deploy/status/placement", {})
        self.assertEqual(status["status"], "succeeded")
        self.assertTrue(status["result"]["state"]["panels"][0]["dirty"])
        self.assertEqual(len(status["result"]["state"]["backgroundAssets"][0]["data"]), 100000)
        self.assertEqual(await studio.dispatch("GET", "/studio/deploy/status/placement", {}), status)

    async def test_reset_replaces_only_confirmed_panel_and_preserves_library(self):
        studio, record, draft = self.fixture("0.3.195")
        ident = draft["id"]
        state = studio.data["state"]
        state["screens"] = [{"id": "personal"}, {"id": f"starter-{ident}-home"},
                            {"id": f"starter-{ident}-x-home"}, {"id": f"starter-{ident}-media"}]
        state["modules"] = [{"id": "personal"}, {"id": f"starter-{ident}-bar-1"}]
        kept = {"id": f"starter-{ident}-fixed-media", "kind": "fixed",
                "screen": f"starter-{ident}-media", "modules": []}
        state["pageTemplates"] = [kept, {"id": f"starter-{ident}-x-fixed-home"}]
        draft["pages"] = [{"id": "old"}]
        other = {"id": "112233", "pages": [{"id": "keep", "templateId": kept["id"]}]}
        state["panels"].append(other)

        async def firmware_version(_):
            return record["firmware"]

        async def save():
            pass

        studio.transport.firmware_version = firmware_version
        studio.save = save
        record["firmware"] = "0.3.194"
        with self.assertRaisesRegex(ValueError, r"0\.3\.195"):
            await studio.placement.reset_firmware(ident)
        record["firmware"] = "0.3.195"
        self.assertEqual(await studio.placement.reset_firmware(ident), "0.3.195")

        studio.data["icons"] = []
        studio.media_groups = SimpleNamespace(catalogue=lambda: {})
        studio.transport.lock = lambda _: asyncio.Lock()
        studio.queue_values = lambda _, **options: None

        async def status(_):
            return bytes(8)

        async def archive(_):
            return b""

        async def rejected(_panel, _wire, remember):
            await remember("11223344")
            self.assertIs(studio.data["state"], state)
            raise ValueError("Panel rejected placement.")

        async def confirmed(_panel, _wire, remember):
            await remember("aabbccdd")
            self.assertIs(studio.data["state"], state)
            return "aabbccdd"

        studio.transport.status = status
        studio.transport.archive = archive
        studio.transport.deploy_locked = rejected
        request = {
            "expectedRevision": 2, "wire": "AAAA", "designToken": "00000000", "resetDefault": True,
            "resetFirmware": "0.3.195", "resetDesign": {
                "panel": {"id": ident, "starterVersion": 1,
                          "pages": [{"id": "home", "enabled": True, "modules": []}]},
                "screens": [{"id": f"starter-{ident}-home"}], "modules": [], "pageTemplates": [],
            },
        }
        studio.data["applied"][other["id"]] = {"revision": 2}
        with self.assertRaisesRegex(ValueError, "Panel rejected placement"):
            await studio.placement.deploy(ident, request)
        self.assertIs(studio.data["state"], state)
        studio.transport.deploy_locked = confirmed
        record["usbRecoveryStarter"] = True
        await studio.placement.deploy(ident, {**request, "usbRecovery": True})
        self.assertIs(studio.data["state"], state)
        self.assertEqual(draft["pages"], [{"id": "old"}])
        self.assertEqual(studio.data["applied"][ident]["token"], "aabbccdd")
        self.assertIsNone(studio.data["applied"][ident]["revision"])
        self.assertNotIn("usbRecoveryStarter", record)
        await studio.placement.deploy(ident, request)
        reset_state = studio.data["state"]
        self.assertEqual(reset_state["screens"], [{"id": "personal"}, {"id": f"starter-{ident}-media"},
                                                  {"id": f"starter-{ident}-home"}])
        self.assertEqual(reset_state["modules"], [{"id": "personal"}])
        self.assertEqual(reset_state["pageTemplates"], [kept])
        self.assertEqual(reset_state["panels"][0]["pages"], request["resetDesign"]["panel"]["pages"])
        self.assertFalse(reset_state["panels"][0]["dirty"])
        self.assertEqual(reset_state["panels"][1], other)
        self.assertEqual(studio.data["applied"][other["id"]]["revision"], studio.data["revision"])

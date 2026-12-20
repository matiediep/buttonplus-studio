"""Tests for Home Assistant's native incident persistence and source mapping."""
from asyncio import Event, Lock, create_task, gather, sleep
from datetime import datetime, timezone
from time import time
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch
from uuid import UUID

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from voluptuous import Invalid

from custom_components.buttonplus_studio.catalogue import DeviceCatalogue
from custom_components.buttonplus_studio.incident_services import register_incident_services
from custom_components.buttonplus_studio.incidents import IncidentStore
from custom_components.buttonplus_studio.shared_panel_control import SharedPanelControl
from custom_components.buttonplus_studio.incident_model import (
    CUSTOM_CATEGORY, entity_icon, incident_contents, incident_updates, observations, panel_frames,
)


class IncidentsTest(IsolatedAsyncioTestCase):
    def test_permanent_identity_survives_occurrence_and_device_rename(self):
        category = "ha:battery"
        token = "12345678"
        page = {"enabled": True, "templateId": "alerts", "incidentCategories": [category]}
        design = {"token": token, "state": {"pageTemplates": [{"id": "alerts", "kind": "incidents"}],
                  "panels": [{"id": "panel", "pages": [page]}]}}
        row = {"key": "pump", "subject": "sensor.pump", "category": category, "urgent": True,
               "name": "Pomp", "area": "Berging", "detail": "7%", "startedAt": 1765700000000,
               "generation": "00000000-0000-0000-0000-000000000001"}

        def wire(incident, version):
            page["incidentCategories"] = [incident["category"]]
            catalogue = {"incidentCategories": [{"id": incident["category"], "name": "Storingen"}],
                         "incidents": [incident]}
            frame, = panel_frames("panel", design, catalogue, version)
            _, rows = incident_contents(frame)
            return rows[incident["generation"].encode()]

        current = wire(row, "0.3.299")
        renamed = {**row, "area": "Keuken", "name": "Andere naam",
                   "generation": "00000000-0000-0000-0000-000000000002"}
        self.assertEqual(current[-16:], wire(renamed, "0.3.299")[-16:])
        self.assertEqual(len(current), len(wire(row, "0.3.298")) + 16)
        self.assertEqual(current[1] & 4, 4)
        pump = {**row, "category": "mqtt:group", "subject": "status", "source": "mqtt:pump"}
        freezer = {**pump, "source": "mqtt:freezer"}
        self.assertNotEqual(wire(pump, "0.3.299")[-16:], wire(freezer, "0.3.299")[-16:])

    async def test_permanent_management_targets_only_a_paired_panel_and_one_key(self):
        key = "01" * 16
        fields = b"\x04Pomp\x07Berging\x05Alarm"

        async def command(panel, route, payload, response, predicate):
            self.assertEqual((panel, route, response),
                             ("paired", "core/incidents/permanent", "core/incidents/permanent/state"))
            nonce = payload[:4]
            self.assertFalse(predicate(bytes(value ^ 255 for value in nonce) + b"\0"))
            if len(payload) == 4:
                reply = nonce + b"\0" + bytes.fromhex(key) + fields
            else:
                self.assertEqual(payload[4:], bytes.fromhex(key))
                reply = nonce + b"\0"
            self.assertTrue(predicate(reply))
            return reply

        store = IncidentStore(SimpleNamespace(panel_record=lambda panel: panel == "paired",
                              transport=SimpleNamespace(lock=lambda _: Lock(), command=command)))
        self.assertEqual(await store.permanent_for_panel("paired"),
                         [{"id": key, "name": "Pomp", "room": "Berging", "category": "Alarm"}])
        self.assertEqual(await store.permanent_for_panel("paired", key), [])
        with self.assertRaisesRegex(ValueError, "niet gekoppeld"):
            await store.permanent_for_panel("unknown", key)
        with self.assertRaisesRegex(ValueError, "Ongeldige permanente afmelding"):
            await store.permanent_for_panel("paired", "")

    async def test_confirm_permanent_selection(self):
        """Keep list and restore distinct from multi-source requests."""
        sent = []

        async def command(panel, route, payload, response, predicate):
            sent.append(payload[4:])
            return payload[:4] + bytes(1)

        store = IncidentStore(SimpleNamespace(panel_record=lambda panel: True,
                              transport=SimpleNamespace(lock=lambda _: Lock(), command=command)))
        selection = dict(operation="preview", page=2, scope="recent", ids=[])
        await store.permanent_for_panel("panel", selection=selection)
        selection.update(operation="confirm", ids=["ab" * 16])
        await store.permanent_for_panel("panel", selection=selection)
        self.assertEqual(sent, [bytes([161, 2, 1]), bytes([162, 2, 1]) + bytes.fromhex("ab" * 16)])
        for ids in ([], ["ab" * 16] * 2, ["invalid"]):
            with self.assertRaises(ValueError):
                await store.permanent_for_panel("panel", selection=dict(selection, ids=ids))

    async def test_native_admin_actions_target_the_selected_homey_panel(self):
        hass = HomeAssistant("/tmp")
        self.addAsyncCleanup(hass.async_stop, force=True)
        domain = "buttonplus_studio"
        peers = SimpleNamespace(has_peer=lambda peer: peer == "neighbor", set_homey_incident=AsyncMock())
        studio = SimpleNamespace(peers=peers, automation=SimpleNamespace(paired=lambda panel: panel == "local"),
                                 incidents=SimpleNamespace(set_custom=AsyncMock()))
        studio.shared_control = SharedPanelControl(studio)
        studio.shared_control.panels = {"7c3184": {"peerId": "neighbor"}}
        response = {"controller": "Homey", "panel_id": "7c3184", "acknowledged_frames": 1}
        peers.set_homey_incident.return_value = response
        devices = {"shared": SimpleNamespace(identifiers={(domain, "7c3184")}),
                   "local": SimpleNamespace(identifiers={(domain, "local")})}
        module = "custom_components.buttonplus_studio.incident_services"
        with (patch(f"{module}.active_studio", return_value=studio),
              patch(f"{module}.device_registry.async_get", return_value=SimpleNamespace(async_get=devices.get))):
            register_incident_services(hass, domain)
            call = hass.services.async_call
            data = {"device_id": "shared", "incident_id": "test"}
            self.assertEqual(await call(domain, "report_incident", {
                **data, "title": "Alarm", "category": "alarm",
            }, blocking=True, return_response=True), response)
            peers.set_homey_incident.assert_awaited_once_with("neighbor", "7c3184", "test", {
                "title": "Alarm", "category": "alarm", "severity": "normal", "icon": "", "detail": "",
            })
            self.assertEqual(await call(domain, "withdraw_incident", data, blocking=True, return_response=True), response)
            peers.set_homey_incident.assert_awaited_with("neighbor", "7c3184", "test", None)
            with self.assertRaisesRegex(ServiceValidationError, "via Homey gedeeld"):
                await call(domain, "withdraw_incident", {**data, "device_id": "local"}, blocking=True)
            self.assertEqual(peers.set_homey_incident.await_count, 2)
            studio.incidents.set_custom.assert_not_awaited()

    async def test_mqtt_group_keeps_topic_identity_and_the_original_start(self):
        def iso(epoch):
            return datetime.fromtimestamp(epoch, timezone.utc).isoformat()

        base = {"mode": "value", "broker": "home-assistant-mqtt",
                "activeValue": "fault", "healthyValue": "ok"}
        pump = {**base, "id": "p", "topic": "test/p", "name": "Kelderpomp"}
        freezer = {**base, "id": "f", "topic": "test/f", "name": "Vriezer",
                   "path": "status", "startedAtPath": "start", "expireSeconds": 10}
        group = {"id": "down", "name": "Beneden", "topics": [pump, freezer]}
        mqtt = SimpleNamespace(connected=lambda: True, samples={})
        registry = SimpleNamespace(async_get=lambda _: None)
        studio = SimpleNamespace(data={"state": {"incidentSources": [group]}}, mqtt=mqtt,
                                 devices=SimpleNamespace(entities=registry),
                                 hass=SimpleNamespace(states=SimpleNamespace(async_all=lambda: [])),
                                 save=AsyncMock())
        store = IncidentStore(studio)
        current = lambda: {row["name"]: row for row in store.catalogue()["incidents"]}
        with patch("custom_components.buttonplus_studio.incidents.time", return_value=2000):
            mqtt.samples[pump["topic"]] = ("fault", iso(1999))
            mqtt.samples[freezer["topic"]] = ('{"status":"fault","start":"' + iso(1900) + '"}', iso(1999))
            await store.refresh()
            rows = current()
            self.assertEqual(set(rows), {"Kelderpomp", "Vriezer"})
            self.assertTrue(all(row["category"] == "mqtt:down" for row in rows.values()))
            self.assertEqual(rows["Vriezer"]["startedAt"], 1900000)
            first_pump = rows["Kelderpomp"]
            mqtt.samples[pump["topic"]] = ("fault", iso(2000))
            mqtt.samples[freezer["topic"]] = ('{"status":"unknown"}', iso(2000))
            await store.refresh()
            self.assertEqual(current(), {"Kelderpomp": first_pump})
            self.assertFalse(store.catalogue()["incidentCategories"][-1]["stale"])

        restarted = IncidentStore(studio)
        with patch("custom_components.buttonplus_studio.incidents.time", return_value=2010):
            await restarted.refresh()
            self.assertEqual(restarted.catalogue()["incidents"], [first_pump])
            mqtt.samples[pump["topic"]] = ("fault", iso(2010))
            restarted.pending_mqtt[pump["topic"]].extend([("ok", iso(2009)), ("fault", iso(2010))])
            await restarted.refresh()
            new_pump = restarted.catalogue()["incidents"][0]
            self.assertNotEqual(new_pump["generation"], first_pump["generation"])
            self.assertEqual(new_pump["startedAt"], 2010000)

    async def test_native_custom_service_updates_and_withdraws_only_its_incident(self):
        hass = HomeAssistant("/tmp")
        self.addAsyncCleanup(hass.async_stop, force=True)
        automatic_key = "ha:battery|sensor.door"
        automatic = {"key": automatic_key, "category": "ha:battery", "subject": "sensor.door",
                     "generation": "battery", "startedAt": 0}
        studio = SimpleNamespace(
            data={"state": {"pageTemplates": [{"kind": "incidents", "id": "test"}]},
                  "incidents": {automatic_key: automatic}},
            devices=SimpleNamespace(entities=SimpleNamespace(async_get=lambda _: True)),
            hass=hass, save=AsyncMock(), spawn=create_task,
        )
        studio.confirmed_panel_ids = lambda: tuple(studio.data.get("applied", {}))
        studio.incidents = IncidentStore(studio)
        domain = "buttonplus_studio"
        lookup = patch("custom_components.buttonplus_studio.incident_services.active_studio", return_value=studio)
        lookup.start()
        self.addCleanup(lookup.stop)
        register_incident_services(hass, domain)

        async def service(action, **fields):
            await hass.services.async_call(domain, action, {"incident_id": "sensor.door", **fields}, blocking=True)

        def custom():
            return [row for row in studio.incidents.catalogue()["incidents"] if row["category"] == CUSTOM_CATEGORY]

        await service("report_incident", title="Door open", severity="urgent", icon="alarm")
        [original] = custom()
        self.assertTrue(original["urgent"])
        self.assertEqual(original["icon"], "alarm")
        await service("report_incident", title="Door still open", detail="Garage")
        [updated] = custom()
        self.assertEqual(updated["generation"], original["generation"])
        self.assertEqual(updated["detail"], "Garage")
        self.assertEqual(updated["icon"], "")
        await studio.incidents.refresh()
        self.assertEqual(custom(), [updated])
        await service("withdraw_incident")
        writes = studio.save.await_count
        await service("withdraw_incident")
        self.assertEqual(studio.save.await_count, writes)
        self.assertEqual(custom(), [])
        self.assertEqual(studio.data["incidents"][automatic_key], automatic)
        await service("report_incident", title="Reopened")
        self.assertNotEqual(custom()[0]["generation"], original["generation"])
        await service("report_incident", title="Battery check", category="battery", severity="urgent")
        key = f"{CUSTOM_CATEGORY}|sensor.door"
        manual = studio.data["incidents"][key]
        self.assertEqual(manual["category"], "ha:battery")
        self.assertTrue(manual["urgent"])
        self.assertEqual(custom(), [])
        await studio.incidents.refresh()
        self.assertEqual(studio.data["incidents"][key], manual)
        panel = "test-panel"
        token = bytes.fromhex("ca1e17a1")
        design = {"token": token.hex(), "state": {"panels": [{"id": panel, "pages": [
            {"enabled": True, "incidentCategories": ["ha:battery"]},
        ]}]}}
        studio.confirmed_design = lambda _: design
        dismissal = token + bytes([1]) + manual["generation"].encode("ascii")
        with patch("custom_components.buttonplus_studio.incidents.PANEL_DISMISSAL_QUIET_SECONDS", 0):
            await studio.incidents.dismiss_from_panel(panel, dismissal)
            await studio.incidents._dismissal_task
        self.assertTrue(studio.data["incidents"][key]["dismissedAt"])
        await service("report_incident", title="Battery still low", category="battery", severity="urgent")
        self.assertTrue(studio.data["incidents"][key]["dismissedAt"])
        self.assertNotIn(key, {row["key"] for row in studio.incidents.catalogue()["incidents"]})
        await service("withdraw_incident")
        self.assertNotIn(key, studio.data["incidents"])
        self.assertEqual(studio.data["incidents"][automatic_key], automatic)
        await service("report_incident", title="Battery recurrence", category="battery", severity="urgent")
        self.assertNotEqual(studio.data["incidents"][key]["generation"], manual["generation"])
        with self.assertRaises(Invalid):
            await service("report_incident", title="External", category="mqtt:external")
        with self.assertRaises(Invalid):
            await service("report_incident", title=" ")
        with self.assertRaises(Invalid):
            await service("report_incident", title="Door open", icon="custom-local")

    async def test_native_dismissal_survives_reload_until_recovery(self):
        started = datetime.now(timezone.utc)
        entity = SimpleNamespace(
            domain="binary_sensor", entity_id="binary_sensor.sensor_battery",
            name="Sensor", state="on", attributes={"device_class": "battery"}, last_changed=started,
        )
        contact = SimpleNamespace(entity_id="binary_sensor.door", domain="binary_sensor",
                                  attributes={"icon": "mdi:door"})
        entry = SimpleNamespace(entity_id=entity.entity_id, area_id=None, device_id="sensor")
        devices = object.__new__(DeviceCatalogue)
        devices.entities = SimpleNamespace(async_get=lambda _: entry)
        devices.devices = SimpleNamespace(async_get=lambda _: SimpleNamespace(area_id="hall"))
        devices.areas = SimpleNamespace(async_get_area=lambda area_id: SimpleNamespace(name="Hal") if area_id == "hall" else None)
        studio = SimpleNamespace(
            data={"state": {"pageTemplates": [{"kind": "incidents", "id": "test"}]}},
            devices=devices,
            hass=SimpleNamespace(states=SimpleNamespace(async_all=lambda: [entity], get=lambda _: contact)),
            save=AsyncMock(), confirmed_panel_ids=lambda: (),
        )
        self.enterContext(patch("homeassistant.helpers.entity_registry.async_entries_for_device",
                                return_value=[entry, SimpleNamespace(entity_id=contact.entity_id)]))
        store = IncidentStore(studio)
        await store.refresh()
        [incident] = store.catalogue()["incidents"]
        self.assertEqual(incident["category"], "ha:battery")
        self.assertEqual((incident["area"], incident["icon"]), ("Hal", "door"))
        self.assertTrue(await store.dismiss(incident["key"], incident["generation"]))
        store = IncidentStore(studio)
        await store.refresh()
        self.assertEqual(store.catalogue()["incidents"], [])
        entity.state = "off"
        store.entity_changed(entity.entity_id, entity)
        await store.refresh()
        entity.state = "on"
        store.entity_changed(entity.entity_id, entity)
        await store.refresh()
        [new] = store.catalogue()["incidents"]
        self.assertNotEqual(new["generation"], incident["generation"])
        self.assertFalse(await store.dismiss(new["key"], incident["generation"]))

    async def test_native_panel_dismissals_bypass_batch_interval_with_one_delta(self):
        """Exercise the secure event handler's store and acknowledged delivery for 31 dismissals."""
        token, panel, other = "10204030", "panel", "other"
        template = {"id": "test", "kind": "incidents"}
        page = {"enabled": True, "templateId": template["id"], "incidentCategories": ["ha:battery"]}
        design = {"token": token, "state": {"panelTemplates": [], "pageTemplates": [template],
                  "panels": [{"id": panel, "pages": [page]}, {"id": other, "pages": [page]}]}}
        rows = {str(n): {"key": str(n), "generation": str(UUID(int=n)), "category": "ha:battery",
                         "name": f"Battery {n}", "startedAt": int(time() * 1000), "urgent": True}
                for n in range(1, 33)}
        tasks, frames = [], []
        busy, release = Event(), Event()

        def spawn(coroutine):
            task = create_task(coroutine)
            tasks.append(task)
            return task

        async def command(target, route, wire, reply, matches):
            self.assertTrue(matches(wire[:5] + wire[7:11]))
            frames.append((target, wire))
            if target == other and wire[5] != 192:
                busy.set()
                await release.wait()

        locks = {target: Lock() for target in (panel, other)}
        studio = SimpleNamespace(
            data={"state": design["state"], "incidents": rows},
            confirmed_design=lambda _: design, confirmed_panel_ids=lambda: (panel, other),
            panel_record=lambda _: {"firmware": "0.3.298"}, spawn=spawn, save=AsyncMock(),
            hass=SimpleNamespace(config=SimpleNamespace(language="nl")),
            transport=SimpleNamespace(available=lambda _: True, lock=locks.__getitem__, command=command),
        )
        store = IncidentStore(studio)
        await store.sync_panel(panel)
        spawn(store.sync_panel(other))
        await busy.wait()

        def payload(n):
            return bytes.fromhex(token) + bytes([1]) + rows[str(n)]["generation"].encode()

        with patch("custom_components.buttonplus_studio.incidents.PANEL_DISMISSAL_QUIET_SECONDS", .05):
            for n in range(1, 32):
                await store.dismiss_from_panel(panel, payload(n))
                if n == 16:
                    await sleep(.02)
            await store.dismiss_from_panel(panel, payload(20))  # Duplicate.
            await store.dismiss_from_panel(panel, bytes(4) + payload(32)[4:])  # Stale placement.
            await tasks[-1]

        release.set()
        for task in tasks:
            await task
        studio.save.assert_awaited_once()
        self.assertEqual([row["key"] for row in store.catalogue()["incidents"]], ["32"])
        updates = [(target, wire) for target, wire in frames if wire[5] == 192]
        self.assertEqual({target for target, _ in updates}, {panel, other})
        self.assertEqual(len(updates), 2)
        for _, delta in updates:
            self.assertEqual(delta[6], 0)
            self.assertEqual(delta[11], 31)
            self.assertNotIn(rows["32"]["generation"].encode(), delta[12:])
        await gather(store.sync_panel(panel), store.sync_panel(other))
        self.assertEqual(len(frames), 4)

    def test_pending_pages_send_changed_incidents_only(self):
        category = b"\x07Battery\x02"
        first = b"01234567-aaaa-bbbb-cccc-111111111111"
        second = b"01234567-aaaa-bbbb-cccc-222222222222"

        def item(identifier, detail):
            return bytes(2) + identifier + b"\x01A" + bytes([len(detail)]) + detail + bytes(2)

        def frame(*items):
            return bytes.fromhex("10204030") + bytes([2, 129, len(items)]) + category + b"".join(items)

        initial = frame(item(first, b"10%"), item(second, b"20%"))
        old = incident_contents(initial)
        self.assertEqual(incident_updates(initial, old, None)[0][5], 193)
        self.assertEqual(incident_updates(initial, old, old), [])
        changed = frame(item(first, b"9%"), item(second, b"20%"))
        [delta] = incident_updates(changed, incident_contents(changed), old)
        self.assertEqual(delta[5:7], bytes([192, 1]))
        self.assertIn(b"9%", delta)
        self.assertNotIn(second, delta)
        remaining = frame(item(second, b"20%"))
        [removal] = incident_updates(remaining, incident_contents(remaining), old)
        self.assertEqual(removal[11:], b"\x01" + first)

    def test_numeric_battery_reading_is_not_a_source_of_start_time(self):
        started = datetime.now(timezone.utc)
        state = SimpleNamespace(domain="sensor", state="12", attributes={"device_class": "battery"},
                                last_changed=started)
        self.assertIn(("ha:battery", True, "12%", None), list(observations(state, 20)))

    def test_native_snapshot_includes_entity_icon_and_battery_tone(self):
        camera = SimpleNamespace(domain="switch", attributes={"icon": "mdi:cctv"})
        self.assertEqual(entity_icon(camera), "camera")
        tv = SimpleNamespace(domain="media_player", attributes={"device_class": "tv"})
        self.assertEqual(entity_icon(tv), "tv")
        category = "ha:battery"
        catalogue = {
            "incidentCategories": [{"id": category, "name": "Batterij laag"}],
            "incidents": [{"category": category, "urgent": False, "startedAt": 0, "key": "sensor",
                           "generation": "008f469f-6a1e-4e8d-a5a2-fd14508fc205", "name": "Raamsensor",
                           "detail": "1%", "icon": "window-closed", "area": "Bijkeuken"}],
        }
        design = {"token": "ca1e17a1", "state": {
            "pageTemplates": [{"id": "alerts", "kind": "incidents"}],
            "panels": [{"id": "panel", "pages": [{"enabled": True, "templateId": "alerts",
                                                   "incidentCategories": [category]}]}],
        }}
        [frame] = panel_frames("panel", design, catalogue, "0.3.250")
        self.assertEqual(frame[5], 129)
        self.assertEqual(frame[8 + frame[7]], 2)
        self.assertIn(b"Batterijniveau 1%", frame)
        self.assertIn(b"Bijkeuken", frame)
        self.assertTrue(frame.endswith(b"window-closed"))
        [legacy] = panel_frames("panel", design, catalogue, "0.3.249")
        self.assertEqual(legacy[5], 1)
        self.assertNotIn(b"window-closed", legacy)
        catalogue["incidents"][0]["name"] = "é" * 40
        [long_name] = panel_frames("panel", design, catalogue, "0.3.287")
        name_offset = 9 + long_name[7] + 38
        name_size = long_name[name_offset]
        self.assertEqual(name_size, 55)
        self.assertEqual(long_name[name_offset + 1:name_offset + 1 + name_size].decode(), "é" * 26 + "…")

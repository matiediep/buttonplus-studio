"""Measure and verify source delivery through the HA state event path."""
import asyncio
from collections import Counter
import json
import struct
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase

from homeassistant.const import EVENT_STATE_CHANGED
from homeassistant.core import HomeAssistant

from custom_components.buttonplus_studio.placement import Placement
from custom_components.buttonplus_studio.studio import Studio


class LiveValuesTest(IsolatedAsyncioTestCase):
    async def test_switch_icons_follow_command_then_feedback(self):
        """Show the requested icon during a slow switch without fabricating a sensor reading."""
        from custom_components.buttonplus_studio.panel_automation import PanelAutomation

        studio = Studio.__new__(Studio)
        studio.hass = HomeAssistant("/tmp")
        self.addAsyncCleanup(studio.hass.async_stop, force=True)
        studio.tasks = set()
        studio.settings = lambda: {"dateTime": {"langCode": "en"}}
        studio.edit = asyncio.Lock()
        studio.placement = Placement(studio)
        source = "ha-entity:light.desk|onoff.light.desk"
        dynamic = {"mode": "exact", "selector": True, "rules": [{"value": "off"}, {"value": "on"}]}
        token = "11223344"
        panel = "first"
        design = {"token": token, "state": {"panels": [{"id": panel, "pages": []}]},
                  "switches": [{"page": 1, "index": 2, "source": source}],
                  "values": [{"source": source, "id": 1, "dynamic": dynamic}]}
        studio.data = {"panels": {panel: {"firmware": "0.3.223"}}, "state": {}, "placements": {},
                       "applied": {panel: design}, "recentValues": [{"source": source, "values": ["off"]}]}
        studio.reading = lambda *_: {"type": "boolean", "value": False}
        studio.weather = SimpleNamespace(is_source=lambda _: False, readings=lambda _: {})
        lock = asyncio.Lock()
        sent = asyncio.Queue()

        async def batch(_panel, _record, payload):
            """Capture the actual encoded selector."""
            sent.put_nowait(payload[15:])

        studio.transport = SimpleNamespace(available=lambda _: True, lock=lambda _: lock,
            status=lambda _: asyncio.sleep(0, result=bytes.fromhex(token) + struct.pack("<I", 256)),
            record=lambda _: {}, value_batch_locked=batch)
        automation = studio.automation = PanelAutomation(studio)
        automation.queue_switch_sync = lambda _: None
        release = asyncio.Event()
        automation.control_entity = lambda *_: release.wait()
        task = asyncio.create_task(automation.switch_action(panel, 1, 3, True))
        try:
            self.assertEqual(await asyncio.wait_for(sent.get(), 1), b"1")
            self.assertEqual(studio.data["recentValues"][0]["values"], ["off"])
        finally:
            release.set()
            await task
        studio.live_values.entity_changed("light.desk", None, False)
        self.assertEqual(await asyncio.wait_for(sent.get(), 1), b"0")
        preview = studio.live_values.preview_switch_icons
        self.assertIsNone(preview(panel, "unrelated", True))
        cancel_old = preview(panel, source, False)
        cancel_new = preview(panel, source, True)
        cancel_old()
        self.assertEqual(await asyncio.wait_for(sent.get(), 1), b"1")
        cancel_new()
        self.assertEqual(await asyncio.wait_for(sent.get(), 1), b"0")
        self.assertFalse(studio.live_values.switch_icons)
        self.assertEqual(studio.data["recentValues"][0]["values"], ["off"])

    async def test_two_panels_read_and_send_only_the_relevant_sources(self):
        hass = HomeAssistant("/tmp")
        self.addAsyncCleanup(hass.async_stop, force=True)
        studio = Studio.__new__(Studio)
        studio.hass = hass
        studio.settings = lambda: {"dateTime": {"langCode": "en"}}
        studio.edit = asyncio.Lock()
        studio.placement = Placement(studio)
        names = ("first", "second")
        locks = {panel: asyncio.Lock() for panel in names}
        opened, reads, sends, selections = Counter(), Counter(), Counter(), Counter()
        tasks = set()
        token = "11223344"

        def spawn(coroutine):
            """Keep the real delivery tasks visible to the measurement."""
            task = asyncio.create_task(coroutine)
            tasks.add(task)
            task.add_done_callback(tasks.discard)
            return task

        async def status(panel):
            """Return the active layout and count its confirmation request."""
            opened[panel] += 1
            return bytes.fromhex(token) + struct.pack("<I", 256)

        async def command(panel, route, payload, expected, accept):
            """Count and acknowledge one display field write."""
            self.assertEqual(route, "core/values/set")
            sends[panel] += 1
            return payload[:1] + b"\x00"

        def reading(source, panel, rooms):
            """Count actual lookups of values in Home Assistant's state machine."""
            reads[panel] += 1
            state = hass.states.get(studio.entity_for(source))
            return {"type": "string", "value": state.state}

        studio.spawn = spawn
        studio.reading = reading
        async def batch(panel, record, payload):
            """Count the number of fields confirmed by the panel's batch reply."""
            self.assertEqual(payload[12], 1)
            sends[panel] += payload[12]

        studio.transport = SimpleNamespace(available=lambda _: True, lock=locks.get, status=status, command=command,
                                           record=lambda _: {}, value_batch_locked=batch)
        studio.automation = SimpleNamespace(pages={}, entity_changed=lambda *_: None, refresh=lambda _: asyncio.sleep(0))
        studio.incidents = SimpleNamespace(panel_reconnected=lambda _: None, entity_changed=lambda *_: None)
        studio.refresh_panel_firmware = lambda _: asyncio.sleep(0)
        studio.devices = SimpleNamespace(light_area=lambda _: None)
        studio.weather = SimpleNamespace(is_source=lambda _: False, readings=lambda _: {})
        def battery_inputs():
            """Record energy inventory lookups caused by state events."""
            selections["battery_inventories"] += 1
            return []
        studio.battery_inputs = battery_inputs
        entities = {panel: f"sensor.buttonplus_{panel}" for panel in names}
        for panel, entity in entities.items():
            hass.states.async_set(entity, "20")
        studio.data = {
            "panels": {panel: {"firmware": "0.3.223"} for panel in names},
            "state": {}, "placements": {},
            "applied": {
                panel: {"token": token, "state": {"panels": [{"id": panel, "pages": []}]},
                        "values": [{"source": f"ha-entity:{entity}|state.{entity}", "id": 1}]}
                for panel, entity in entities.items()
            },
        }
        live = studio.live_values
        original_dependencies = live.dependencies

        def dependencies(row):
            """Count binding dependency resolutions independently of source reads."""
            selections["binding_resolutions"] += 1
            return original_dependencies(row)

        live.dependencies = dependencies
        unsubscribe = hass.bus.async_listen(EVENT_STATE_CHANGED, studio.entity_changed)
        self.addCleanup(unsubscribe)
        async def drain():
            """Complete callbacks and scheduled delivery before taking a sample."""
            await hass.async_block_till_done()
            while tasks:
                await asyncio.gather(*tuple(tasks))
        def sample():
            """Take a snapshot and reset the measurement counters."""
            result = {"source_reads": dict(reads), "value_writes": dict(sends),
                      "status_requests": dict(opened), **selections}
            for counter in (reads, sends, opened, selections):
                counter.clear()
            return result

        for panel in names:
            studio.receive(panel, "probe/availability", b"initial")
        await drain()
        startup = sample()
        hass.states.async_set(entities["first"], "21")
        hass.states.async_set("sensor.buttonplus_unrelated", "1")
        await drain()
        normal = sample()
        studio.receive("second", "probe/availability", b"reconnect")
        await drain()
        recovered = sample()
        print("LIVE VALUES " + json.dumps({"startup": startup, "normal": normal, "recovery": recovered}))
        self.assertEqual(startup["source_reads"], {"first": 1, "second": 1})
        self.assertEqual(startup["value_writes"], {"first": 1, "second": 1})
        self.assertEqual(normal["source_reads"], {"first": 1})
        self.assertEqual(normal["value_writes"], {"first": 1})
        self.assertNotIn("battery_inventories", normal)
        self.assertNotIn("binding_resolutions", normal)
        self.assertEqual(recovered["source_reads"], {"second": 1})
        self.assertEqual(recovered["value_writes"], {"second": 1})

        # The same Home Assistant state event must fit both firmware generations.
        studio.data["panels"]["first"]["firmware"] = "0.3.389"
        title = "Demo: 🎅🏻 testdata"
        for entity in entities.values():
            hass.states.async_set(entity, title)
        await drain()
        self.assertEqual(live.pose["first", 1], title.encode())
        self.assertEqual(live.pose["second", 1], b"Demo: ?? testdata")

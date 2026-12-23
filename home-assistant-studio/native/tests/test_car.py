"""Contract checks for the vehicle picker and confirmed switch actions."""
import asyncio
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock

from custom_components.buttonplus_studio.button_actions import ButtonActions
from custom_components.buttonplus_studio.catalogue import DeviceCatalogue
from custom_components.buttonplus_studio.editor_sources import EditorSources


class VehicleTest(unittest.IsolatedAsyncioTestCase):
    """Exercise native entity grouping, minimal data and controller checks."""

    def test_charge_power(self):
        """Suppress zero only under the battery ring, keeping numeric power on the detail page."""
        from custom_components.buttonplus_studio.values import binding_value
        row = {"item": {"valueFormat": "car-charge-power"}}
        cap = {"type": "number", "units": "W", "value": 0}
        for cap["value"] in (0, 4, -500, None):
            self.assertEqual(binding_value(row, cap, {}, [], "nl"), "—")
        cap["value"] = 7360
        self.assertEqual(binding_value(row, cap, {}, [], "nl"), "7,36 kW")
        cap.update(value=0, units="kW")
        row["item"]["valueFormat"] = "battery-positive"
        self.assertEqual(binding_value(row, cap, {}, [], "nl"), "0,00 kW")

    def test_vehicle_caption(self):
        """Keep two panels independent when a choice temporarily covers the reading."""
        from custom_components.buttonplus_studio.live_values import vehicle_caption
        row = {"carLabel": "Laaddoel"}
        choice = {"panel": "p", "value": 90}
        self.assertEqual(vehicle_caption(row, {"value": 80}, choice, "p"), "90%")
        self.assertEqual(vehicle_caption(row, {"value": 80}, choice, "q"), "80%")
        self.assertEqual(vehicle_caption(row, {"value": 100}, None, "p"), "100%")
        self.assertEqual(vehicle_caption(row, {}, None, "p"), "Laaddoel")

    async def test_picker(self):
        """Keep same-device entities and omit their private live values."""
        car = {"id": "ha-device:ev", "name": "Auto", "capabilities": [
            {"id": "measure_battery.sensor.ev_battery_level", "type": "number", "value": 55},
            {"id": "state.device_tracker.ev", "type": "string", "value": "home"},
            {"id": "onoff.switch.ev_charging", "type": "boolean", "value": False, "setable": True},
        ]}
        catalog = object.__new__(DeviceCatalogue)
        catalog._device_groups = lambda: {"ev": car}
        response = await EditorSources(SimpleNamespace(devices=catalog)).device_choices("car")
        caps = response["devices"][0]["capabilities"]
        self.assertEqual(len(caps), 3)
        self.assertFalse(any("value" in cap for cap in caps))

    async def test_confirmed_controls(self):
        """Only issue a command for the intended switch and a matching placement token."""
        template = {"kind": "car", "id": "a", "device": "ha-device:ev",
                    "fields": {"charging": "onoff.switch.ev_charging"},
                    "controls": {"heat": "onoff.switch.ev_preheating", "charge": "onoff.switch.ev_charging"}}
        panel = {"id": "p", "count": 1, "pages": [{"enabled": True, "id": "one", "templateId": "a"}]}
        applied = {"token": "01020304", "state": {"panels": [panel], "pageTemplates": [template]}}
        live = {"value": False, "setable": True}
        control = AsyncMock()
        studio = SimpleNamespace(confirmed_design=lambda _: applied, panel_record=lambda _: {},
            devices=SimpleNamespace(reading=lambda _: (None, live)), automation=SimpleNamespace(control_entity=control),
            transport=SimpleNamespace(lock=lambda _: asyncio.Lock(), status=AsyncMock(return_value=bytes.fromhex(applied["token"]))))
        handler = ButtonActions(studio)
        await handler.run_gesture("p", applied, 1, 3, "click")
        control.assert_awaited_once_with("ha-device:ev|onoff.switch.ev_preheating", "on")
        await handler.run_gesture("p", applied, 1, 4, "click")
        control.assert_awaited_with("ha-device:ev|onoff.switch.ev_charging", "toggle")
        panel.update(count=3, barSlots=[1, 3, 4])
        for number in (1, 2, 4, 10):
            await handler.run_gesture("p", applied, 1, number, "click")
        self.assertEqual(control.await_count, 2)
        for number, action in ((7, "on"), (8, "off")):
            await handler.run_gesture("p", applied, 1, number, "click")
            control.assert_awaited_with("ha-device:ev|onoff.switch.ev_charging", action)
        panel.update(count=1, barSlots=[1])
        live["value"] = None
        await handler.run_gesture("p", applied, 1, 4, "click")
        live["value"] = True
        applied["token"] = "00000000"
        await handler.run_gesture("p", applied, 1, 4, "click")
        self.assertEqual(control.await_count, 4)

    async def test_charge_limit(self):
        """Write only recognised percentages from the current vehicle and placement."""
        entity = "number.ev_charge_limit"
        state = SimpleNamespace(domain="number", entity_id=entity, attributes={"min": 50, "max": 100, "step": 10})
        target = {"source": "state." + entity, "levels": [80, 100, 70, 90]}
        template = {"kind": "car", "device": "ha-device:ev", "id": "a", "target": target, "controls": {}}
        panel = {"id": "p", "count": 3, "pages": [{"enabled": True, "templateId": "a"}]}
        applied = {"token": "01020304", "state": {"panels": [panel], "pageTemplates": [template]}}
        call = AsyncMock()
        hass = SimpleNamespace(states=SimpleNamespace(get=lambda _: state), services=SimpleNamespace(async_call=call))
        catalog = object.__new__(DeviceCatalogue)
        catalog.hass = hass
        catalog._device_groups = lambda: {"ev": {"id": "ha-device:ev", "capabilities": [
            {"id": target["source"], "value": 80}, {"id": "state.sensor.ev_range", "value": 120}]}}
        self.assertTrue(catalog.page_devices("car")[0]["capabilities"][0]["setable"])
        studio = SimpleNamespace(hass=hass, confirmed_design=lambda _: applied, panel_record=lambda _: {},
            devices=SimpleNamespace(reading=lambda _: (None, {"value": 80})),
            transport=SimpleNamespace(lock=lambda _: asyncio.Lock(), status=AsyncMock(return_value=bytes.fromhex(applied["token"]))))
        handler = ButtonActions(studio)
        for gesture, value in (("click", 80), ("longpress", 100)):
            await handler.run_gesture("p", applied, 1, 7, gesture)
            call.assert_awaited_with("number", "set_value", {"entity_id": entity, "value": value}, blocking=True)
        state.attributes["max"] = 90
        await handler.run_gesture("p", applied, 1, 7, "longpress")
        await handler.run_gesture("p", applied, 1, 8, "click")
        applied["token"] = "00000000"
        await handler.run_gesture("p", applied, 1, 7, "click")
        self.assertEqual(call.await_count, 2)

        # The new caption identifies a cycle button without altering older placements.
        caption = "studio-car|choice:ha-device:ev"
        applied["values"] = [{"source": caption, "carLabel": "Laaddoel"}]
        applied["token"] = "01020304"
        state.attributes["max"] = 100
        studio.spawn = asyncio.create_task
        labels = []
        studio.live_values = SimpleNamespace(queue_source_values=lambda *args, **kwargs:
            labels.append(handler.vehicle_choices.get(template["device"], {}).get("value")))
        call.reset_mock()
        await handler.run_gesture("p", applied, 1, 7, "click")
        await asyncio.sleep(0)
        await handler.run_gesture("p", applied, 1, 7, "double")
        self.assertEqual(labels, [90, 70])
        await asyncio.sleep(4.8)
        call.assert_not_awaited()
        await handler.vehicle_choices[template["device"]]["timer"]
        call.assert_awaited_once_with("number", "set_value", {"entity_id": entity, "value": 70}, blocking=True)
        self.assertIsNone(labels[-1])
        await handler.run_gesture("p", applied, 1, 7, "triple")
        await handler.run_gesture("p", applied, 1, 7, "click")
        await handler.vehicle_choices[template["device"]]["timer"]
        self.assertEqual(call.await_count, 1)

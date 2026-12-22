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
                    "controls": {"heat": "onoff.switch.ev_preheating", "charge": "onoff.switch.ev_charging"}}
        panel = {"id": "p", "count": 1, "pages": [{"enabled": True, "id": "one", "templateId": "a"}]}
        applied = {"token": "01020304", "state": {"panels": [panel], "pageTemplates": [template]}}
        live = {"value": False, "setable": True}
        control = AsyncMock()
        studio = SimpleNamespace(confirmed_design=lambda _: applied, panel_record=lambda _: {},
            devices=SimpleNamespace(reading=lambda _: (None, live)), automation=SimpleNamespace(control_entity=control),
            transport=SimpleNamespace(lock=lambda _: asyncio.Lock(), status=AsyncMock(return_value=bytes.fromhex(applied["token"]))))
        handler = ButtonActions(studio)
        await handler.run_gesture("p", applied, 1, 1, "click")
        control.assert_awaited_once_with("ha-device:ev|onoff.switch.ev_preheating", "on")
        await handler.run_gesture("p", applied, 1, 2, "click")
        control.assert_awaited_with("ha-device:ev|onoff.switch.ev_charging", "toggle")
        live["value"] = None
        await handler.run_gesture("p", applied, 1, 2, "click")
        live["value"] = True
        applied["token"] = "00000000"
        await handler.run_gesture("p", applied, 1, 2, "click")
        self.assertEqual(control.await_count, 2)

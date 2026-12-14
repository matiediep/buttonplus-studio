import asyncio
import struct
from types import SimpleNamespace
import unittest

from homeassistant.core import State

from custom_components.buttonplus_studio.catalogue import DeviceCatalogue, LIGHT_ROOM_PREFIX, light_capabilities
from custom_components.buttonplus_studio.button_actions import lamp_mode_action
from custom_components.buttonplus_studio.studio import Studio
from custom_components.buttonplus_studio.transport import decode_input, device_input


class LightRoomTest(unittest.IsolatedAsyncioTestCase):
    def test_hold_messages_use_fine_steps_and_the_matching_side(self):
        entry = {"actions": [None] * 5, "level": "light.first|dim", "hue": "light.first|light_hue",
                 "temperature": "light.first|light_temperature", "saturation": "light.first|light_saturation"}
        keys = [3, 4, 5, 7, 6]
        for kind, capability, step in [(20, "dim", -1), (23, "light_hue", 3/360),
                                       (24, "light_temperature", -20), (27, "light_saturation", 2)]:
            button = 1 + kind % 2
            self.assertTrue(device_input(101, button, kind))
            self.assertFalse(device_input(101, 3-button, kind))
            self.assertFalse(device_input(0, button, kind))
            action, config = lamp_mode_action(entry, keys, button, kind)
            self.assertAlmostEqual(float(action.split("|")[-1]), step)
            self.assertTrue(action.startswith(f"adjust|light.first|{capability}|"))
            self.assertIsNone(config)

    async def test_extended_room_action_uses_the_selected_page_and_index(self):
        panel = "abcdef"
        token = "11223344"
        devices = [{"actions": [None] * 5, "power": f"toggle|{LIGHT_ROOM_PREFIX}{i}|onoff"}
                   for i in range(260)]
        applied = {"token": token, "state": {"panels": [{
            "id": panel, "count": 3, "pages": [
                {"enabled": True, "devices": [{"actions": []}]},
                {"enabled": True, "devices": devices},
            ],
        }]}}
        studio = object.__new__(Studio)
        studio.data = {"applied": {panel: applied}}
        calls = []

        async def status(_panel):
            return bytes.fromhex(token)

        async def room_action(command):
            calls.append(command)

        studio.transport = SimpleNamespace(status=status, lock=lambda _: asyncio.Lock())
        studio.source_actions.room_action = room_action
        studio.queue_values = lambda _panel: None
        payload = struct.pack("<BBBIIH", 2, 3, 19, 1, 2, 259)
        page, button, kind, context, _, _ = decode_input(payload)
        await studio.button_actions.run_gesture(panel, applied, page, button, "click", context, kind)
        await studio.button_actions.run_gesture(panel, applied, 1, button, "click", context, kind)
        self.assertEqual(calls, [devices[259]["power"]])

    async def test_room_uses_one_binding_and_only_lights_in_the_area(self):
        first = State("light.first", "on", {
            "supported_color_modes": ["hs", "color_temp"], "brightness": 128,
            "hs_color": (30, 50), "rgb_color": (255, 100, 0), "color_temp_kelvin": 3200,
            "min_color_temp_kelvin": 2200, "max_color_temp_kelvin": 6500,
        })
        fixed = State("light.fixed", "off", {"supported_color_modes": ["onoff"]})
        elsewhere = State("light.elsewhere", "on")
        socket = State("switch.socket", "on")
        states = [first, fixed, elsewhere, socket]
        calls = []

        async def service(domain, operation, data, blocking):
            calls.append((domain, operation, data))

        hass = SimpleNamespace(states=SimpleNamespace(async_all=lambda domain: [s for s in states if s.domain == domain]),
                               services=SimpleNamespace(async_call=service))
        catalogue = object.__new__(DeviceCatalogue)
        catalogue.hass = hass
        catalogue.areas = SimpleNamespace(async_get_area=lambda area: SimpleNamespace(name="Living room") if area == "living" else None)
        catalogue.describe = lambda state: {
            "zone": "elsewhere" if state == elsewhere else "living",
            "capabilities": light_capabilities(state),
        }
        studio = object.__new__(Studio)
        studio.hass, studio.devices, studio.source_actions.temperature_actions = hass, catalogue, asyncio.Lock()
        studio.source_actions.light_targets = {}
        room = LIGHT_ROOM_PREFIX + "living"
        status = catalogue.live([room + "|onoff", room + "|dim"])["devices"]
        self.assertEqual(len(status), 1)
        self.assertTrue(status[0]["capabilities"][0]["value"])

        await studio.source_actions.room_action("toggle|" + room + "|onoff")
        self.assertEqual(calls.pop(), ("light", "turn_off", {"entity_id": ["light.first", "light.fixed"]}))
        await studio.source_actions.room_action("adjust|" + room + "|dim|5")
        self.assertEqual(calls.pop(), ("light", "turn_on", {"entity_id": ["light.first"], "brightness": 141}))
        await studio.source_actions.room_action("adjust|" + room + "|light_temperature|" + str(100 / 4300))
        self.assertEqual(calls.pop(), ("light", "turn_on", {"entity_id": ["light.first"], "color_temp_kelvin": 3300}))
        # The integration is still reporting its pre-command values during this burst.
        await studio.source_actions.room_action("adjust|" + room + "|dim|5")
        self.assertEqual(calls.pop()[2]["brightness"], 154)
        await studio.source_actions.room_action("adjust|" + room + "|light_temperature|" + str(100 / 4300))
        self.assertEqual(calls.pop()[2]["color_temp_kelvin"], 3400)
        await studio.source_actions.room_action("adjust|" + room + "|light_hue|" + str(15 / 360))
        await studio.source_actions.room_action("adjust|" + room + "|light_saturation|10")
        await studio.source_actions.room_action("adjust|" + room + "|light_hue|" + str(15 / 360))
        await studio.source_actions.room_action("adjust|" + room + "|light_saturation|10")
        for (_, _, command), expected in zip(calls, [(45, 50), (45, 60), (60, 60), (60, 70)], strict=True):
            for value, reference in zip(command["hs_color"], expected, strict=True):
                self.assertAlmostEqual(value, reference)
        entry = {"actions": [None] * 5, "power": "toggle|" + room + "|onoff"}
        self.assertEqual(lamp_mode_action(entry, [3, 4, 5, 7, 6], 2, 10), ("on|" + room + "|onoff", None))

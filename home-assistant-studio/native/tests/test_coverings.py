import asyncio
import json
from types import SimpleNamespace
import unittest
from urllib.parse import quote

from homeassistant.components.cover.const import CoverEntityFeature
from homeassistant.core import State

from custom_components.buttonplus_studio.catalogue import DeviceCatalogue
from custom_components.buttonplus_studio.button_actions import cover_button_action
from custom_components.buttonplus_studio.studio import Studio
from custom_components.buttonplus_studio.values import binding_value, cover_state_reading, derived_sources


class CoveringsTest(unittest.IsolatedAsyncioTestCase):
    async def test_catalogue_flags_and_service_calls(self):
        entity = "cover.office"
        state = State(entity, "opening", {
            "device_class": "blind", "current_position": 25, "current_tilt_position": 15,
            "supported_features": (CoverEntityFeature.OPEN | CoverEntityFeature.SET_POSITION |
                                   CoverEntityFeature.STOP | CoverEntityFeature.SET_TILT_POSITION),
        })
        calls = []

        async def service(domain, operation, data, blocking):
            self.assertTrue(blocking)
            calls.append((domain, operation, data))

        hass = SimpleNamespace(states=SimpleNamespace(get=lambda item: state if item == entity else None),
                               config=SimpleNamespace(units=SimpleNamespace(temperature_unit="°C")),
                               services=SimpleNamespace(async_call=service))
        catalogue = object.__new__(DeviceCatalogue)
        catalogue.hass = hass
        catalogue.entities = SimpleNamespace(async_get=lambda _: None)
        catalogue.devices = SimpleNamespace(async_get=lambda _: None)
        studio = object.__new__(Studio)
        studio.hass, studio.devices, studio.source_actions.temperature_actions = hass, catalogue, asyncio.Lock()
        studio.source_actions.cover_targets = {}
        device = catalogue.describe(state)
        caps = {cap["id"].split(".")[0]: cap for cap in device["capabilities"]}
        self.assertEqual(caps["state"]["coverClass"], "blind")
        self.assertEqual(caps["state"]["coverCommands"], ["open", "stop"])
        status, position, tilt = [
            device["id"] + "|" + caps[item]["id"]
            for item in ("state", "windowcoverings_set", "windowcoverings_tilt_set")
        ]
        cover = {"adjustPosition": True, "adjustTilt": True, "tiltSet": True,
                 "level": position, "tilt": tilt, "actions": [
                     f"cover|{status}|open", None, f"set|{position}|50", f"cover|{status}|stop",
                 ]}
        keys = [3, 4, 5, 6, 7]
        self.assertEqual(cover_button_action(cover, keys + [8, 9], 5, 2), f"set|{position}|25")
        self.assertEqual(cover_button_action(cover, keys + [8, 9], 9, 2), f"set|{position}|75")
        shutter = dict(cover, coverType="shutter", adjustPosition=False, adjustTilt=False)
        self.assertEqual(cover_button_action(shutter, keys, 5, 2, False), f"set|{position}|50")
        for key, amount in ((5, 25), (6, 50), (7, 75)):
            self.assertEqual(cover_button_action(shutter, keys, key, 2), f"set|{position}|{amount}")
        manual = {"slots": ["half", None, "close", "quarter", None, "tilt", "open"]}
        for key, command in enumerate([cover["actions"][2], None, cover["actions"][1],
                                       f"set|{position}|25", None, None, cover["actions"][0]], 3):
            self.assertEqual(cover_button_action(cover, keys + [8, 9], key, 2, layout=manual), command)
        self.assertEqual(cover_button_action(shutter, keys, 1, 20), f"adjust|{position}|5")
        self.assertEqual(cover_button_action(shutter, keys, 2, 21), f"adjust|{position}|-5")
        self.assertEqual(cover_button_action(cover, keys, 6, 2), f"cover|{status}|stop")
        self.assertIsNone(cover_button_action(cover, keys, 4, 2))
        self.assertIsNone(cover_button_action(cover, keys, 7, 2))
        await studio.source_actions.numeric_action(cover_button_action(cover, keys, 5, 2))
        await studio.source_actions.numeric_action(cover_button_action(cover, keys, 2, 10))
        await studio.source_actions.numeric_action(cover_button_action(cover, keys, 1, 22))
        await studio.source_actions.cover_action(cover_button_action(cover, keys, 6, 2))
        self.assertEqual([(name, data) for _, name, data in calls], [
            ("set_cover_position", {"entity_id": entity, "position": 50}),
            ("set_cover_position", {"entity_id": entity, "position": 45}),
            ("set_cover_tilt_position", {"entity_id": entity, "tilt_position": 10}),
            ("stop_cover", {"entity_id": entity}),
        ])
        with self.assertRaises(ValueError):
            await studio.source_actions.cover_action(f"cover|{status}|close")

        source = "studio-cover|" + quote(json.dumps([status, position, None]), safe="")
        self.assertEqual(derived_sources(source), [status, position])
        for level, expected in ((98, "open"), (97, "partial"), (0, "closed")):
            reading = cover_state_reading([None, position, None], lambda ref: {"value": level})
            self.assertEqual(reading["value"], expected)
        self.assertEqual(cover_state_reading([status, position, None], lambda ref: catalogue.reading(ref)[1])["value"],
                         "opening")
        self.assertEqual(binding_value({"lampReading": "cover", "source": position}, caps["windowcoverings_set"], {}, []), "75%")
        self.assertEqual(binding_value({"lampReading": "cover", "source": tilt}, caps["windowcoverings_tilt_set"], {}, []), "15%")
        simple = dict(cover, adjustPosition=False, adjustTilt=False, tiltSet=False,
                      actions=[f"cover|{status}|open", f"cover|{status}|close", f"set|{position}|50", None])
        self.assertEqual(cover_button_action(simple, [3], 3, 2), f"set|{position}|50")
        self.assertEqual(cover_button_action(simple, [3], 1, 17), f"cover|{status}|open")
        self.assertEqual(cover_button_action(simple, [3], 2, 18), f"cover|{status}|close")
        self.assertIsNone(cover_button_action(simple, keys, 2, 10))

    async def test_hold_release_waits_for_the_confirmed_start_and_uses_stop(self):
        """Decode the wide release event and retain a delayed stop for a pair of covers."""
        import struct
        from unittest.mock import AsyncMock
        from custom_components.buttonplus_studio.button_actions import ButtonActions
        from custom_components.buttonplus_studio.transport import decode_input
        members = [{"id": name, "coverType": "blind", "actions": [
            f"cover|{name}|state|open", f"cover|{name}|state|close", None, f"cover|{name}|state|stop"
        ]} for name in ["a", "b"]]
        group = {"members": ["a", "b"], "coverPress": ["detail", "toggle", "open", "move"]}
        page = {"enabled": True, "devices": members, "deviceGroups": [group]}
        applied = {"token": "deadbeef", "state": {"panels": [{"id": "p", "count": 3, "pages": [page]}]}}
        studio = SimpleNamespace(confirmed_design=lambda _: applied, queue_values=lambda _: None,
                                 transport=SimpleNamespace(lock=lambda _: asyncio.Lock(),
                                                           status=AsyncMock(return_value=bytes.fromhex("deadbeef"))))
        actions = ButtonActions(studio)
        calls = []
        gate = asyncio.Event()

        async def send(panel, device, action, config):
            """Simulate a controller that has not acknowledged the start yet."""
            calls.append(action)
            await gate.wait()

        actions.dispatch_device = send
        payload = struct.pack("<BBBIIH", 1, 3, 229, 1, 2, 0)
        self.assertEqual(decode_input(payload)[:4], (1, 3, 229, 128))
        start = asyncio.create_task(actions.run_gesture("p", applied, 1, 3, "click", 128, 225))
        stop = asyncio.create_task(actions.run_gesture("p", applied, 1, 3, "click", 128, 229))
        await asyncio.sleep(0)
        gate.set()
        await asyncio.gather(start, stop)
        self.assertEqual(calls, [m["actions"][slot] for slot in (1, 3) for m in members])
        for direction, kind in (("open", 224), ("close", 225)):
            group["coverPress"][3] = direction
            calls.clear()
            await actions.run_gesture("p", applied, 1, 3, "click", 128, kind)
            await actions.run_gesture("p", applied, 1, 3, "click", 128, 229)
            self.assertEqual(calls, [m["actions"][slot] for slot in (kind - 224, 3) for m in members])
        group.pop("coverPress")
        await actions.run_gesture("p", applied, 1, 3, "click", 128, 229)
        self.assertEqual(len(calls), 4)

        # Firmware 367 reuses the wide position events for held overview keys.
        studio.source_actions = SimpleNamespace(repeat_busy=lambda _: False)
        group["coverPress"] = ["detail", "toggle", "none", "move"]
        for member in members:
            member["level"] = member["id"] + "|windowcoverings_set"
            member["actions"][2:] = [f"set|{member['level']}|50", None]
        calls.clear()
        for button, kind in ((1, 20), (1, 20), (2, 21)):
            await actions.run_gesture("p", applied, 1, button, "click", 128, kind)
        self.assertEqual(calls, [f"adjust|{m['level']}|{delta}" for delta in (5, 5, -5) for m in members])

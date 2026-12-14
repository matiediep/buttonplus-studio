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

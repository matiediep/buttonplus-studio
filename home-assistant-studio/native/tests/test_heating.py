import asyncio
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from homeassistant.components.climate.const import ClimateEntityFeature
from homeassistant.core import State

from custom_components.buttonplus_studio.catalogue import DeviceCatalogue
from custom_components.buttonplus_studio.studio import Studio


class HeatingTest(unittest.IsolatedAsyncioTestCase):
    async def test_heating_routes_target_and_only_supported_modes(self):
        entity = "climate.living"
        state = State(entity, "heat", {
            "current_temperature": 19.5, "temperature": 20.5,
            "min_temp": 10, "max_temp": 21, "target_temp_step": 0.5,
            "hvac_modes": ["heat", "off"], "preset_mode": "none", "preset_modes": ["none", "eco"],
            "supported_features": ClimateEntityFeature.TARGET_TEMPERATURE | ClimateEntityFeature.PRESET_MODE,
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
        studio.source_actions.pending_temperatures = {}
        device = catalogue.describe(state)
        caps = {cap["id"].split(".")[0]: cap for cap in device["capabilities"]}
        self.assertEqual(caps["measure_temperature"]["value"], 19.5)
        self.assertEqual(caps["target_temperature"]["step"], 0.5)
        self.assertEqual([row["id"] for row in caps["thermostat_mode"]["values"]], ["heat", "off"])
        self.assertEqual([row["id"] for row in caps["climate_preset"]["values"]], ["none", "eco"])
        prefix = device["id"] + "|"
        room = {"target": prefix + caps["target_temperature"]["id"], "step": 0.5,
                "modes": [{"source": prefix + caps["climate_preset"]["id"], "value": "eco"},
                          {"source": prefix + caps["thermostat_mode"]["id"], "value": "off"}]}
        keys = [3, 4, 5, 6, 7]
        await studio.source_actions.numeric_action(studio.button_actions.heating_action(room, keys, 2, 28))
        self.assertEqual(calls.pop(), ("climate", "set_temperature", {"entity_id": entity, "temperature": 21}))
        await studio.source_actions.heat_mode_action(studio.button_actions.heating_action(room, keys, 3, 2))
        self.assertEqual(calls.pop(), ("climate", "set_preset_mode", {"entity_id": entity, "preset_mode": "eco"}))
        await studio.source_actions.heat_mode_action(studio.button_actions.heating_action(room, keys, 4, 2))
        self.assertEqual(calls.pop(), ("climate", "set_hvac_mode", {"entity_id": entity, "hvac_mode": "off"}))
        self.assertIsNone(studio.button_actions.heating_action(room, keys, 5, 2))
        with self.assertRaises(ValueError):
            await studio.source_actions.heat_mode_action("heat-mode|" + prefix + caps["climate_preset"]["id"] + "|schedule")
        with self.assertRaises(ValueError):
            await studio.source_actions.numeric_action("adjust|ha-entity:climate.other|" + caps["target_temperature"]["id"] + "|0.5")
        self.assertEqual(calls, [])

    async def test_rapid_steps_follow_pending_targets_until_confirmation_or_timeout(self):
        entity = "climate.living"
        reported = 20.5
        requests = []
        rejected = False
        studio = object.__new__(Studio)
        studio.source_actions.temperature_actions = asyncio.Lock()
        studio.source_actions.pending_temperatures = {}

        def reading(_):
            return {}, {"value": reported, "setable": True, "min": 10, "max": 30}

        async def service(_domain, _operation, data, blocking):
            requests.append(data["temperature"])
            if rejected:
                raise ValueError("device rejected the command")

        studio.devices = SimpleNamespace(reading=reading)
        studio.hass = SimpleNamespace(services=SimpleNamespace(async_call=service))
        action = f"adjust|ha-entity:{entity}|target_temperature.{entity}|0.5"

        def report(value):
            nonlocal reported
            before = State(entity, "heat", {"temperature": reported})
            reported = value
            studio.source_actions.confirm_temperature(entity, before, State(entity, "heat", {"temperature": reported}))

        with patch("custom_components.buttonplus_studio.source_actions.monotonic", return_value=100) as clock:
            await studio.source_actions.numeric_action(action)
            await studio.source_actions.numeric_action(action)
            report(21)
            await studio.source_actions.numeric_action(action)
            self.assertEqual(requests, [21, 21.5, 22])

            rejected = True
            with self.assertRaisesRegex(ValueError, "device rejected"):
                await studio.source_actions.numeric_action(action)
            rejected = False
            await studio.source_actions.numeric_action(action)
            self.assertEqual(requests[-2:], [22.5, 22.5])

            report(22.5)
            self.assertFalse(studio.source_actions.pending_temperatures)
            await studio.source_actions.numeric_action(action)
            clock.return_value = 131
            await studio.source_actions.numeric_action(action)
            self.assertEqual(requests[-2:], [23, 23])

    def test_climate_activity_is_readable_independently_of_mode(self):
        catalogue = object.__new__(DeviceCatalogue)
        catalogue.hass = SimpleNamespace(config=SimpleNamespace(units=SimpleNamespace(temperature_unit="°C")))
        catalogue.entities = SimpleNamespace(async_get=lambda _: None)
        catalogue.devices = SimpleNamespace(async_get=lambda _: None)

        for action in ("heating", "cooling", "idle", "off"):
            with self.subTest(action=action):
                state = State("climate.living", "heat_cool", {"hvac_action": action})
                caps = {cap["id"].split(".")[0]: cap for cap in catalogue.describe(state)["capabilities"]}
                self.assertEqual(caps["thermostat_activity"]["value"], action)
                self.assertFalse(caps["thermostat_activity"]["setable"])
                self.assertEqual(caps["heating_active"]["value"], action == "heating")

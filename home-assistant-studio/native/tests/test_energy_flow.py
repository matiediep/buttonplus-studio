import json
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from urllib.parse import quote

from custom_components.buttonplus_studio.studio import Studio
from custom_components.buttonplus_studio.values import (
    BATTERY_DEVICE,
    binding_value, derived_sources, energy_flow_reading, energy_flow_source,
)


class EnergyFlowTests(unittest.TestCase):
    def test_charge_export_reverse_and_missing(self):
        terms = [["pv|power", 1, 1], ["grid|power", 1, 0],
                 ["battery|discharge", 1, 1], ["battery|charge", -1, 1]]

        def source(kind, inputs):
            return "studio-energy-flow|" + kind + ":" + quote(json.dumps(inputs), safe="")

        live = {
            "pv|power": {"value": 4.2, "units": "kW"},
            "grid|power": {"value": -1000, "units": "W"},
            "battery|discharge": {"value": 0, "units": "W"},
            "battery|charge": {"value": 1400, "units": "W"},
        }

        def reading(kind, inputs):
            return energy_flow_reading(energy_flow_source(source(kind, inputs)),
                                       lambda key: live.get(key, {}))

        self.assertEqual(derived_sources(source("house", terms)), [term[0] for term in terms])
        self.assertEqual(reading("direction", terms[1:2])["value"], "out")
        self.assertEqual(reading("direction", terms[2:])["value"], "out")
        row = {"item": {"valueFormat": "energy-flow-power"}}
        self.assertEqual(binding_value(row, reading("house", terms), {}, (), "nl"), "1,8 kW")

        live["grid|power"]["value"] = 200
        live["battery|charge"]["value"] = 0
        live["battery|discharge"]["value"] = 800
        self.assertEqual(reading("direction", terms[1:2])["value"], "in")
        self.assertEqual(reading("direction", terms[2:])["value"], "in")
        self.assertEqual(reading("house", terms)["value"], 5200)
        del live["pv|power"]
        self.assertIsNone(reading("house", terms)["value"])
        self.assertIsNone(reading("direction", terms[:1])["value"])
        self.assertIsNone(energy_flow_source(source("power", [["pv|power", 42, 0]])))

    def test_charger_flow_and_optional_house_balance(self):
        def source(kind, terms):
            return "studio-energy-flow|" + kind + ":" + quote(json.dumps(terms), safe="")

        direction = source("charger-direction", [["ev|power", 1, 0], ["ev|state", 1, 3]])
        house = source("house", [["grid|power", 1, 0], ["ev|power", -1, 2]])
        readings = {
            "grid|power": {"value": 8500, "units": "W"},
            "ev|power": {"value": 7.4, "units": "kW"},
            "ev|state": {"value": "plugged_in_charging"},
        }

        def value(binding):
            return energy_flow_reading(energy_flow_source(binding), lambda key: readings.get(key, {}))["value"]

        self.assertEqual(derived_sources(direction), ["ev|power", "ev|state"])
        self.assertEqual(value(direction), "in")
        self.assertEqual(value(house), 1100)
        readings["ev|state"]["value"] = "plugged_in_paused"
        self.assertEqual(value(direction), "idle")
        del readings["ev|state"]
        self.assertEqual(value(direction), "in")
        del readings["ev|power"]
        self.assertEqual(value(direction), "idle")
        self.assertEqual(value(house), 8500)

class EnergyPreviewTest(unittest.IsolatedAsyncioTestCase):
    async def test_live_preview_reads_the_requested_native_battery_value(self):
        studio = object.__new__(Studio)
        studio.devices = SimpleNamespace(live=lambda sources: {"devices": []})
        studio.weather = SimpleNamespace(devices=AsyncMock(return_value=[]))
        studio.waste = SimpleNamespace(catalogue=Mock(return_value=[]), preview=AsyncMock(return_value=[]))
        studio.battery_readings = Mock(return_value={"level": {"id": "level", "value": 54}})

        result = await studio.dispatch("POST", "/studio/live/values", {"sources": [f"{BATTERY_DEVICE}|level"]})

        self.assertEqual(result, {"devices": [{"id": BATTERY_DEVICE, "capabilities": [{"id": "level", "value": 54}]}]})
        studio.battery_readings.assert_called_once_with()

    async def test_preview_reuses_native_power_reads_across_energy_capabilities(self):
        """One shared power input is read once across solar and both energy flows."""
        studio = object.__new__(Studio)
        studio.devices = SimpleNamespace(live=lambda sources: {"devices": []})
        studio.weather = SimpleNamespace(devices=AsyncMock(return_value=[]))
        studio.waste = SimpleNamespace(catalogue=Mock(return_value=[]), preview=AsyncMock(return_value=[]))
        studio.reading = Mock(return_value={"value": 1.5, "units": "kW"})
        studio.battery_readings = Mock(side_effect=AssertionError("Unrequested battery read"))
        channel = "inverter|power"
        solar = "power:" + quote(json.dumps([channel]), safe="")
        terms = quote(json.dumps([[channel, 1, 0]]), safe="")
        flows = ["power:" + terms, "direction:" + terms]
        sources = ["studio-solar|" + solar, *("studio-energy-flow|" + flow for flow in flows)]

        response = await studio.dispatch("POST", "/studio/live/values", {"sources": sources})

        self.assertEqual([device["id"] for device in response["devices"]], ["studio-solar", "studio-energy-flow"])
        self.assertEqual([cap["value"] for device in response["devices"] for cap in device["capabilities"]],
                         [1500, 1500, "in"])
        studio.reading.assert_called_once_with(channel, None)

    async def test_editor_catalogue_uses_metadata_without_building_panel_status(self):
        """A source-picker read leaves the discarded configuration and starter views untouched."""
        studio = object.__new__(Studio)
        studio.devices = SimpleNamespace(catalogue=Mock(return_value={"devices": [], "zones": []}),
                                         add_picker_filters=Mock())
        studio.weather = SimpleNamespace(devices=AsyncMock(return_value=[]))
        studio.waste = SimpleNamespace(catalogue=Mock(return_value=[]), preview=AsyncMock(return_value=[]))
        studio.energy_manager = SimpleNamespace(data={})
        studio.incidents.catalogue = Mock(return_value={"incidentSources": []})
        studio.bootstrap = Mock(side_effect=AssertionError("Unrequested Studio bootstrap"))

        response = await studio.dispatch("GET", "/studio/editor/catalogue", {})

        self.assertTrue(response["selectiveLive"])
        studio.devices.add_picker_filters.assert_called_once_with([])
        self.assertEqual(response["incidentSources"], [])
        self.assertEqual(response["devices"], [])
        self.assertIsNone(response["gridPower"])
        studio.bootstrap.assert_not_called()

    async def test_device_choices_do_not_load_unrelated_providers(self):
        """A thermostat list needs neither media favorites nor remote weather."""
        from custom_components.buttonplus_studio.catalogue import DeviceCatalogue

        studio = object.__new__(Studio)
        studio.devices = object.__new__(DeviceCatalogue)
        studio.devices._device_groups = Mock(return_value={"r": {
            "id": "r", "name": "Room", "capabilities": [
                {"id": "measure_temperature.climate.r", "type": "number", "value": 20},
                {"id": "target_temperature.climate.r", "type": "number", "setable": True},
                {"id": "state.media_player.r", "type": "string", "value": "playing"},
            ]}})
        response = await studio.dispatch("POST", "/studio/editor/devices", {"kind": "heat"})
        caps = response["devices"][0]["capabilities"]
        self.assertEqual([c["id"] for c in caps], ["measure_temperature.climate.r", "target_temperature.climate.r"])
        self.assertNotIn("value", caps[0])
        with self.assertRaises(ValueError):
            await studio.dispatch("POST", "/studio/editor/devices", {"kind": "unknown"})

"""Verify that different attributes of one entity work as separate Studio values."""
from datetime import date
from types import SimpleNamespace
import unittest

from homeassistant.core import State

from custom_components.buttonplus_studio.catalogue import DeviceCatalogue, source_parts
from custom_components.buttonplus_studio.values import binding_value


class AttributeValuesTest(unittest.TestCase):
    """Exercise the catalogue and live reading with Home Assistant state objects."""

    def test_reads_attributes_independently_of_the_entity_state(self):
        """Keep two independent readings and exclude metadata and structured values."""
        state = State("sensor.waste", "10-12-2026: Restafval", {
            "friendly_name": "Afvalbeheer",
            "Upcoming_waste_types": ["restafval"],
            "Upcoming_day": date(2026, 12, 13),
            "access_token": "<sample-token>",
            "refreshToken": "<sample-token>",
            "user_id": "sample-user",
            "details": {"type": "restafval"},
        })

        catalogue = object.__new__(DeviceCatalogue)
        catalogue.hass = SimpleNamespace(states=SimpleNamespace(get=lambda _: state))
        catalogue.entities = SimpleNamespace(async_get=lambda _: SimpleNamespace(
            hidden_by=None, disabled_by=None, device_id=None, area_id="keuken"))
        catalogue.devices = SimpleNamespace(async_get=lambda _: None)
        device = catalogue.describe(state)
        status, waste_type, day = device["capabilities"]
        self.assertEqual(status["value"], "10-12-2026: Restafval")
        self.assertEqual(waste_type["title"], "Upcoming waste types")
        self.assertEqual(day["title"], "Upcoming day")
        self.assertIsNone(day["value"])
        self.assertEqual(day["zone"], "keuken")
        self.assertFalse(day["setable"])

        sources = [device["id"] + "|" + item["id"] for item in (waste_type, day)]
        self.assertEqual([source_parts(source)[2] for source in sources], ["sensor.waste"] * 2)

        def readings():
            """Read the selected sources through the Studio preview projection."""
            caps = catalogue.live(sources)["devices"][0]["capabilities"]
            return [binding_value({"source": source}, cap, {}, []) for source, cap in zip(sources, caps)]

        self.assertEqual(readings(), ["restafval", "2026-12-13"])
        state = State(state.entity_id, state.state, {**state.attributes, "Upcoming_day": "10-14-2026"})
        self.assertEqual(readings(), ["restafval", "10-14-2026"])
        state = State(state.entity_id, "unavailable", state.attributes)
        self.assertEqual([catalogue.reading(source)[1]["value"] for source in sources], [None, None])

"""Verify matching, history and controller isolation for free readings."""
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock
from custom_components.buttonplus_studio.live_values import LiveValues
from custom_components.buttonplus_studio.values import binding_value


class DynamicStyleTest(IsolatedAsyncioTestCase):
    async def test_range_history_and_reset(self):
        """Use raw limits and keep unknown or simulated values out of the list."""
        saved = []
        studio = SimpleNamespace(data={}, spawn=saved.append, save=AsyncMock())
        live = LiveValues(studio)
        source = "washer|phase"
        row = {"source": source, "dynamic": {"mode": "ranges", "selector": True,
               "rules": [{"value": 0}, {"value": 30}, {"value": 90.5}]}}
        for value, expected in [(None, "-1"), (0, "0"), (30, "1"), (90.5, "2"), (30, "1")]:
            cap = {"value": value}
            self.assertEqual(binding_value(row, cap, None, []), expected)
            live.remember(row, source, cap)
        self.assertEqual(await live.recent(row), {"values": ["30", "90.5", "0"]})
        self.assertEqual(len(saved), 1)
        saved[0].close()
        await live.recent({"source": source, "clear": True})
        studio.save.assert_awaited_once()
        self.assertEqual(await live.recent(row), {"values": []})
        row["dynamic"] = {"mode": "exact", "rules": [{"value": "off", "text": "Dicht"}]}
        self.assertEqual(binding_value(row, {"value": False}, None, []), "Dicht")

    def test_ordered_comparisons(self):
        """Use the first matching interval, with an exclusive upper limit."""
        row = {"dynamic": {"mode": "comparisons", "numeric": True, "selector": True,
               "rules": [{"op": "eq", "value": "0"}, {"op": "between", "value": "-1", "to": "2,5"},
                         {"op": "ge", "value": "2.5"}]}}
        for value, expected in [(None, "-1"), ("bad", "-1"), (0, "0"), (-1, "1"), ("2,49", "1"), (2.5, "2")]:
            self.assertEqual(binding_value(row, {"value": value}, None, []), expected)

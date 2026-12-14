from datetime import datetime, timedelta, timezone
import unittest
from zoneinfo import ZoneInfo

from custom_components.buttonplus_studio.energy_prices import ALPHABET, EnergyPrices, price_tariff


class EnergyPriceScaleTests(unittest.TestCase):
    def readings(self, today, tomorrow, adjustment=0):
        start = datetime(2026, 11, 29, tzinfo=timezone.utc)
        times = [start + timedelta(minutes=15 * slot) for slot in range(192)]
        fields = ["low", "tick1", "tick2", "high", "bars"]
        wanted = {f"{day}_{key}": f"{day}_{key}" for day in ("today", "tomorrow") for key in fields}
        readings = EnergyPrices.format_readings(
            [(times[:96], today), (times[96:], tomorrow)], timezone.utc, "nl", adjustment, wanted
        )
        return [
            [readings[f"studio-energy-prices|{day}_{field}"]["value"] for field in fields]
            for day in ("today", "tomorrow")
        ]

    def test_vat_on_market_price_and_net_tax(self):
        self.assertEqual(price_tariff({}), (0, 1, False))
        self.assertEqual(price_tariff({"energyVatPercent": 0}), (0, 1, True))
        self.assertEqual(price_tariff({"supplierSurchargeCtPerKwh": 2, "energyTaxCtPerKwh": 11.08}),
                         (13.08, 1.21, True))
        offset, factor, consumer = price_tariff({
            "supplierSurchargeCtPerKwh": 2, "energyTaxCtPerKwh": 9.161,
            "energyVatPercent": 21, "energyTaxExcludesVat": True,
        })
        start = datetime(2026, 11, 29, tzinfo=timezone.utc)
        wanted = {f"today_{key}": f"today_{key}" for key in ("title", "high", "current")}
        result = EnergyPrices.format_readings(
            [([start], [14.5])], timezone.utc, "nl", offset, wanted, consumer, factor=factor, now=start
        )
        self.assertEqual(result["studio-energy-prices|today_title"]["value"], "Consumentenprijs incl. btw · ct/kWh")
        self.assertEqual(result["studio-energy-prices|today_high"]["value"], "35.6")
        self.assertEqual(result["studio-energy-prices|today_current"]["value"], "00:00 · 30,6 ct/kWh")

    def test_scales_each_day_with_headroom_after_charges(self):
        today, tomorrow = self.readings([4, 21] + [None] * 94, [400, 800] + [None] * 94,
                                        adjustment=13.08)
        self.assertEqual(today[:4], ["12.1", "21.1", "30.1", "39.1"])
        self.assertEqual(tomorrow[:4], ["408.1", "544.7", "681.4", "818.1"])
        self.assertEqual(today[4][0], ALPHABET[0])
        self.assertEqual(tomorrow[4][0], ALPHABET[0])
        self.assertEqual(today[4][1:4], ALPHABET[12] + ALPHABET[51] + ".")
        self.assertEqual(tomorrow[4][1:4], ALPHABET[1] + ALPHABET[62] + ".")

    def test_one_day_then_tomorrow_and_negative_baseline(self):
        today, tomorrow = self.readings([-20, -9] + [None] * 94, [None] * 96)
        self.assertEqual(today[:4], ["-25", "-18", "-11", "-4"])
        self.assertEqual(today[4][0], ALPHABET[-1])
        self.assertEqual(tomorrow, [None] * 5)
        published_today, published_tomorrow = self.readings([-20, -9] + [None] * 94, [36] + [None] * 95)
        self.assertEqual(published_today, today)
        self.assertEqual(published_tomorrow[:4], ["31", "34.3", "37.7", "41"])

    def test_marker_follows_elapsed_minutes_on_the_day_with_a_repeated_hour(self):
        zone = ZoneInfo("Europe/Amsterdam")
        start = datetime(2026, 10, 24, 22, tzinfo=timezone.utc)
        times = [start + timedelta(minutes=15 * slot) for slot in range(100)]
        prices = [None] * len(times)
        prices[12], prices[13], prices[16] = 12.4, 35, -21
        wanted = {f"{day}_{key}": f"{day}_{key}" for day in ("today", "tomorrow")
                  for key in ("position", "current")}

        def values(minute):
            now = start + timedelta(minutes=minute)
            days = [(times, prices), ([start + timedelta(hours=25)], [40])]
            result = EnergyPrices.format_readings(days, zone, "nl", 1.2, wanted, now=now)
            self.assertNotIn("studio-energy-prices|tomorrow_position", result)
            return tuple(result[f"studio-energy-prices|today_{key}"]["value"] for key in ("position", "current"))

        self.assertEqual(values(192), ("128", "02:12 · 13,6 ct/kWh"))
        self.assertEqual(values(194), ("129", "02:14 · 13,6 ct/kWh"))
        self.assertEqual(values(195), ("130", "02:15 · 36,2 ct/kWh"))
        self.assertEqual(values(210), ("140", "02:30 · —"))
        self.assertEqual(values(240), ("160", "03:00 · -19,8 ct/kWh"))

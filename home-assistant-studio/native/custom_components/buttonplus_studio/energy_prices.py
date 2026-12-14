"""Quarter-hour market prices from the configured EnergyZero integration."""

import asyncio
from collections import defaultdict
from datetime import datetime, time, timedelta, timezone
import math
from time import monotonic
from zoneinfo import ZoneInfo
from urllib.parse import unquote

from homeassistant.exceptions import HomeAssistantError

PRICE_DEVICE = "studio-energy-prices"
PRICE_FIELDS = ("supplierSurchargeCtPerKwh", "energyTaxCtPerKwh", "energyVatPercent", "energyTaxExcludesVat")
DEFAULT_VAT_PERCENT = 21
PRICE_TITLES = {
    "nl": ("Marktprijs excl. btw", "Consumentenprijs incl. btw"),
    "en": ("Market price excl. VAT", "Consumer price incl. VAT"),
    "fr": ("Prix du marché HT", "Prix consommateur TTC"),
}
ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-"
MONTHS = {
    "nl": "januari februari maart april mei juni juli augustus september oktober november december",
    "en": "January February March April May June July August September October November December",
    "fr": "janvier février mars avril mai juin juillet août septembre octobre novembre décembre",
}
UNAVAILABLE = {"nl": "Prijzen nog niet beschikbaar", "en": "Prices not yet available",
               "fr": "Prix encore indisponibles"}


def is_price_source(source):
    return isinstance(source, str) and source.startswith(PRICE_DEVICE + "|")


def is_price_clock_source(source):
    return is_price_source(source) and source.split("|", 1)[1].split("@", 1)[0] in ("today_position", "today_current")


def price_template_id(source):
    if is_price_source(source) and "@template:" in source:
        return unquote(source.split("@template:", 1)[1]) or None
    return None


def tariffs(template):
    return tuple(template.get(field) for field in PRICE_FIELDS)


def valid_amount(amount):
    return (type(amount) in (int, float) and abs(amount) < 2**53
            and math.isfinite(amount))


def price_tariff(template):
    surcharge, tax, vat, tax_excludes_vat = tariffs(template)
    has_vat = valid_amount(vat) and 0 <= vat <= 100
    if not (has_vat or valid_amount(surcharge) or valid_amount(tax)):
        return 0, 1, False
    factor = 1 + (vat if has_vat else DEFAULT_VAT_PERCENT) / 100
    surcharge = surcharge if valid_amount(surcharge) else 0
    tax = tax if valid_amount(tax) else 0
    return surcharge + tax * (factor if tax_excludes_vat is True else 1), factor, True


class EnergyPrices:
    def __init__(self, hass):
        self.hass = hass
        self.lock = asyncio.Lock()
        self.cache = {}

    async def collect(self, start, end):
        service = self.hass.services
        entries = self.hass.config_entries.async_loaded_entries("energyzero")
        if len(entries) != 1 or not service.has_service("energyzero", "get_energy_prices"):
            return {}
        try:
            async with asyncio.timeout(8):
                result = await service.async_call(
                    "energyzero", "get_energy_prices",
                    {"config_entry": entries[0].entry_id, "incl_vat": False,
                     "interval": "quarter", "start": start.isoformat(),
                     "end": (end - timedelta(seconds=1)).isoformat()},
                    blocking=True, return_response=True,
                )
        except (HomeAssistantError, OSError, TimeoutError):
            return {}
        values = {}
        for row in (result or {}).get("prices", []):
            try:
                value = float(row["price"])
                timestamp = datetime.fromisoformat(str(row["timestamp"]))
            except (KeyError, TypeError, ValueError):
                continue
            if timestamp.tzinfo is not None and math.isfinite(value):
                values[timestamp.timestamp()] = value * 100
        return values

    async def readings(self, sources, get_template=None):
        price_groups = defaultdict(dict)
        for source in sources:
            if not is_price_source(source):
                continue
            identifier = source.split("|", 1)[1]
            field, separator, offset = identifier.partition("@")
            template_id = price_template_id(source)
            if template_id:
                template = get_template(template_id) if get_template else None
                if template is None:
                    continue
                adjustment, factor, consumer_price = price_tariff(template)
            else:
                raw_offset, configured, raw_factor = offset.partition("~")
                try:
                    adjustment = float(raw_offset) if separator else 0
                    factor = float(raw_factor) if configured else 1
                except ValueError:
                    continue
                consumer_price = adjustment != 0 or bool(configured)
            if valid_amount(adjustment) and 1 <= factor <= 2:
                price_groups[(adjustment, factor, consumer_price, offset)][field] = identifier
        if not price_groups:
            return {}
        zone = ZoneInfo(self.hass.config.time_zone)
        now = datetime.now(zone)
        today = now.date()
        language = (self.hass.config.language or "en").split("-")[0]
        if language not in MONTHS:
            language = "en"
        boundaries = [datetime.combine(today + timedelta(days=index), time.min, zone)
                      .astimezone(timezone.utc) for index in range(3)]
        days = []
        async with self.lock:
            self.cache = {start: item for start, item in self.cache.items() if start in boundaries[:2]}
            for start, end in zip(boundaries, boundaries[1:]):
                checked, values = self.cache.get(start, (-math.inf, {}))
                if monotonic() - checked >= 300:
                    fresh = await self.collect(start, end)
                    values = {**values, **fresh}
                    self.cache[start] = (monotonic(), values)
                quarter_count = int((end - start).total_seconds() // 900)
                times = [start + timedelta(minutes=15 * slot) for slot in range(quarter_count)]
                days.append((times, [values.get(moment.timestamp()) for moment in times]))
        data = {}
        for (adjustment, factor, consumer_price, _), fields in price_groups.items():
            data.update(self.format_readings(
                days, zone, language, adjustment, fields, consumer_price, factor=factor, now=now
            ))
        return data

    @staticmethod
    def format_readings(days, zone, language, adjustment, wanted, consumer_price=False, *, factor=1, now=None):
        def axis_label(value):
            return f"{math.floor(value * 10 + .5) / 10:.1f}".removesuffix(".0")

        data = {}
        for name, (times, market_prices) in zip(("today", "tomorrow"), days):
            prices = [None if price is None else price * factor + adjustment for price in market_prices]
            available = [price for price in prices if price is not None]
            minimum = min(available, default=0)
            maximum = max(available, default=0)
            low = minimum - 5
            high = maximum + 5
            span = high - low
            midpoint = minimum + (maximum - minimum) / 2
            step = span / 3

            def level(value):
                index = math.floor(((value - midpoint) / span + .5) * 63 + .5)
                return ALPHABET[max(0, min(63, index))]

            day = times[0].astimezone(zone).date()
            present = bool(available)
            month = MONTHS[language].split()[day.month - 1]
            label = f"{month} {day.day}" if language == "en" else f"{day.day} {month}"
            fields = {"title": PRICE_TITLES[language][consumer_price] + " · ct/kWh",
                      "date": label, "high": axis_label(high) if present else None,
                      "tick2": axis_label(low + 2 * step) if present else None,
                      "tick1": axis_label(low + step) if present else None,
                      "low": axis_label(low) if present else None,
                      "status": "\xa0" if present else UNAVAILABLE[language],
                      "bars": level(0) + "".join("." if price is None else level(price)
                                                 for price in prices) if present else None}
            fields.update({f"time{tick}": times[len(times) * tick // 4].astimezone(zone).strftime("%H:%M")
                           if present else None for tick in range(4)})
            fields["time4"] = "24:00" if present else None
            if name == "today":
                minute = math.floor((now.timestamp() - times[0].timestamp()) / 60) if now else -1
                duration = len(prices) * 15
                current = present and 0 <= minute < duration
                price = prices[minute // 15] if current else None
                price_text = axis_label(price).replace(".", "," if language in ("nl", "fr") else ".") if price is not None else None
                fields["position"] = str(math.floor(minute * 1000 / duration + .5)) if current else None
                fields["current"] = (f"{now.astimezone(zone):%H:%M} · {price_text + ' ct/kWh' if price_text is not None else '—'}"
                                     if current else "\xa0")
            for key, value in fields.items():
                if identifier := wanted.get(f"{name}_{key}"):
                    source = f"{PRICE_DEVICE}|{identifier}"
                    data[source] = {"id": identifier, "value": value, "type": "string", "units": "", "getable": True}
        return data

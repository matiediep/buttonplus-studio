"""Read weather sensor history from Home Assistant's recorder."""

import asyncio
from collections import defaultdict
from datetime import datetime, timedelta, timezone
import re

from homeassistant.components.recorder import get_instance
from homeassistant.components.recorder.history import get_significant_states

from .catalogue import numeric, source_parts

HISTORY_PREFIX = "studio-weather-history:"
_HOUR = timedelta(hours=1)
_WINDOW = 24 * _HOUR
_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz"
_METRICS = {"measure_temperature": "temperature", "measure_wind_strength": "wind_speed"}
_FIELDS = {"series", "min", "max"}


def is_history_source(source):
    return isinstance(source, str) and source.startswith(HISTORY_PREFIX)


def summarize(measurements, now):
    start = now - _WINDOW
    hours = [[] for _ in range(24)]
    for at, value in measurements:
        if value is not None and start <= at <= now:
            hours[min(23, (at - start) // _HOUR)].append(value)
    values = [sum(hour) / len(hour) if hour else None for hour in hours]
    present = [value for value in values if value is not None]
    low, high = (min(present), max(present)) if present else (None, None)
    series = "".join("-" if value is None else _ALPHABET[
        18 if low == high else 1 + int((value - low) / (high - low) * 34 + 0.5)
    ] for value in values)
    return {"series": series, "min": low, "max": high}


class WeatherHistory:
    def __init__(self, hass, devices):
        self.hass = hass
        self.devices = devices
        self.cache = {}
        self.lock = asyncio.Lock()

    def fields(self, sources):
        for source in sources:
            if not is_history_source(source) or len(source) > 258:
                continue
            device, _, identifier = source.partition("|")
            field, _, capability = identifier.partition("~")
            if field not in _FIELDS or not re.fullmatch(r"measure_(?:temperature|wind_strength)\.(?:sensor|weather)\.[a-z0-9_]+", capability):
                continue
            original = device[len(HISTORY_PREFIX):] + "|" + capability
            parts = source_parts(original)
            if parts and self.devices.reading(original)[1].get("getable"):
                yield source, device, identifier, field, (parts[2], capability.partition(".")[0])

    async def readings(self, sources):
        fields = list(self.fields(sources))
        if not fields:
            return {}
        now = datetime.now(timezone.utc)
        async with self.lock:
            missing = {metric for *_, metric in fields if metric not in self.cache or self.cache[metric][0] <= now}
            if missing:
                hist = {}
                if "recorder" in self.hass.config.components:
                    try:
                        hist = await get_instance(self.hass).async_add_executor_job(
                            get_significant_states, self.hass, now - _WINDOW, now,
                            sorted({entity for entity, _ in missing}), None, False, False,
                        )
                    except Exception:  # Recorder may be stopping or its database may be unavailable.
                        pass
                for entity, kind in missing:
                    records = hist.get(entity, ())
                    attribute = _METRICS[kind] if entity.startswith("weather.") else None
                    values = ((row.last_updated, numeric(row.attributes.get(attribute) if attribute else row.state)) for row in records)
                    self.cache[(entity, kind)] = (now + timedelta(minutes=5), summarize(values, now))
            readings = {source: {"id": identifier, "getable": True, "type": "string" if field == "series" else "number",
                                 "value": self.cache[metric][1][field]}
                        for source, _, identifier, field, metric in fields}
            while len(self.cache) > 128:
                self.cache.pop(next(iter(self.cache)))
        return readings

    async def catalogue(self, sources):
        devices = defaultdict(list)
        for source, capability in (await self.readings(sources)).items():
            devices[source.partition("|")[0]].append(capability)
        return [{"id": device, "capabilities": capabilities} for device, capabilities in devices.items()]

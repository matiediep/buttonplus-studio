"""Internet weather sources for the native Studio controller."""
import asyncio
from datetime import datetime, timezone
import json
import math
import re
from zoneinfo import ZoneInfo

from aiohttp import ClientError, ClientTimeout
from homeassistant.helpers.aiohttp_client import async_get_clientsession

PROVIDERS = {"open-meteo": "Open-Meteo", "buienradar-gps": "Buienradar GPS"}
DAYS = ("today", "tomorrow", "day_after_tomorrow", "day4", "day5")
HOURS = ("09", "15", "21")
CONDITIONS = {0: "zonnig", 1: "lichtbewolkt", 2: "halfbewolkt", 3: "zwaarbewolkt",
              45: "mist", 48: "mist", **dict.fromkeys((51, 53, 55, 56, 57), "motregen"),
              **dict.fromkeys((61, 63, 65, 66, 67), "regen"), **dict.fromkeys((71, 73, 75, 77, 85, 86), "sneeuw"),
              **dict.fromkeys((80, 81, 82), "buien"), **dict.fromkeys((95, 96, 99), "bliksem")}
MAX_BYTES = 512 * 1024
FORECAST = {"forecast_days": "7", "wind_speed_unit": "kmh",
            "current": "temperature_2m,weather_code,relative_humidity_2m,shortwave_radiation",
            "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,wind_speed_10m_max,precipitation_sum",
            "hourly": "temperature_2m,weather_code,precipitation_probability"}


def numeric(value):
    return value if type(value) in (int, float) and math.isfinite(value) else None


def at(data, key, index):
    values = data.get(key)
    return numeric(values[index]) if isinstance(values, list) and 0 <= index < len(values) else None


def capability(key, value, unit="", kind="number"):
    return {"id": key, "title": key, "value": value, "type": kind, "units": unit,
            "getable": True, "setable": False}


def place(raw, provider="open-meteo"):
    if not isinstance(raw, dict) or provider not in PROVIDERS:
        raise ValueError("Choose a valid weather provider and place.")
    lat, lon = numeric(raw.get("latitude")), numeric(raw.get("longitude"))
    name = str(raw.get("name") or "").strip()
    if lat is None or lon is None or abs(lat) > 90 or abs(lon) > 180 or not name or len(name) > 100 or re.search(r"[\x00-\x1f|]", name):
        raise ValueError("Choose a valid place.")
    zone = str(raw.get("timeZone") or raw.get("timezone") or "UTC")
    try:
        ZoneInfo(zone)
    except (KeyError, ValueError) as error:
        raise ValueError("Invalid weather time zone.") from error
    lat, lon = round(lat, 4), round(lon, 4)
    coordinates = ",".join(f"{coordinate or 0:.4f}".rstrip("0").rstrip(".") for coordinate in (lat, lon))
    return {"id": f"studio-{provider}:{coordinates}", "provider": provider, "name": name,
            "latitude": lat, "longitude": lon, "timeZone": zone, "country": str(raw.get("country") or "")[:80],
            "region": str(raw.get("region") or raw.get("admin1") or "")[:100]}


def forecast_caps(data, today):
    daily, hourly, current = (data.get(key) or {} for key in ("daily", "hourly", "current"))
    dates = daily.get("time", [])
    offset = dates.index(today) if today in dates else -1
    fresh = str(current.get("time", "")).startswith(today)
    values = [capability("timestamp", today if offset >= 0 else None, kind="string"),
              capability("current_temp", numeric(current.get("temperature_2m")) if fresh else None, "°C"),
              capability("image", CONDITIONS.get(current.get("weather_code"), "unknown") if fresh else "unknown", kind="string"),
              capability("humidity", numeric(current.get("relative_humidity_2m")) if fresh else None, "%"),
              capability("gr_sun", numeric(current.get("shortwave_radiation")) if fresh else None, "W/m²")]
    ranges = []
    for index, day in enumerate(DAYS):
        row = offset + index if offset >= 0 else -1
        speed = at(daily, "wind_speed_10m_max", row)
        beaufort = sum(speed / 3.6 >= mark for mark in (0.3, 1.6, 3.4, 5.5, 8, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7)) if speed is not None and speed >= 0 else None
        low, high = at(daily, "temperature_2m_min", row), at(daily, "temperature_2m_max", row)
        ranges.append((low, high) if low is not None and high is not None and low <= high else None)
        prefix = "expected_" + day + "_"
        values.extend([capability(prefix + "image", CONDITIONS.get(at(daily, "weather_code", row), "unknown"), kind="string"),
                       capability(prefix + "min_temp", low, "°C"), capability(prefix + "max_temp", high, "°C"),
                       capability(prefix + "precipitation", at(daily, "precipitation_probability_max", row), "%"),
                       capability(prefix + "uv_index", at(daily, "uv_index_max", row)),
                       capability(prefix + "wind_force", beaufort, "Bft"),
                       capability(prefix + "precipitation_amount", at(daily, "precipitation_sum", row), "mm")])
    valid_ranges = [item for item in ranges if item is not None]
    if valid_ranges:
        start = 5 * math.floor(min(item[0] for item in valid_ranges) / 5)
        end = max(start + 10, 5 * math.ceil(max(item[1] for item in valid_ranges) / 5))
        scale = (start, (start + end) / 2, end)
    else:
        scale = (None, None, None)
    values.extend(capability("range_" + key, bound, "°C") for key, bound in zip(("low", "middle", "high"), scale))
    for index, daily_range in enumerate(ranges):
        span = "r" + "".join(f"{math.floor((n-start)*1000/(end-start)+.5):04d}" for n in daily_range) if daily_range else None
        values.append(capability(f"range_chart_{index}", span, kind="string"))
    times = hourly.get("time", [])
    for hour in HOURS:
        stamp = f"{today}T{hour}:00"
        row = times.index(stamp) if stamp in times else -1
        prefix = "daypart_" + hour + "_"
        values.extend([capability(prefix + "image", CONDITIONS.get(at(hourly, "weather_code", row), "unknown"), kind="string"),
                       capability(prefix + "temp", at(hourly, "temperature_2m", row), "°C"),
                       capability(prefix + "rain", at(hourly, "precipitation_probability", row), "%")])
    return values


def gps_points(data, now):
    lines = data.strip().splitlines()
    zone = ZoneInfo("Europe/Amsterdam")
    fmt = lambda seconds: datetime.fromtimestamp(seconds, zone).strftime("%H:%M")
    minute = math.floor(now / 60) * 60
    first = lines[0][-5:] if lines else ""
    anchor = next((minute + minute_offset * 60 for minute_offset in range(-5, 11)
                   if fmt(minute + minute_offset * 60) == first), None)
    if anchor is None or len(lines) > 26:
        raise ValueError("Buienradar forecast is out of date.")
    points = []
    for index, line in enumerate(lines):
        row = re.fullmatch(r"([0-9]{3})\|([0-2][0-9]:[0-5][0-9])", line)
        seconds = anchor + index * 300
        if row is None or int(row[1]) > 255 or row[2] != fmt(seconds):
            raise ValueError("Invalid Buienradar forecast row.")
        code = int(row[1])
        points.append((seconds, 10 ** ((code - 109) / 32) if code else 0))
    return points


def radar_caps(points, now, zone):
    start = math.floor(now / 300) * 300
    fmt = lambda seconds: datetime.fromtimestamp(seconds, zone).strftime("%H:%M")
    samples = {math.floor(seconds / 300) * 300: rate for seconds, rate in points}
    rates = [samples.get(start + 300 * i) for i in range(24)]
    highest = max((rate for rate in rates if rate is not None), default=0)
    maximum = next((n for n in (1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 10000, 100000) if n >= highest), math.ceil(highest))
    alphabet = "0123456789abcdefghijklmnopqrstuvwxyz"
    series = "".join("-" if rate is None else alphabet[max(1, math.floor(rate / maximum * 35 + .5))] if rate else "0" for rate in rates)
    present = any(rate is not None for rate in rates)
    wet = next((seconds for seconds, rate in points if now - 300 <= seconds <= now + 7200 and rate >= .1), None)
    totals = []
    for minutes in (30, 60, 120):
        end = now + minutes * 60
        period = [(seconds, rate) for seconds, rate in points if now <= seconds <= end]
        expected = minutes // 5
        complete = len(period) >= expected and period[-1][0] >= end - 300
        totals.append(sum(rate for _, rate in period[:expected]) / 12 if complete else None)
    status = ("rain" if wet <= now else "soon") if wet is not None else "dry" if totals[0] is not None else None
    values = [capability("wet", status, kind="string"), capability("minutes", max(0, math.ceil((wet - now) / 60)) if wet is not None else None, "min"),
              capability("next_rain", fmt(wet) if wet is not None else None, kind="string"),
              capability("next_shower", f"{math.ceil((wet - now) / 60)} min · {fmt(wet)}" if status == "soon" else "\u00a0", kind="string"),
              capability("until", fmt(points[-1][0]) if points else None, kind="string"),
              capability("chart_series", series, kind="string"), capability("chart_max", maximum if present else None, "mm/h"),
              capability("chart_mid", maximum / 2 if present else None, "mm/h")]
    values.extend(capability(f"chart_time_{n}", fmt(start + n * 60), kind="string") for n in (0, 30, 60, 90, 120))
    values.extend(capability(f"sum_{n}", total, "mm") for n, total in zip((30, 60, 120), totals))
    for i in range(8):
        band = rates[i*3:i*3+3]
        values.append(capability(f"band_{i}", max(band) if all(rate is not None for rate in band) else None, "mm/h"))
    return values


class InternetWeather:
    def __init__(self, hass, places):
        self.hass = hass
        self.places = places
        self.cache = {}
        self.pending = {}

    @staticmethod
    def is_source(source):
        return isinstance(source, str) and source.startswith(tuple(f"studio-{provider}:" for provider in PROVIDERS))

    async def request(self, url, params):
        session = async_get_clientsession(self.hass)
        async with session.get(url, params=params, timeout=ClientTimeout(total=8), allow_redirects=False) as response:
            if response.status != 200:
                raise ValueError("Weather data is temporarily unavailable.")
            body = bytearray()
            async for chunk in response.content.iter_chunked(16384):
                body.extend(chunk)
                if len(body) > MAX_BYTES:
                    raise ValueError("Weather response is too large.")
            return body.decode()

    async def home_location(self):
        config = self.hass.config
        lat, lon, zone = numeric(config.latitude), numeric(config.longitude), str(config.time_zone or "UTC")
        if lat is None or lon is None or abs(lat) > 90 or abs(lon) > 180 or (lat == 0 and lon == 0):
            return None
        radar = zone == "Europe/Amsterdam" and 50.7 <= lat <= 53.6 and 3.2 <= lon <= 7.3
        name = None
        if radar:
            try:
                data = json.loads(await self.request("https://api.pdok.nl/bzk/locatieserver/search/v3_1/reverse", {
                    "lat": f"{lat:.3f}", "lon": f"{lon:.3f}", "type": "woonplaats",
                    "fl": "woonplaatsnaam", "rows": "1",
                }))
                docs = data.get("response", {}).get("docs", [])
                name = docs[0].get("woonplaatsnaam") if docs else None
            except (ClientError, TimeoutError, ValueError, TypeError, AttributeError):
                pass
        if not name:
            name = config.location_name
        return {"latitude": lat, "longitude": lon, "timeZone": zone, "name": name, "radar": radar}

    async def search(self, query, provider):
        name = query.strip() if isinstance(query, str) else ""
        if not 2 <= len(name) <= 80 or provider not in PROVIDERS:
            raise ValueError("Enter at least two letters of a place name.")
        try:
            data = json.loads(await self.request("https://geocoding-api.open-meteo.com/v1/search",
                                                 {"name": name, "count": "10", "language": "en", "format": "json"}))
        except (ClientError, TimeoutError) as error:
            raise ValueError("Weather search is temporarily unavailable.") from error
        results = []
        for item in data.get("results", [])[:10]:
            try:
                results.append(place(item, provider))
            except ValueError:
                continue
        return results

    async def refresh(self, location, strict=False):
        ident = location["id"]
        now = datetime.now(timezone.utc).timestamp()
        cached = self.cache.get(ident, {})
        if now < cached.get("retry", 0) and (not strict or not cached.get("error")):
            return
        if ident not in self.pending:
            self.pending[ident] = self.hass.async_create_task(self.fetch(location, now, cached))
        await asyncio.shield(self.pending[ident])
        if strict and (error := self.cache.get(ident, {}).get("error")):
            raise ValueError(error)

    async def fetch(self, location, now, cached):
        ident, provider = location["id"], location["provider"]
        lat, lon = location["latitude"], location["longitude"]
        try:
            if provider == "open-meteo":
                data = json.loads(await self.request("https://api.open-meteo.com/v1/forecast", {
                    **FORECAST, "latitude": str(lat), "longitude": str(lon), "timezone": location["timeZone"]}))
                today = datetime.fromtimestamp(now, ZoneInfo(location["timeZone"])).date().isoformat()
                if today not in data.get("daily", {}).get("time", []):
                    raise ValueError("No forecast available for this place.")
            else:
                text = await self.request("https://gadgets.buienradar.nl/data/raintext/", {"lat": f"{lat:.2f}", "lon": f"{lon:.2f}"})
                data = gps_points(text, now)
            self.cache[ident] = {"data": data, "at": now, "retry": now + (900 if provider == "open-meteo" else 300)}
        except (ClientError, TimeoutError, ValueError, TypeError, AttributeError):
            self.cache[ident] = {**cached, "retry": now + 60, "error": "Weather data is temporarily unavailable."}
        finally:
            self.pending.pop(ident, None)
        for key in tuple(self.cache):
            if len(self.cache) <= 24:
                break
            if key not in {ident, *(item["id"] for item in self.places())}:
                self.cache.pop(key)

    def device(self, location):
        cached = self.cache.get(location["id"], {})
        now = datetime.now(timezone.utc).timestamp()
        provider = location["provider"]
        daily = provider == "open-meteo"
        data = cached.get("data") if now - cached.get("at", 0) < (7200 if daily else 900) else None
        zone = ZoneInfo(location["timeZone"])
        values = forecast_caps(data or {}, datetime.fromtimestamp(now, zone).date().isoformat()) if daily else radar_caps(data or [], now, zone)
        return {"id": location["id"], "name": location["name"], "driverId": provider + ":forecast", "zone": None,
                "weather": {"provider": PROVIDERS[provider], "place": location, "error": cached.get("error")}, "capabilities": values}

    async def devices(self, sources=None):
        ids = None if sources is None else {s.split("|", 1)[0] for s in sources if self.is_source(s)}
        places = [item for item in self.places() if ids is None or item["id"] in ids]
        await asyncio.gather(*(self.refresh(item) for item in places))
        return [self.device(item) for item in places]

    def readings(self, sources):
        ids = {s.split("|", 1)[0] for s in sources if self.is_source(s)}
        devices = [self.device(item) for item in self.places() if item["id"] in ids]
        return {device["id"] + "|" + cap["id"]: cap for device in devices for cap in device["capabilities"]}

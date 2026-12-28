"""Format Home Assistant readings for compiled Studio bindings."""
from decimal import Decimal, ROUND_HALF_UP
from datetime import date, datetime, timedelta, timezone
import json
from urllib.parse import unquote
import math
import re
import unicodedata
from zoneinfo import ZoneInfo

from .catalogue import numeric
from .waste_schedule import is_waste_source

EMPTY = "—"
COMPACT_METERS = {"temperature-track", "target-marker", "shade-position", "track-progress"}
INVALID_KEY = re.compile(r"[\x00-\x1f\x7f\ud800-\udfff]")


CLOCK_SOURCES = frozenset("studio-system|" + name for name in (
    "time", "date", "date-short", "date-named", "date-weekday",
    "date-day", "date-month", "date-year", "date-line-compact", "date-line-full",
    "date-line-short-month", "date-line-long-month", "time-line-24", "time-line-compact",
))
CLOCK_MONTHS = {
    "en": ("January February March April May June July August September October November December",
           "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec"),
    "nl": ("januari februari maart april mei juni juli augustus september oktober november december",
           "jan. feb. mrt. apr. mei jun. jul. aug. sep. okt. nov. dec."),
    "fr": ("janvier février mars avril mai juin juillet août septembre octobre novembre décembre",
           "janv. févr. mars avr. mai juin juil. août sept. oct. nov. déc."),
}


def clock_reading(source, settings, now=None):
    """Provide the shared Studio clock sources for panels managed by Home Assistant."""
    zone = ZoneInfo(settings["timeZone"])
    local = now.astimezone(zone) if now is not None else datetime.now(zone)
    language = settings.get("langCode", "en").replace("_", "-").split("-")[0].lower()
    language = language if language in CLOCK_MONTHS else "en"
    day, month, year = local.day, local.month, local.year
    long_month, short_month = (months.split()[month - 1] for months in CLOCK_MONTHS[language])
    weekday = weather_day(local.date().isoformat(), 0, "long", language)
    key = source.partition("|")[2]

    if key == "date":
        day_text = f"{day:02d}" if settings.get("dateFormat") == "2-digit" else str(day)
        year_text = f"{year % 100:02d}" if settings.get("yearFormat") == "2-digit" else str(year)
        month_format = settings.get("monthFormat", "short")
        if month_format in {"numeric", "2-digit"}:
            month_text = f"{month:02d}" if month_format == "2-digit" else str(month)
            if language == "en":
                value = f"{month_text}/{day_text}/{year_text}"
            elif language == "nl":
                value = f"{day_text}-{month_text}-{year_text}"
            else:
                value = f"{day_text}/{month_text}/{year_text}"
        else:
            month_text = long_month if month_format == "long" else short_month
            value = (f"{month_text} {day_text}, {year_text}" if language == "en"
                     else f"{day_text} {month_text} {year_text}")
        weekday_format = settings.get("weekdayFormat", "none")
        if weekday_format in {"long", "short"}:
            label = weekday if weekday_format == "long" else weekday[:3]
            value = f"{label}{', ' if language == 'en' else ' '}{value}"
    else:
        value = {
            "time": local.strftime("%I:%M %p" if settings.get("timeFormat") == "T12" else "%H:%M"),
            "time-line-24": f"{local.hour:02d}:{local.minute:02d}",
            "time-line-compact": f"{local.hour}:{local.minute:02d}",
            "date-short": (f"{month:02d}/{day:02d}/{year % 100:02d}" if language == "en"
                           else f"{day:02d}{'-' if language == 'nl' else '/'}"
                                f"{month:02d}{'-' if language == 'nl' else '/'}{year % 100:02d}"),
            "date-named": f"{long_month} {day}" if language == "en" else f"{day} {long_month}",
            "date-weekday": weekday,
            "date-day": str(day),
            "date-month": long_month,
            "date-year": str(year),
            "date-line-compact": f"{day:02d}-{month:02d}",
            "date-line-full": f"{day:02d}-{month:02d}-{year}",
            "date-line-short-month": f"{day:02d}-{short_month.rstrip('.').upper()}",
            "date-line-long-month": f"{day} {long_month.capitalize()}",
        }[key]
    return {"type": "string", "value": value}


def icon_key(value):
    if isinstance(value, bool):
        return str(value).lower()
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    key = unicodedata.normalize("NFC", str(value)) if value is not None else ""
    return "" if INVALID_KEY.search(key) or len(key.encode()) > 48 else key


def duration(capability):
    value = number(capability.get("value"))
    unit = str(capability.get("units") or "").lower().strip()
    return value * {"ms": .001, "min": 60, "h": 3600}.get(unit, 1) if value is not None and value >= 0 else None


def number(value):
    return numeric(value) if type(value) in (int, float) else None


ENERGY_FORMATS = {"grid-positive", "grid-negative", "solar-today", "battery-percent", "battery-positive", "battery-negative", "car-charge-power", "energy-flow-power"}


SOLAR_FACTORS = {
    "power": {"w": 1, "kw": 1000, "mw": 1_000_000},
    "today": {"wh": 0.001, "kwh": 1, "mwh": 1000},
}


def solar_source(source):
    if not isinstance(source, str) or len(source) > 4000 or not source.startswith("studio-solar|"):
        return None
    kind, _, encoded = source.split("|", 1)[1].partition(":")
    if kind not in SOLAR_FACTORS:
        return None
    try:
        sources = json.loads(unquote(encoded))
    except (TypeError, ValueError):
        return None
    if not isinstance(sources, list) or not 1 <= len(sources) <= 4 or not all(
        isinstance(item, str) and re.fullmatch(r"[^|]{1,128}\|[^|]{1,128}", item)
        and not item.startswith("studio-solar|") for item in sources
    ) or len(set(sources)) != len(sources):
        return None
    return kind, sources


def solar_reading(spec, read):
    kind, sources = spec
    unit = "W" if kind == "power" else "kWh"
    total = 0.0
    for source in sources:
        capability = read(source)
        value = number(capability.get("value"))
        factor = SOLAR_FACTORS[kind].get((capability.get("units") or "").lower())
        if value is None or not factor:
            return {"type": "number", "units": unit, "value": None}
        total += max(0, value * factor)
    return {"type": "number", "units": unit, "value": total if math.isfinite(total) else None}


ENERGY_FLOW_DEVICE = "studio-energy-flow"
OPTIONAL_POSITIVE_POWER, CHARGER_STATE, CHARGER_FEEDBACK = 2, 3, 4


def energy_flow_source(source):
    if not isinstance(source, str) or len(source) > 4000 or not source.startswith(ENERGY_FLOW_DEVICE + "|"):
        return None
    kind, _, encoded = source.split("|", 1)[1].partition(":")
    if kind not in {"power", "direction", "house", "charger-direction"}:
        return None
    try:
        terms = json.loads(unquote(encoded))
    except (TypeError, ValueError):
        return None
    if terms is not None and (not isinstance(terms, list) or not 1 <= len(terms) <= (9 if kind == "house" else 8) or not all(
        isinstance(term, list) and len(term) == 3 and isinstance(term[0], str)
        and re.fullmatch(r"[^|]{1,128}\|[^|]{1,128}", term[0])
        and term[0].split("|", 1)[0] not in {"studio-solar", ENERGY_FLOW_DEVICE}
        and type(term[1]) is int and term[1] in (-1, 1)
        and type(term[2]) is int and (term[2] in (0, 1) or kind == "house" and term[2] == OPTIONAL_POSITIVE_POWER
                                         or kind == "charger-direction" and term[2] in (CHARGER_STATE, CHARGER_FEEDBACK))
        for term in terms
    )):
        return None
    return kind, terms


def cover_state_source(source):
    if not isinstance(source, str) or len(source) > 4000 or not source.startswith("studio-cover|"):
        return None
    try:
        refs = json.loads(unquote(source.partition("|")[2]))
    except (TypeError, ValueError):
        return None
    if (not isinstance(refs, list) or len(refs) not in (3, 4) or not isinstance(refs[0], str)
        or len(refs) == 4 and refs[3] is not False
        or any(ref is not None and (not isinstance(ref, str) or not re.fullmatch(
            r"(?!studio-cover\|)[^|]+\|[^|]+", ref)) for ref in refs[:3])):
        return None
    return refs


def cover_state_reading(refs, read):
    """Match Studio’s open tolerance while retaining the exact position reading."""
    motion, position, closed = [read(ref).get("value") if ref else None for ref in refs[:3]]
    closed_at_zero = len(refs) < 4 or refs[3]
    if motion in ("opening", "closing"):
        state = motion
    elif (level := number(position)) is not None:
        percent = max(0, min(100, math.floor((100 - level if closed_at_zero else level) + .5)))
        state = "open" if percent <= 2 else "closed" if percent == 100 else "partial"
    elif closed is True or motion == "closed":
        state = "closed"
    elif closed is False or motion == "open":
        state = "open"
    else:
        state = {"up": "opening", "down": "closing", "idle": "idle"}.get(motion, "unknown")
    return {"type": "string", "value": state}


def derived_sources(source):
    if spec := energy_flow_source(source):
        return [term[0] for term in spec[1] or []]
    if spec := solar_source(source):
        return spec[1]
    if refs := cover_state_source(source):
        return [ref for ref in refs[:3] if ref]
    return [source] if source else []


def energy_flow_reading(spec, read):
    kind, terms = spec
    watts = 0.0 if terms is not None else math.nan
    charging = None
    for source, sign, mode in terms or []:
        cap = read(source)
        value = cap.get("value")
        if mode in (CHARGER_STATE, CHARGER_FEEDBACK):
            if mode == CHARGER_STATE and isinstance(value, str) and value.startswith("plugged_"):
                charging = value == "plugged_in_charging"
            if mode == CHARGER_FEEDBACK and isinstance(value, bool):
                charging = value
            continue
        value = number(value)
        factor = SOLAR_FACTORS["power"].get(str(cap.get("units") or "").strip().lower())
        if value is None or not factor:
            if mode != OPTIONAL_POSITIVE_POWER:
                watts = math.nan
            continue
        power = value * factor
        watts += sign * (max(0, power) if mode else power)
    if kind == "charger-direction":
        active = charging if charging is not None else math.isfinite(watts) and watts >= 1
        value = "in" if active else "idle"
    elif not math.isfinite(watts) or kind == "house" and watts < -1:
        value = None
    elif kind == "direction":
        value = "in" if watts >= 1 else "out" if watts <= -1 else "idle"
    else:
        value = max(0, watts) if kind == "house" else abs(watts)
    directional = kind in {"direction", "charger-direction"}
    return {"value": value, "type": "string" if directional else "number",
            "units": "" if directional else "W", "getable": True}


BATTERY_DEVICE = "studio-battery"
BATTERY_SOURCES = {f"{BATTERY_DEVICE}|{key}": key for key in ("charge", "discharge", "level")}


def battery_inputs(entries):
    groups = []
    for entry in entries:
        if entry.get("type") != "battery":
            continue
        config = entry.get("power_config") or {}
        if config.get("stat_rate_from") and config.get("stat_rate_to"):
            charge = (config["stat_rate_to"], 1)
            discharge = (config["stat_rate_from"], 1)
        elif inverted := config.get("stat_rate_inverted"):
            charge, discharge = (inverted, 1), (inverted, -1)
        else:
            direct = config.get("stat_rate") or entry.get("stat_rate")
            charge, discharge = (direct, -1), (direct, 1)
        groups.append((charge, discharge, entry.get("stat_soc"), entry.get("capacity")))
    return groups


def battery_readings(groups, read):
    def summed(index):
        if not groups:
            return None
        total = 0.0
        seen = set()
        for group in groups:
            entity, sign = group[index]
            if not entity:
                return None
            if (entity, sign) in seen:
                continue
            seen.add((entity, sign))
            cap = read(entity)
            value = number(cap.get("value"))
            factor = SOLAR_FACTORS["power"].get(str(cap.get("units") or "").lower())
            if value is None or not factor:
                return None
            total += max(0, sign * value * factor)
        return total if math.isfinite(total) else None

    def percentage():
        samples = []
        for _, _, entity, capacity in groups:
            cap = read(entity) if entity else {}
            value = number(cap.get("value"))
            if value is None or not 0 <= value <= 100 or str(cap.get("units") or "").strip() != "%":
                return None
            weight = number(capacity)
            if len(groups) > 1 and (weight is None or weight <= 0):
                return None
            samples.append((value, weight or 1))
        return sum(value * weight for value, weight in samples) / sum(weight for _, weight in samples) if samples else None

    return {
        key: {"id": key, "type": "number", "getable": True, "value": value, "units": unit}
        for key, value, unit in (
            ("charge", summed(0), "W"), ("discharge", summed(1), "W"), ("level", percentage(), "%")
        )
    }


def meter_key(meter, capability, reference, position=False):
    n = number(capability.get("value"))
    low, high = number(meter.get("min")), number(meter.get("max"))
    if n is None or low is None or high is None or high <= low:
        return EMPTY
    if isinstance(thresholds := meter.get("thresholds"), list):
        return str(sum(n >= threshold for threshold in thresholds if number(threshold) is not None))
    if meter.get("reference"):
        elapsed, total = duration(capability), duration(reference)
        if elapsed is None or not total:
            return EMPTY
        ratio = elapsed / total
    else:
        ratio = (n - low) / (high - low)
    ratio = max(0, min(1, ratio))
    if meter.get("invert"):
        ratio = 1 - ratio
    if position:
        return str(math.floor(ratio * 1000 + .5))
    step = 2 if meter.get("style") in COMPACT_METERS else 1
    return str(math.floor(ratio * (10 // step) + .5) * step)


def media_key(media, capability, reference, previous):
    value = capability.get("value")
    n = number(value)
    if isinstance(meter := media.get("meter"), dict):
        return meter_key(meter, capability, reference, media.get("position", False))
    if media.get("ranges"):
        if n is None:
            return EMPTY
        for row in reversed(media.get("options", [])):
            minimum = row.get("min")
            if minimum is None or (number(minimum) is not None and n >= minimum):
                return row["value"]
        return EMPTY
    if media.get("sign"):
        return EMPTY if n is None else "negative" if n < 0 else "positive" if n > 0 else "zero"
    if media.get("trend"):
        return EMPTY if n is None or previous is None else "up" if n > previous else "down" if n < previous else "flat"
    return icon_key(value) or EMPTY


def rounded(value, decimals):
    if decimals is None:
        return icon_key(value)
    if isinstance(decimals, str) and len(decimals) == 1 and decimals in "0123456":
        decimals = int(decimals)
    decimals = decimals if type(decimals) is int and 0 <= decimals <= 6 else 1
    if abs(value) >= 1e21:
        return str(value)
    magnitude = Decimal.from_float(abs(float(value)))
    fixed = magnitude.quantize(Decimal(1).scaleb(-decimals), rounding=ROUND_HALF_UP)
    return ("-" if value < 0 else "") + str(fixed)


def weather_day(value, offset, style, language):
    language = language.split("-")[0]
    labels = {
        "nl": ("Vandaag", "Morgen", "maandag dinsdag woensdag donderdag vrijdag zaterdag zondag"),
        "en": ("Today", "Tomorrow", "Monday Tuesday Wednesday Thursday Friday Saturday Sunday"),
        "fr": ("Aujourd’hui", "Demain", "lundi mardi mercredi jeudi vendredi samedi dimanche"),
    }
    try:
        day = date.fromisoformat(value) + timedelta(days=offset)
    except (ValueError, TypeError, OverflowError):
        return EMPTY
    today, tomorrow, names = labels.get(language, labels["en"])
    if style == "relative" and offset < 2:
        return (today, tomorrow)[offset]
    name = names.split()[day.weekday()]
    if style != "short":
        return name
    return name[:2 if language == "nl" else 3].upper()


def is_audio_label(row):
    return row.get("raw") and row.get("devicePage") and row.get("source", "").partition("|")[2].startswith(
        ("media_title.media_player.", "media_artist.media_player.", "media_source.media_player.")
    )


def dynamic_key(value):
    """Match the raw source keys used by Studio before units and rounding."""
    if isinstance(value, bool):
        return "on" if value else "off"
    return icon_key(value).strip() if type(value) in (str, float, int) else ""


def comparison_number(value):
    """Use the Studio decimal syntax and reject non-finite readings."""
    key = str(value).replace(",", ".")
    if not re.fullmatch(r"[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?", key):
        return math.nan
    return float(key)


def comparison_index(rules, key, numeric):
    """Select the first matching condition before formatting the original value."""
    value = comparison_number(key) if numeric else key
    if key == "—" or (numeric and not math.isfinite(value)):
        return -1
    for i, rule in enumerate(rules):
        op = rule.get("op", "eq")
        a = comparison_number(rule["value"]) if numeric else rule["value"]
        if ((op == "eq" and value == a) or (op == "ne" and value != a)
                or (op == "lt" and value < a) or (op == "le" and value <= a)
                or (op == "gt" and value > a) or (op == "ge" and value >= a)
                or (op == "between" and a <= value < comparison_number(rule["to"]))):
            return i
    return -1


def dynamic_value(spec, value):
    """Return a selector, a replacement label, or None for ordinary formatting."""
    key = dynamic_key(value)
    rules = spec.get("rules", [])
    index = -1
    if key and spec.get("mode") == "comparisons":
        index = comparison_index(rules, key, spec.get("numeric"))
    elif key and spec.get("mode") == "ranges":
        try:
            n = float(key.replace(",", "."))
        except ValueError:
            n = math.nan
        for i, rule in enumerate(rules):
            if math.isfinite(n) and n >= rule["value"] and (index < 0 or rule["value"] > rules[index]["value"]):
                index = i
    elif key:
        index = next((i for i, rule in enumerate(rules) if rule["value"] == key), -1)
    if spec.get("selector"):
        return str(index)
    return (rules[index].get("text") or None) if index >= 0 else None


def binding_value(row, capability, reference, history, language="en", max_bytes=48, date_time=None):
    value = capability.get("value")
    if row.get("dynamic"):
        mapped = dynamic_value(row["dynamic"], value)
        if mapped is not None:
            return mapped
    if not value and not row.get("raw") and is_waste_source(row.get("source")):
        return "\xa0"
    if mode := row.get("lampReading"):
        n = number(value)
        if n is None:
            return EMPTY
        if mode in ("cover", "cover-direct"):
            tilt = row.get("source", "").partition("|")[2].startswith("windowcoverings_tilt_set")
            n, low, high, unit = 100 - n if mode == "cover" and not tilt else n, 0, 100, "%"
        elif mode == "hue":
            n, low, high, unit = n % 1 * 360, 0, 359, "°"
        elif mode == "tint":
            if row.get("source", "").startswith("studio-light-room:"):
                n = 2200 + n * 4300
            n, low, high, unit = n, 2200, 6500, " K"
        else:
            n, low, high, unit = n * 100, 0, 100, "%"
        return f"{min(high, max(low, math.floor(n + .5)))}{unit}"
    if "lampColor" in row:
        if isinstance(value, str) and re.fullmatch(r"#[0-9A-Fa-f]{6}", value):
            return value.upper()
        return "#FFD17B" if value == "on" or value is True else "off"
    media = row.get("valueMedia")
    previous = history[-2] if len(history) > 1 else None
    if row.get("dayBars"):
        return value or EMPTY
    if row.get("trendChart"):
        if len(history) < 2:
            return "0" * 24
        low, high = min(history), max(history)
        alphabet = "0123456789abcdefghijklmnopqrstuvwxyz"
        return "".join(
            alphabet[18 if low == high else 1 + math.floor((point - low) / (high - low) * 34 + .5)]
            for point in history
        ).rjust(24, "0")
    if isinstance(media, dict):
        key = media_key(media, capability, reference, previous)
        if isinstance(text := media.get("text"), dict):
            return next((text for option, text in text.get("choices", []) if option == key),
                        text.get("fallback")) or icon_key(value) or EMPTY
        return key
    if row.get("weather"):
        return icon_key(value) or EMPTY
    if row.get("raw"):
        if is_audio_label(row):
            text = INVALID_KEY.sub(" ", unicodedata.normalize("NFC", str(value or ""))).strip()
            return (text.encode()[:max_bytes-3].decode("utf8", "ignore").rstrip()+"…") if len(text.encode())>max_bytes else text or EMPTY
        return icon_key(value) or EMPTY
    if value is None:
        return EMPTY
    format_spec = row.get("item") or row.get("measurement") or {}
    if format_spec.get("valueFormat") in ENERGY_FORMATS:
        if capability.get("type") != "number" or isinstance(value, bool):
            return EMPTY
    if format_spec.get("valueFormat") == "local-time" and date_time:
        try:
            if type(value) in (float, int):
                instant = datetime.fromtimestamp(value / 1000, timezone.utc)
            else:
                instant = datetime.fromisoformat(value)
                if instant.tzinfo is None:
                    instant = instant.replace(tzinfo=timezone.utc)
        except (ValueError, TypeError, OverflowError, OSError):
            return str(value)
        day = clock_reading("studio-system|date", date_time, instant)["value"]
        time = clock_reading("studio-system|time", date_time, instant)["value"]
        return f"{day} {time}"
    if isinstance(value, bool):
        return "On" if value else "Off"
    if fmt := re.fullmatch(r"weather-day-([0-4])-(short|long|relative)", format_spec.get("valueFormat") or ""):
        return weather_day(value, int(fmt[1]), fmt[2], language)
    if format_spec.get("valueFormat") == "media-time":
        seconds = duration(capability)
        if seconds is None:
            return EMPTY
        minutes, seconds = divmod(math.floor(seconds), 60)
        return f"{minutes}:{seconds:02}"
    if capability.get("type") != "number":
        return str(value)
    n = number(value)
    if n is None:
        return EMPTY
    if format_spec.get("valueFormat") == "battery-percent":
        return f"{math.floor(n + .5)}%" if 0 <= n <= 100 and (capability.get("units") or "").strip() == "%" else EMPTY
    if format_spec.get("valueFormat") == "solar-today":
        if (capability.get("units") or "").lower() != "kwh":
            return EMPTY
        text = rounded(n, 2)
        return (text.replace(".", ",") if language in {"nl", "fr"} else text) + " kWh"
    if format_spec.get("valueFormat") == "energy-flow-power":
        if n < 0 or capability.get("units") != "W":
            return EMPTY
        watts = math.floor(n + .5)
        if watts < 1000:
            return f"{watts} W"
        text = f"{((watts + 50) // 100) / 10:.1f}"
        return (text.replace(".", ",") if language in {"nl", "fr"} else text) + " kW"
    if format_spec.get("valueFormat") in {"battery-positive", "battery-negative", "car-charge-power"}:
        factor = SOLAR_FACTORS["power"].get((capability.get("units") or "").strip().lower())
        sign = -1 if format_spec["valueFormat"] == "battery-negative" else 1
        power = sign * n * factor if factor else math.nan
        if not math.isfinite(power):
            return EMPTY
        text = rounded(max(0, power / 1000), 2)
        if format_spec["valueFormat"] == "car-charge-power" and text == "0.00":
            return EMPTY
        return (text.replace(".", ",") if language in {"nl", "fr"} else text) + " kW"
    if format_spec.get("valueFormat") in {"grid-positive", "grid-negative"}:
        unit = (capability.get("units") or "").lower()
        factor = {"w": 1, "kw": 1000, "mw": 1000000}.get(unit)
        if not factor:
            return EMPTY
        signed = n if format_spec["valueFormat"] == "grid-positive" else -n
        power = signed * factor
        if not math.isfinite(power):
            return EMPTY
        watts = math.floor(max(0, power) + 0.5)
        grouping = {"nl": ".", "fr": " "}.get(language, ",")
        if watts < 10_000:
            return f"{watts:,}".replace(",", grouping) + " W"
        whole, fraction = divmod((watts + 50) // 100, 10)
        separator = "," if language in {"nl", "fr"} else "."
        return f"{whole:,}".replace(",", grouping) + f"{separator}{fraction} kW"
    if format_spec.get("valueFormat") == "grid-power":
        return f"{'Teruglevering' if n < 0 else 'Netafname'} {rounded(abs(n) / 1000, 2).replace('.', ',')} kW"
    if "measurement" in row:
        text = rounded(n, format_spec.get("decimals", 1)).replace(".", ",")
        unit = None if format_spec.get("showUnit") is False else format_spec.get("unit") or capability.get("units")
    else:
        text = rounded(n, format_spec.get("rounding", 1))
        unit = None if format_spec.get("hideUnit") else format_spec.get("unit")
        if unit == "%" or isinstance(unit, str) and unit.startswith("% "):
            return text + unit
    return f"{text} {unit}" if unit else text


def wire_text(value,max_bytes=48):
    # A non-breaking space is the compiler's intentionally blank text option.
    if value != "\xa0":
        value = re.sub(r"[\x00-\x1f\x7f]", " ", value).strip() or EMPTY
    return value.encode(errors="replace")[:max_bytes].decode("utf8", "ignore").encode()


def valid_temperature_offset(value):
    """Check whether a panel temperature offset can be represented."""
    if type(value) not in (float, int) or not -30 <= value <= 30:
        return False
    return abs(value * 10 - round(value * 10)) < 1e-9



def temperature_offset(record):
    """Read the accepted temperature correction for a panel."""
    value = record.get("temperatureOffset")
    return value if valid_temperature_offset(value) else 0

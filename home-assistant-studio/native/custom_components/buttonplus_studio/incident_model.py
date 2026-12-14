"""Normalize Home Assistant incident sources and encode panel messages."""
from datetime import datetime
import json
from pathlib import Path
import re
from hashlib import sha256
from time import time

from homeassistant.helpers import entity_registry

CUSTOM_CATEGORY = "studio:custom"
CATEGORY_LABELS = {
    "ha:unavailable": "Onbeschikbaar",
    "ha:battery": "Batterij laag",
    "ha:alarm": "Apparaatalarm",
    CUSTOM_CATEGORY: "Eigen meldingen",
}
MANUAL_CATEGORIES = {
    "custom": CUSTOM_CATEGORY,
    "unavailable": "ha:unavailable",
    "battery": "ha:battery",
    "alarm": "ha:alarm",
}
ALARM_CLASSES = {"smoke", "moisture", "gas", "carbon_monoxide", "tamper", "problem", "safety"}
DAY_MS = 86400000
DEFAULT_DISMISS_DAYS = 28

_ICON_CATALOG = json.loads(Path(__file__).with_name("panel_icon_catalog.json").read_text(encoding="utf-8"))
INCIDENT_ICON_IDS = frozenset(icon for key in ("icons", "extendedIcons") for icon in _ICON_CATALOG[key]
                             if len(icon.encode("utf-8")) <= 32)


_LOCALE_PATH = Path(__file__).with_name("www") / "studio-server-locales"
_INCIDENT_TEXT = set(CATEGORY_LABELS.values()) | {"Batterijniveau", "Recent", "Sinds"}


def _load_incident_locale(language):
    """Load only the incident labels from the shared editor catalogue at import."""
    path = _LOCALE_PATH / f"{language}.json"
    if not path.is_file():
        return {}
    catalogue = json.loads(path.read_text(encoding="utf-8"))
    return {key: catalogue[key] for key in _INCIDENT_TEXT if isinstance(catalogue.get(key), str)}


_INCIDENT_LOCALES = {language: _load_incident_locale(language) for language in ("en", "fr", "de", "es")}


def applicable_days(configuration, category):
    """Read the applicable dismissal period for one incident category."""
    templates = {
        row["id"]: row.get("autoDismissDays", DEFAULT_DISMISS_DAYS)
        for row in configuration.get("pageTemplates", ())
        if row.get("kind") == "incidents"
    }
    options = [
        templates[page["templateId"]]
        for panel in configuration.get("panels", ())
        for page in panel["pages"]
        if page.get("enabled")
        and page.get("templateId") in templates
        and category in page.get("incidentCategories", ())
    ]
    return None if not options or None in options else max(options)


def observations(state, battery_threshold):
    """Classify current entity state for the native incident categories."""
    domain = state.domain
    value = state.state
    device_class = state.attributes.get("device_class")
    if domain not in {"sensor", "binary_sensor", "light", "switch", "fan", "cover",
                      "climate", "media_player", "camera", "lock", "water_heater",
                      "vacuum", "humidifier", "valve", "alarm_control_panel", "remote", "button"}:
        return
    unavailable_at = None if state.attributes.get("restored") else int(state.last_changed.timestamp() * 1000)
    yield ("ha:unavailable", None if value == "unknown" else value == "unavailable", None, unavailable_at)
    if value in {"unknown", "unavailable"}:
        return
    if device_class == "battery":
        if domain == "binary_sensor" and value in {"on", "off"}:
            yield ("ha:battery", value == "on", None, int(state.last_changed.timestamp() * 1000))
        elif domain == "sensor":
            try:
                percentage = float(value)
            except ValueError:
                return
            if 0 <= percentage <= 100:
                yield ("ha:battery", percentage <= battery_threshold, f"{percentage:g}%", None)
    if domain == "binary_sensor" and device_class in ALARM_CLASSES and value in {"on", "off"}:
        yield ("ha:alarm", value == "on", device_class, int(state.last_changed.timestamp() * 1000))


# Match known Home Assistant icons to the panel's bundled icon library.
ENTITY_ICONS = {
    "cctv": "camera", "video": "camera", "remote": "power", "toggle-switch": "power",
    "light-switch": "power", "lightbulb": "bulb", "television": "tv", "volume-high": "speaker",
    "motion-sensor": "alarm", "window-shutter": "curtains-open", "thermostat": "temperature",
}
DOMAIN_ICONS = {
    "camera": "camera", "light": "bulb", "switch": "power", "media_player": "speaker",
    "cover": "curtains-open", "fan": "fan", "lock": "lock", "climate": "temperature",
    "alarm_control_panel": "alarm", "remote": "power", "button": "power",
}


def _configured_entity_icon(state, registry_entry):
    """Match configured MDI icons against the panel's local icon catalogue."""
    for raw in (state.attributes.get("icon"), getattr(registry_entry, "icon", None)):
        if not isinstance(raw, str) or not re.fullmatch(r"mdi:[a-z0-9-]{1,32}", raw):
            continue
        icon = raw[4:]
        candidate = ENTITY_ICONS.get(icon, icon)
        if candidate in INCIDENT_ICON_IDS:
            return candidate
    return None


def entity_icon(state, registry_entry=None):
    """Find a panel icon for the given entity's appearance or device class."""
    if icon := _configured_entity_icon(state, registry_entry):
        return icon
    device_class = state.attributes.get("device_class")
    if state.domain == "media_player" and device_class == "tv":
        return "tv"
    return DOMAIN_ICONS.get(state.domain) or {
        "battery": "battery", "motion": "alarm", "door": "door", "garage_door": "door",
        "opening": "door", "window": "window-closed",
    }.get(device_class)


def device_incident_icon(hass, registry, state, entry):
    """Resolve battery entities to the corresponding hardware icon when available."""
    icon = entity_icon(state, entry)
    if icon not in (None, "battery") or not entry or not entry.device_id:
        return icon
    fallback = icon
    for sibling in entity_registry.async_entries_for_device(registry, entry.device_id):
        if sibling.entity_id == state.entity_id:
            continue
        related = hass.states.get(sibling.entity_id)
        if related is None or related.attributes.get("device_class") == "battery":
            continue
        configured = _configured_entity_icon(related, sibling)
        if configured and configured != "battery":
            return configured
        if fallback in (None, "battery"):
            fallback = entity_icon(related) or fallback
    return fallback


def incident_tone(category):
    return {"ha:unavailable": 1, "ha:battery": 2, "ha:alarm": 3}.get(category, 4)


def valid_source_id(value):
    """Recognize the stable identifier of a group or of one of its topics."""
    return isinstance(value, str) and re.fullmatch(r"[a-zA-Z0-9._-]{1,80}", value) is not None


def source_entries(configuration):
    """Expand named groups into independent topics, preserving legacy topic identities."""
    entries = []
    for group in configuration.get("incidentSources", ()):
        if not isinstance(group, dict) or not valid_source_id(group.get("id")):
            continue
        topics = group.get("topics", [{**group, "id": "legacy"}])
        for topic in topics:
            if (not isinstance(topic, dict) or not valid_source_id(topic.get("id"))
                    or topic.get("broker") != "home-assistant-mqtt"
                    or not isinstance(topic.get("topic"), str) or not re.fullmatch(r"[^\x00+#]{1,500}", topic["topic"])):
                continue
            topic_id = group["id"] if topic["id"] == "legacy" else f'{group["id"]}/{topic["id"]}'
            entries.append({**topic, "id": topic_id, "category": f'mqtt:{group["id"]}',
                            "groupName": group["name"]})
    return entries


def mqtt_reading(entry, payload, received, now):
    """Return one complete observation list and its validity for the configured topic."""
    if entry.get("mode") != "value":
        return mqtt_snapshot(payload, now)
    from .mqtt_sources import extract
    value = extract({"type": "text", "path": entry.get("path", "")}, payload)["value"]
    if value is None or value not in (entry.get("activeValue"), entry.get("healthyValue")):
        return None
    expires = received + entry["expireSeconds"] * 1000 if entry.get("expireSeconds") else None
    if expires is not None and expires <= now:
        return None
    incidents = []
    if value == entry["activeValue"]:
        started_at = (extract({"type": "text", "path": entry["startedAtPath"]}, payload)["value"]
                      if entry.get("startedAtPath") else None)
        incidents.append({"id": "status", "name": entry["name"], "detail": entry.get("detail"),
                          "icon": entry.get("icon"), "startedAt": started_at,
                          "severity": "urgent" if entry.get("allowUrgent") else None})
    return None, expires, incidents


def milliseconds(value):
    if not isinstance(value, str):
        return None
    try:
        date = datetime.fromisoformat(value)
        return int(date.timestamp() * 1000) if date.tzinfo else None
    except (ValueError, OverflowError):
        return None


def mqtt_snapshot(payload, now):
    """Validate a timestamped MQTT payload as a complete source snapshot."""
    if not isinstance(payload, str) or len(payload.encode()) > 32768:
        return None
    try:
        value = json.loads(payload)
    except ValueError:
        return None
    if not isinstance(value, dict):
        return None
    stamp = milliseconds(value.get("timestamp"))
    expires = milliseconds(value.get("validUntil"))
    incidents = value.get("incidents")
    if stamp is None or expires is None or stamp > now or expires <= max(stamp, now) or not isinstance(incidents, list) or len(incidents) > 100:
        return None
    seen = set()
    for item in incidents:
        if not isinstance(item, dict):
            return None
        identifier, name, detail = item.get("id"), item.get("name"), item.get("detail", "")
        if (not isinstance(identifier, str) or not identifier.strip() or len(identifier) > 120 or identifier in seen
                or not isinstance(name, str) or not name.strip() or len(name) > 120
                or not isinstance(detail, str) or len(detail) > 250):
            return None
        seen.add(identifier)
    return stamp, expires, incidents


FRAME_ROUTE = "core/incidents/set"
FRAME_REPLY = "core/incidents/state"
DISMISS_ROUTE = "core/incidents/dismiss"


def field(value, maximum, *, mark_truncation=False):
    """Encode a bounded UTF-8 field and visibly mark a shortened device name."""
    text = re.sub(r"[\x00-\x1f\x7f]", " ", str(value or ""))
    data = text.encode()
    if len(data) > maximum:
        suffix = "…".encode() if mark_truncation else b""
        data = data[:maximum - len(suffix)].decode(errors="ignore").encode() + suffix
    return bytes([len(data)]) + data


def panel_frames(panel, design, catalogue, firmware=None, *, language="nl"):
    """Encode the incident categories and rows for the panel's active pages."""
    token = design.get("token")
    if not isinstance(token, str) or not re.fullmatch(r"[a-f0-9]{8}", token) or token == "00000000":
        return
    state = design.get("state") or {}
    placement = next((item for item in state.get("panels", ()) if item["id"] == panel), None)
    if not placement:
        return
    styled = bool(re.fullmatch(r"0\.3\.\d+", firmware or "")) and int(firmware.rsplit(".", 1)[1]) >= 250
    recent = supports_recent(firmware)
    permanent = recent and int(firmware.rsplit(".", 1)[1]) >= 299
    templates = {row["id"]: row for row in state.get("pageTemplates", ())}
    lang = (language or catalogue.get("language") or "en").lower().replace("_", "-").split("-")[0]
    locale = _INCIDENT_LOCALES.get(lang, {})
    unknown = {"nl": "Bronstatus onbekend", "en": "Source status unknown", "fr": "État de la source inconnu"}
    labels = {row["id"]: (locale.get(row["name"], row["name"]) if row["id"] in CATEGORY_LABELS
                          else f'{unknown.get(lang, unknown["en"])} · {row["name"]}'
                          if row.get("stale") else row["name"]) for row in catalogue["incidentCategories"]}
    rows = sorted(catalogue["incidents"], key=lambda row: (not row["urgent"], -row["startedAt"], row["key"]))
    for index, page in enumerate((page for page in placement["pages"] if page["enabled"]), 1):
        if templates.get(page.get("templateId"), {}).get("kind") != "incidents":
            continue
        categories = page["incidentCategories"]
        body = bytearray(bytes.fromhex(token) + bytes([index, len(categories) | (128 if styled else 0), 0]))
        for position, category in enumerate(categories):
            body.extend(field(labels.get(category, category), 80))
            if styled:
                body.append(incident_tone(category) | (128 if recent and position == 0 else 0))
        if recent and categories:
            body.extend(field(locale.get("Recent", "Recent"), 24))
            body.extend(field(locale.get("Sinds", "Sinds"), 24))
            body.extend(int(time()).to_bytes(4, "little"))
        for row in rows:
            if row["category"] not in categories:
                continue
            generation = row.get("generation", "")
            if not re.fullmatch(r"[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}", generation, re.I):
                continue
            detail = row.get("detail") or labels.get(row["category"])
            if styled and row["category"] == "ha:battery" and re.fullmatch(r"\d+(?:[.,]\d+)?%", detail or ""):
                detail = f'{locale.get("Batterijniveau", "Batterijniveau")} {detail}'
            seconds = int(row["startedAt"]) // 1000
            timestamp = seconds.to_bytes(4, "little") if recent and 0 < seconds <= 0xffffffff else b""
            stable_key = b""
            if permanent and row.get("subject") and row.get("name"):
                source = row.get("source") or ""
                subject = row["subject"]
                if source.startswith("mqtt:") and source != row["category"]:
                    subject = json.dumps([source, subject], ensure_ascii=False, separators=(",", ":"))
                identity = json.dumps([row["category"], subject], ensure_ascii=False, separators=(",", ":"))
                stable_key = sha256(identity.encode()).digest()[:16]
            flags = bool(row["urgent"]) | (2 if timestamp else 0) | (4 if stable_key else 0)
            entry = (bytes([categories.index(row["category"]), flags])
                     + generation.encode() + field(row["name"], 56, mark_truncation=True) + field(detail, 48) + field(row.get("area"), 65))
            if styled:
                entry += field(row.get("icon"), 32) + timestamp + stable_key
            if body[6] == 64 or len(body) + len(entry) > 8192:
                break
            body.extend(entry)
            body[6] += 1
        yield bytes(body)


DELTA_MIN_BUILD = 262
BATCH_INTERVAL_SECONDS = 60


def supports_recent(firmware):
    """Match firmware that supports the localized Recent fields and row timestamps."""
    version = re.fullmatch(r"0\.3\.(\d+)", firmware or "")
    return bool(version and int(version[1]) >= 289)


def supports_deltas(firmware):
    version = re.fullmatch(r"0\.3\.(\d+)", firmware or "")
    return bool(version and int(version[1]) >= DELTA_MIN_BUILD)


def incident_contents(frame):
    offset = 7
    recent = (frame[5] & 127) and (frame[8 + frame[7]] & 128)
    for _ in range(frame[5] & 127):
        offset += frame[offset] + 2
    if recent:
        for _ in range(2):
            offset += frame[offset] + 1
        offset += 4
    categories = frame[7:offset]
    rows = {}
    for _ in range(frame[6]):
        start = offset
        identifier = frame[offset + 2:offset + 38]
        offset += 38
        for _ in range(4):
            offset += frame[offset] + 1
        if frame[start + 1] & 2:
            offset += 4
        if frame[start + 1] & 4:
            offset += 16
        if offset > 8123:
            break
        rows[identifier] = frame[start:offset]
    return categories, rows


def incident_updates(frame, current, previous):
    categories, rows = current
    header = bytearray(frame[:5] + bytes([frame[5] | 64, len(rows)]) + bytes(4))
    recent = bool(categories and categories[1 + categories[0]] & 128)
    old_categories = previous[0] if previous else b""
    same_labels = categories[:-4] == old_categories[:-4] if recent else categories == old_categories
    if not previous or not same_labels:
        return [bytes(header) + categories + b"".join(rows.values())]

    old = previous[1]
    removed = [key for key in old if key not in rows]
    unchanged = [key for key, row in rows.items() if old.get(key) == row]
    unchanged_ids = set(unchanged)
    old_order = [key for key in old if key in unchanged_ids]
    keep = {key for key, prior in zip(unchanged, old_order) if key == prior}
    updates = [bytes([index]) + row for index, (key, row) in enumerate(rows.items()) if key not in keep]
    if not removed and not updates:
        return []
    header[5:7] = bytes([192, len(updates)])
    changes = bytes([len(removed)]) + b"".join(removed + updates)
    if len(header) + len(changes) > 8192:
        remove_header = header.copy()
        remove_header[6] = 0
        return [
            bytes(remove_header) + bytes([len(removed)]) + b"".join(removed),
            bytes(header) + bytes(1) + b"".join(updates),
        ]
    return [bytes(header) + changes]



def panel_dismissal(panel, design, payload, rows):
    """Resolve a dismissal only against the active design and incident generation."""
    if len(payload) != 41 or payload[:4].hex() != design.get("token") or not payload[4]:
        return None
    state = design.get("state") or {}
    placement = next((item for item in state.get("panels", ()) if item["id"] == panel), None)
    pages = [page for page in placement["pages"] if page["enabled"]] if placement else []
    if payload[4] > len(pages):
        return None
    page = pages[payload[4] - 1]
    categories = page.get("incidentCategories", ())
    generation = payload[5:].decode("ascii", errors="replace")
    return next((row for row in rows if row["generation"] == generation and row["category"] in categories), None)

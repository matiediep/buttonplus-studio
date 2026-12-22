"""Read selected Dutch and Belgian waste calendars through Home Assistant."""

import asyncio
from datetime import datetime, time, timedelta
import logging
import re

from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util

from .notification_commands import COLORS, EXPIRY_FIRMWARE, update_notification
from .firmware_packages import build

LOGGER = logging.getLogger(__name__)
PREFIX = "studio-waste-ha:"
ROWS = 14
MAX_NOTIFICATIONS = 12
FIELDS = ["waste-status", *(f"waste-{part}-{i}" for i in range(ROWS) for part in ("day", "label", "icon"))]
APPS = {
    "waste_collection_schedule": "Waste Collection Schedule",
    "recycle_app": "RecycleApp",
    "afvalbeheer": "Afvalbeheer",
    "afvalwijzer": "Afvalwijzer",
    "trashapi": "Afvalkalender NL",
    "afvalhulp": "Afvalhulp",
    "rd4_afval": "RD4 Afvalkalender",
    "rwm_afval": "RWM Afvalkalender",
    "spaarnelanden": "Spaarnelanden – Afvalwijzer",
    "rad-afval": "RAD Hoeksche Waard",
}
RAD = {f"sensor.rad_hw_afval_{key}": label for key, label in
       {"gft": "GFT", "pmd": "PMD", "restafval": "Restafval", "oud_papier": "Papier"}.items()}
CATEGORIES = {
    "gft": r"\bgft\b|green bin|groene kliko|groenafval|organic waste",
    "pmd": r"\bpmd\b|\bpbd\b|plastic|drinkpakken",
    "paper": r"papier|paper|karton",
    "glass": r"glas|glass",
    "textile": r"textiel|textile|kleding",
    "rest": r"restafval|huisvuil|residual|zwarte kliko",
}
NOTIFICATION_DEFAULTS = {
    "gft": "green", "pmd": "orange", "paper": "blue", "glass": "yellow",
    "textile": "purple", "rest": "charcoal", "chemical": "red", "trees": "green", "other": "green",
}
DAY_NAMES = {
    "nl": ("maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"),
    "en": ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"),
    "fr": ("lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"),
}
RELATIVE_DAYS = {
    "gisteren": -1, "yesterday": -1, "hier": -1, "i går": -1,
    "vandaag": 0, "today": 0, "aujourd'hui": 0, "i dag": 0, "idag": 0,
    "morgen": 1, "tomorrow": 1, "demain": 1, "i morgen": 1, "imorgon": 1,
    "overmorgen": 2, "the day after tomorrow": 2, "après-demain": 2,
    "dagen etter i morgen": 2, "i övermorgon": 2,
}


def _rad_recorded_date(attributes):
    """Recover the dated pickup from the offset and its original reporting day."""
    days = attributes.get("next_pickup_in_days")
    updated = attributes.get("last_update")
    if type(days) is not int or not isinstance(updated, str):
        return None
    try:
        reported_day = datetime.strptime(updated, "%d-%m-%Y %H:%M").date()
        return reported_day + timedelta(days=days)
    except (ValueError, OverflowError):
        return None


def _collection_date(value, now, *, rad_attributes=None):
    """Normalize absolute or relative waste dates using the controller's local day."""
    if not isinstance(value, str):
        return None
    value = value.strip()
    if value in ("", STATE_UNKNOWN, STATE_UNAVAILABLE):
        return None
    try:
        if re.fullmatch(r"\d{1,2}-\d{1,2}-\d{4}", value):
            return datetime.strptime(value, "%d-%m-%Y").date()
        start = datetime.fromisoformat(value)
        return start.astimezone(now.tzinfo).date() if start.tzinfo else start.date()
    except (ValueError, OverflowError):
        pass
    if rad_attributes and (recorded := _rad_recorded_date(rad_attributes)) is not None:
        return recorded
    offset = RELATIVE_DAYS.get(value.casefold().replace("’", "'"))
    return now.date() + timedelta(days=offset) if offset is not None else None


def is_waste_source(source):
    """Recognize the controller's virtual waste capability bindings."""
    if not isinstance(source, str):
        return False
    device, _, field = source.partition("|")
    return device.startswith(PREFIX) and field in FIELDS


def _descriptor(identifier, name, values=None):
    """Expose a read-only waste location through the normal device catalogue."""
    return {"id": identifier, "name": name, "zone": None, "capabilities": [
        {"id": key, "type": "string", "getable": True, "setable": False,
         "value": (values or {}).get(key, "")} for key in FIELDS
    ]}


def _category(label):
    """Map known fractions to the panel's waste icon names."""
    return next((key for key, pattern in CATEGORIES.items() if re.search(pattern, label, re.I)), "other")


def _projection(entries, today, language):
    """Format the next seven dates and prepare separate reminders for today and tomorrow."""
    tomorrow, end = today + timedelta(days=1), today + timedelta(days=7)
    language = language if language in DAY_NAMES else "en"
    lng = ("nl", "en", "fr").index(language)
    dated = sorted({(day, re.sub(r"[\x00-\x1f\x7f]", " ", label).strip()[:42])
                    for day, label in entries or () if today <= day <= end and label.strip()})
    rows = [(day, label) for day, label in dated if day >= tomorrow]
    if entries is None:
        status = ("Bron niet beschikbaar", "Source unavailable", "Source indisponible")[lng]
    elif len(rows) > ROWS:
        status = f"+{len(rows) - ROWS} " + ("ophalingen", "collections", "collectes")[lng]
    elif not rows:
        status = ("Geen bekende ophalingen", "No known collections", "Aucune collecte connue")[lng]
    else:
        status = ""
    values = {"waste-status": status}
    for i, (day, label) in enumerate(rows[:ROWS]):
        values[f"waste-day-{i}"] = DAY_NAMES[language][day.weekday()]
        values[f"waste-label-{i}"] = label
        values[f"waste-icon-{i}"] = _category(label)
    messages = []
    for day, label in dated:
        if day > tomorrow or not label or re.search(r"recyclagepark|recycleplein|milieustraat", label, re.I):
            continue
        title = (("Vandaag ophaling", "Collection today", "Collecte aujourd’hui") if day == today else
                 ("Morgen ophaling", "Collection tomorrow", "Collecte demain"))[lng]
        messages.append(("today" if day == today else "tomorrow", label, _shorten(title + " · " + label, 88)))
    return values, messages, entries is not None


def _notification_type(label):
    """Recognize notification-only fractions without changing the existing row artwork."""
    if re.search(r"\b(?:kca|kga)\b|chemisch|chemical waste|déchets chimiques|klein gevaarlijk", label, re.I):
        return "chemical"
    if re.search(r"\bpmc\b|p\+md|plastique", label, re.I):
        return "pmd"
    if re.search(r"\brest\b|rest afval|grijze (?:kliko|container)|déchets résiduels", label, re.I):
        return "rest"
    if re.search(r"kerstbo(?:om|men)|christmas trees?|sapins? de noël", label, re.I):
        return "trees"
    return _category(label)


def _shorten(message, limit):
    """Respect the firmware byte limit while preserving UTF-8 characters."""
    return message.encode("utf-8")[:limit].decode("utf-8", "ignore")


def _reminder_modes(design, panel):
    """Resolve reminder modes from the confirmed panel pages, including shared sources."""
    state = design.get("state") or {}
    configured = next((row for row in state.get("panels", ()) if row.get("id") == panel), {})
    active = {page.get("templateId") for page in configured.get("pages", ()) if page.get("enabled")}
    modes = {}
    for template in state.get("pageTemplates", ()):
        if template.get("kind") == "waste" and template["id"] in active:
            source = template.get("device")
            mode = template.get("notificationDays", "tomorrow")
            settings = modes.setdefault(source, {})
            for day in ("today", "tomorrow"):
                if mode in (day, "both"):
                    settings.setdefault(day, template.get("notificationColors", {}))
    return modes


def _reminder_messages(sources, plans, modes):
    """Deduplicate shared calendars by date and fraction, preserving same-colour pickups."""
    result = {}
    for day in ("today", "tomorrow"):
        for source in sources:
            colors = modes.get(source, {"tomorrow": {}}).get(day)
            if colors is None:
                continue
            for when, label, text in plans[source][1]:
                key = (day, label.strip().lower())
                if when != day or key in result:
                    continue
                category = _notification_type(label)
                color = colors.get(category)
                result[key] = (text, color if color in COLORS else NOTIFICATION_DEFAULTS[category])
                if len(result) == MAX_NOTIFICATIONS:
                    return list(result.values())
    return list(result.values())


class WasteSchedule:
    """Discover registered collection calendars and project only selected sources."""

    def __init__(self, studio):
        """Keep bounded in-memory source projections and acknowledged reminders."""
        self.studio = studio
        self.hass = studio.hass
        self.cache = {}
        self.messages = {}
        self.lock = asyncio.Lock()

    def sources(self):
        """Find active collection entities owned by supported integrations."""
        result = {}
        for entry in er.async_get(self.hass).entities.values():
            entity = entry.entity_id
            if (entry.platform not in APPS or entry.disabled_by is not None
                    or not entity.startswith("calendar.") or not (state := self.hass.states.get(entity))):
                continue
            if (entry.platform == "recycle_app" and
                    (entry.unique_id.startswith("park") or "_park_" in entity)):
                continue
            if entry.platform == "spaarnelanden" and entry.translation_key != "waste":
                continue
            result[PREFIX + entity] = (APPS[entry.platform] + " · " + state.name, entity)
        if any(self.hass.states.get(entity) for entity in RAD):
            result[PREFIX + "rad-afval"] = (APPS["rad-afval"], None)
        return result

    def catalogue(self):
        """Publish only descriptors, without fetching collection events."""
        return [_descriptor(key, name) for key, (name, _) in self.sources().items()]

    async def _events(self, entity, now):
        """Read and normalize collection dates from the selected agenda or RAD sensors."""
        if entity is None:
            rows = []
            for sensor, label in RAD.items():
                state = self.hass.states.get(sensor)
                if state and (day := _collection_date(state.state, now, rad_attributes=state.attributes)) is not None:
                    rows.append((day, label))
            return rows or None
        begin = datetime.combine(now.date(), time.min, now.tzinfo)
        end = begin + timedelta(days=8)
        try:
            async with asyncio.timeout(8):
                data = await self.hass.services.async_call(
                    "calendar", "get_events", {"start_date_time": begin.isoformat(), "end_date_time": end.isoformat()},
                    target={"entity_id": entity}, blocking=True, return_response=True)
        except (HomeAssistantError, TimeoutError, ValueError):
            return None
        rows = []
        events = (data or {}).get(entity, {}).get("events")
        if not isinstance(events, list):
            return None
        for event in events[:256]:
            label = event.get("summary")
            if isinstance(label, str) and (day := _collection_date(event.get("start"), now)) is not None:
                rows.append((day, label))
        return rows

    async def projections(self, identifiers, now=None):
        """Share one in-flight calendar read per location and cache at most one minute."""
        identifiers = set(identifiers)
        if not identifiers:
            return {}
        now = now or dt_util.now()
        language = self.studio.settings()["dateTime"]["langCode"]
        if len(identifiers) > 16:
            raise ValueError("Te veel afvalbronnen in één aanvraag.")
        async with self.lock:
            configured = self.sources()
            tick = self.hass.loop.time()
            self.cache = {key: value for key, value in self.cache.items()
                          if key in configured and value[0] > tick and value[1] == (now.date(), language)}
            missing = identifiers - self.cache.keys()
            results = await asyncio.gather(*(self._events(configured[key][1], now) if key in configured
                                             else asyncio.sleep(0, result=None) for key in missing))
            for key, entries in zip(missing, results):
                self.cache[key] = (tick + 60, (now.date(), language), _projection(entries, now.date(), language))
            return {key: self.cache[key][2] for key in identifiers}

    async def readings(self, sources):
        """Return formatted readings keyed by existing Studio source IDs."""
        parts = [source.split("|", 1) for source in sources if is_waste_source(source)]
        plans = await self.projections(device for device, _ in parts)
        return {device + "|" + field: {"id": field, "type": "string", "value": plans[device][0].get(field, "")}
                for device, field in parts}

    async def preview(self, sources):
        """Build the selective editor preview for the requested waste sources."""
        identifiers = {source.split("|", 1)[0] for source in sources if is_waste_source(source)}
        return [_descriptor(key, "", values) for key, (values, _, _) in (await self.projections(identifiers)).items()]

    async def reminders(self):
        """Reconcile individual collection reminders for each locally managed, placed design."""
        active = {}
        for panel, design in self.studio.data["applied"].items():
            identifiers = dict.fromkeys(source.split("|", 1)[0] for row in design.get("values", ())
                                        if is_waste_source(source := row.get("source")))
            if identifiers or panel in self.messages:
                active[panel] = (identifiers, _reminder_modes(design, panel))
        now = dt_util.now()
        plans = await self.projections((source for identifiers, _ in active.values() for source in identifiers), now)
        expires = int(datetime.combine(now.date() + timedelta(days=1), time.min, now.tzinfo).timestamp())
        for panel, (identifiers, modes) in active.items():
            firmware = self.studio.data["panels"].get(panel, {}).get("firmware", "")
            if build(firmware) < EXPIRY_FIRMWARE:
                continue
            if any(not plans[source][2] for source in identifiers):
                continue  # Preserve stored reminders until all requested calendars answer.
            messages = _reminder_messages(identifiers, plans, modes)
            sent = self.messages.setdefault(panel, [None] * MAX_NOTIFICATIONS)
            try:
                for index, previous in enumerate(sent):
                    current = (*messages[index], expires) if index < len(messages) else ()
                    if current == previous:
                        continue
                    fields = {"notification_id": f"studio-waste-tomorrow-{index + 1}" if index else "studio-waste-tomorrow"}
                    if current:
                        fields.update(text=current[0], color=current[1], expires_at=expires)
                    await update_notification(self.studio.automation, panel,
                                              "upsert_notification" if current else "remove_notification", fields)
                    sent[index] = current
            except (HomeAssistantError, OSError, TimeoutError, ValueError) as error:
                LOGGER.debug("Could not reconcile waste reminder on Button+ panel %s: %s", panel, error)
            else:
                if not identifiers:
                    self.messages.pop(panel, None)

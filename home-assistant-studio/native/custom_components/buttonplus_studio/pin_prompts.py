"""Open PIN prompts using the direct authenticated panel connection."""
import json
import logging
from pathlib import Path
import re
import unicodedata

try:
    import probatio as vol
except ImportError:
    import voluptuous as vol

from homeassistant.components.logbook import async_log_entry
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv, device_registry, entity_registry
from homeassistant.helpers.service import (
    async_extract_entity_ids, async_register_admin_service, async_set_service_schema,
)
from homeassistant.util.yaml import load_yaml

from .incident_model import INCIDENT_ICON_IDS
from .runtime import active_studio

OPEN = "core/pin/open"
ACK = "core/pin/ack"
RESULT = "core/pin/result"
RESULT_EVENT = "buttonplus_studio_pin_prompt_result"
MIN_BUILD = 299
LOCKOUT_BUILD = 305
ATTENTION_BUILD = 386
COMPONENT = Path(__file__).parent
REQUEST_ID = re.compile(r"[A-Za-z0-9._-]{1,48}")
PIN_CODE = re.compile(r"[0-9]{3,6}")
OUTCOMES = {1: "cancelled", 2: "test_passed", 3: "expired", 4: "accepted"}
PROMPTS = {"nl": "Voer je pincode in", "en": "Enter your PIN", "fr": "Saisissez votre code PIN"}
LOGGER = logging.getLogger(__name__)


def _text(value, maximum):
    """Encode a bounded text field without control characters."""
    if not isinstance(value, str) or any(unicodedata.category(char) == "Cc" for char in value):
        raise ServiceValidationError("Controleer de PIN-schermtekst en de namen.")
    encoded = value.encode()
    if len(encoded) > maximum:
        raise ServiceValidationError("Controleer de lengte van de PIN-schermtekst en de namen.")
    return encoded


def encode_request(request_id, title, codes, seconds, icon="", language="nl", instruction="", allow_cancel=True,
                   firmware_build=LOCKOUT_BUILD, attempts=None, lockout_minutes=None, attention=False):
    """Encode the shared named prompt without storing automation PINs locally."""
    if not isinstance(request_id, str) or not REQUEST_ID.fullmatch(request_id):
        raise ServiceValidationError("Kies een geldige PIN-aanvraag-ID.")
    if type(attention) is not bool:
        raise ServiceValidationError("Controleer de aandachtsmelding.")
    if attention and firmware_build < ATTENTION_BUILD:
        raise ServiceValidationError("Voor een aandachtsmelding is paneelfirmware 0.3.386 of nieuwer nodig.")
    configurable = firmware_build >= LOCKOUT_BUILD
    if not configurable and (attempts is not None or lockout_minutes is not None):
        raise ServiceValidationError("Voor een instelbare PIN-blokkade is paneelfirmware 0.3.305 of nieuwer nodig.")
    limit = 5 if attempts is None else attempts
    minutes = 1 if lockout_minutes is None else lockout_minutes
    if any(type(value) is not int or not 1 <= value <= 255 for value in (limit, minutes)):
        raise ServiceValidationError("Vul voor de PIN-blokkade een geheel getal van 1 tot 255 in.")
    label = _text(title, 80)
    text = _text(instruction or PROMPTS.get(language, PROMPTS["en"]), 80)
    if (icon not in ("", *INCIDENT_ICON_IDS) or type(seconds) is not int or not 1 <= seconds <= 180
            or type(allow_cancel) is not bool):
        raise ServiceValidationError("Controleer het paneelicoon, de duur en Annuleren toestaan.")
    if isinstance(codes, (str, dict)):
        codes = [codes]
    if not isinstance(codes, list) or not 1 <= len(codes) <= 8:
        raise ServiceValidationError("Gebruik één tot acht pincodes.")
    entries = []
    seen = set()
    for entry in codes:
        row = {"code": entry} if isinstance(entry, str) else entry
        code = row.get("code") if isinstance(row, dict) else None
        if not isinstance(code, str) or not PIN_CODE.fullmatch(code) or code in seen:
            raise ServiceValidationError("Gebruik unieke pincodes van 3 tot 6 cijfers.")
        seen.add(code)
        name = _text(row.get("name", ""), 48)
        entries.append(bytes((len(code),)) + code.encode() + bytes((len(name),)) + name)
    ident = request_id.encode()
    icon_bytes = icon.encode()
    body = bytes((3 if configurable else 2, seconds, len(entries), len(text), len(icon_bytes),
                  {"nl": 0, "en": 1, "fr": 2}.get(language, 1),
                  19, 19, 19, 243, 241, 236, len(label), 4 if attention else int(allow_cancel)))
    if configurable:
        body += bytes((limit, minutes))
    return bytes((len(ident),)) + ident + body + text + icon_bytes + label + b"".join(entries)


def publish_result(hass, panel, payload):
    """Publish a correlated automation outcome or audit an accepted local navigation."""
    if len(payload) < 2:
        return
    if payload[0] != 255:
        request_id = payload[1:].decode("latin1")
        if payload[0] in (1, 2, 3) and REQUEST_ID.fullmatch(request_id):
            hass.bus.async_fire(RESULT_EVENT, {
                "panel_id": panel, "request_id": request_id, "outcome": OUTCOMES[payload[0]],
            })
        return
    if len(payload) < 5:
        return
    _, outcome, ident_size, name_size, title_size = payload[:5]
    if (outcome not in (1, 3, 4) or ident_size > 48 or name_size > 48 or title_size > 80
            or len(payload) != 5 + ident_size + name_size + title_size
            or (not ident_size or name_size) and outcome != 4):
        return
    request_id = payload[5:5+ident_size].decode("latin1")
    if request_id and not REQUEST_ID.fullmatch(request_id):
        return
    name = payload[5+ident_size:5+ident_size+name_size].decode(errors="replace")
    title = payload[5+ident_size+name_size:].decode(errors="replace")
    data = {"panel_id": panel, "request_id": request_id,
            "outcome": OUTCOMES[outcome], "name": name, "title": title}
    if outcome == 4:
        LOGGER.info("PIN access accepted on %s for %s by %s", panel, title, name or "unnamed PIN")
        async_log_entry(hass, "Button+ Studio", f"{name or 'PIN'} → {title}", domain="buttonplus_studio")
        hass.bus.async_fire("buttonplus_studio_pin_access", data)
    if request_id:
        hass.bus.async_fire(RESULT_EVENT, data)


def panels_from_entities(hass, domain, entity_ids):
    """Resolve Button+ sensor entities to their registered panel identities."""
    entities = entity_registry.async_get(hass)
    devices = device_registry.async_get(hass)
    device_ids = {
        entry.device_id
        for entity_id in entity_ids
        if (entry := entities.async_get(entity_id))
        and entry.domain == "sensor" and entry.platform == domain and entry.device_id
    }
    return {
        panel
        for device_id in device_ids
        if (device := devices.async_get(device_id))
        for integration, panel in device.identifiers
        if integration == domain
    }


async def _resolve_panel(hass, domain, call):
    """Resolve a Home Assistant target to exactly one registered Button+ panel."""
    if "panel_id" in call.data:
        if cv.TARGET_SERVICE_FIELDS.keys() & call.data.keys():
            raise ServiceValidationError("Kies één paneel via de doelkeuze of via panel_id.")
        return call.data["panel_id"]

    entity_ids = await async_extract_entity_ids(call, expand_group=False)
    panels = panels_from_entities(hass, domain, entity_ids)
    if len(panels) != 1:
        raise ServiceValidationError("Kies precies één rechtstreeks gekoppeld paneel.")
    return panels.pop()


def _load_pin_action_description(language):
    """Populate the action picker with names from the packaged Button+ catalogue."""
    description = load_yaml(COMPONENT / "services.yaml")["open_pin_prompt"]
    names = json.loads((COMPONENT / "www" / "pin-icon-names.json").read_text(encoding="utf-8"))
    locale = language.split("-")[0]
    options = [
        {"value": icon, "label": names[icon].get(locale, names[icon]["en"])}
        for icon in INCIDENT_ICON_IDS
    ]
    options.sort(key=lambda option: (option["label"].casefold(), option["value"]))
    description["fields"]["icon"]["selector"]["select"]["options"] = options
    return description


async def register_pin_services(hass, domain):
    """Expose the owner-only PIN action and its icon choices to Home Assistant."""
    description = await hass.async_add_executor_job(_load_pin_action_description, hass.config.language)

    async def open_prompt(call):
        """Send a single prompt and verify the panel's acceptance."""
        studio = active_studio(hass)
        panel = await _resolve_panel(hass, domain, call)
        record = studio.data["panels"].get(panel) if studio else None
        if not record or not studio.transport.record(panel):
            raise ServiceValidationError("Kies een rechtstreeks gekoppeld paneel.")
        firmware = re.fullmatch(r"0\.3\.(\d+)", str(record.get("firmware")))
        if not firmware or int(firmware[1]) < MIN_BUILD:
            raise ServiceValidationError("Werk de paneelfirmware bij voor PIN-schermen.")
        fields = {key: value for key, value in call.data.items() if key != "panel_id" and key not in cv.TARGET_SERVICE_FIELDS}
        payload = encode_request(**fields, language=hass.config.language, firmware_build=int(firmware[1]))
        correlation = payload[1:1+payload[0]]
        async with studio.transport.lock(panel):
            ack = await studio.transport.command(panel, OPEN, payload, ACK,
                                                 lambda reply: reply[1:] == correlation)
        if ack[0]:
            raise ServiceValidationError("Het paneel kon het PIN-scherm niet openen.")

    pin = vol.Any(str, {vol.Required("code"): str, vol.Optional("name", default=""): str})
    schema = vol.All(vol.Schema({
        **cv.TARGET_SERVICE_FIELDS,
        vol.Optional("panel_id"): vol.All(str, vol.Length(min=1, max=64)),
        vol.Required("request_id"): vol.All(str, vol.Length(min=1, max=48)),
        vol.Required("title"): vol.All(str, vol.Length(min=1, max=80)),
        vol.Required("codes"): vol.Any(pin, vol.All([pin], vol.Length(min=1, max=8))),
        vol.Optional("instruction", default=""): vol.All(str, vol.Length(max=80)),
        vol.Optional("attention", default=False): bool,
        vol.Optional("allow_cancel", default=True): bool,
        vol.Required("seconds"): vol.All(int, vol.Range(min=1, max=180)),
        vol.Optional("attempts"): vol.All(int, vol.Range(min=1, max=255)),
        vol.Optional("lockout_minutes"): vol.All(int, vol.Range(min=1, max=255)),
        vol.Optional("icon", default=""): vol.In(("", *INCIDENT_ICON_IDS)),
    }), cv.has_at_least_one_key("panel_id", *cv.TARGET_SERVICE_FIELDS))
    async_register_admin_service(hass, domain, "open_pin_prompt", open_prompt, schema)
    async_set_service_schema(hass, domain, "open_pin_prompt", description)

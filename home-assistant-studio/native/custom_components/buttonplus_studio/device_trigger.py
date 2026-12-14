"""Panel events in the Home Assistant device-trigger picker."""
try:
    import probatio as vol
    from homeassistant.components.homeassistant.triggers import event as event_trigger
except ImportError:
    import voluptuous as vol
    from homeassistant.components.homeassistant import event as event_trigger

from homeassistant.components.device_automation import DEVICE_TRIGGER_BASE_SCHEMA
from homeassistant.components.device_automation.exceptions import InvalidDeviceAutomationConfig
from homeassistant.helpers import device_registry
from homeassistant.helpers.selector import NumberSelector, SelectSelector, TextSelector

from .panel_automation import GESTURES
from .runtime import DOMAIN, active_studio

TRIGGERS = {name: "button" for name in GESTURES.values()} | {
    "page_changed": "page_changed", "sleep_changed": "sleep_changed",
    "button_on": "button_state_changed", "button_off": "button_state_changed",
}
PAGE = NumberSelector({"min": 1, "max": 16, "mode": "box"})
CONNECTOR = NumberSelector({"min": 0, "max": 5, "mode": "box"})
SIDE = SelectSelector({"options": ["left", "right"], "translation_key": "side"})
DESIGN = TextSelector()
TRIGGER_SCHEMA = DEVICE_TRIGGER_BASE_SCHEMA.extend({
    vol.Required("type"): vol.In(TRIGGERS),
    vol.Optional("page"): PAGE,
    vol.Optional("connector"): CONNECTOR,
    vol.Optional("side"): SIDE,
    vol.Optional("design_id"): DESIGN,
    vol.Optional("design_name"): DESIGN,
})


def panel_for(hass, device_id):
    device = device_registry.async_get(hass).async_get(device_id)
    if device:
        return next((panel for integration, panel in device.identifiers if integration == DOMAIN), None)
    return None


async def async_get_triggers(hass, device_id):
    """List triggers supported by the registered panel controller."""
    panel = panel_for(hass, device_id)
    if not panel:
        return []
    studio = active_studio(hass)
    shared = studio is not None and studio.automation.shared(panel)
    return [{"platform": "device", "domain": DOMAIN, "device_id": device_id, "type": kind}
            for kind, event in TRIGGERS.items() if not shared or event != "button"]


async def async_get_trigger_capabilities(hass, config):
    """Expose supported filters for the selected panel trigger."""
    kind = TRIGGERS[config["type"]]
    fields = {}
    if kind != "sleep_changed":
        fields[vol.Optional("page")] = PAGE
    if kind in {"button", "button_state_changed"}:
        fields.update({vol.Optional("connector"): CONNECTOR, vol.Optional("side"): SIDE})
        studio = active_studio(hass)
        panel = panel_for(hass, config["device_id"])
        if not studio or not studio.automation.shared(panel):
            fields.update({vol.Optional("design_id"): DESIGN, vol.Optional("design_name"): DESIGN})
    return {"extra_fields": vol.Schema(fields)}


async def async_attach_trigger(hass, config, action, trigger_info):
    panel = panel_for(hass, config["device_id"])
    if not panel:
        raise InvalidDeviceAutomationConfig("Select a Button+ Studio device.")
    kind = config["type"]
    event = TRIGGERS[kind]
    data = {"panel_id": panel}
    if event == "button":
        data["gesture"] = kind
    elif event == "button_state_changed":
        data["on"] = kind == "button_on"
    for key in ("page", "connector", "side", "design_id", "design_name"):
        if key in config and config[key] != "":
            data[key] = config[key]
    event_config = event_trigger.TRIGGER_SCHEMA({
        "platform": "event", "event_type": f"{DOMAIN}_{event}", "event_data": data,
    })
    return await event_trigger.async_attach_trigger(hass, event_config, action, trigger_info, platform_type="device")

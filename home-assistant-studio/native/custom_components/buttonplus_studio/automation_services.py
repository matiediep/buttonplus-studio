"""Home Assistant actions targeting registered Button+ panel devices."""
from aiohttp import ClientError
import voluptuous as vol

from homeassistant.auth.permissions.const import POLICY_CONTROL, POLICY_READ
from homeassistant.core import SupportsResponse, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError, Unauthorized
from homeassistant.helpers import device_registry, entity_registry

from .runtime import active_studio
from .notification_commands import SCHEMAS as NOTIFICATION_SCHEMAS, update_notification
from .panel_automation import PanelRgbError, REAR_MODES, SLEEP_COMMANDS


def integer(minimum, maximum):
    return vol.All(int, vol.Range(min=minimum, max=maximum))


def brightness(data):
    if not {"main", "mini", "led"}.intersection(data):
        raise vol.Invalid("Specify at least one brightness level.")
    return data


SCHEMAS = {
    **NOTIFICATION_SCHEMAS,
    "restart_panel": {},
    "set_sleep": {vol.Required("mode"): vol.In(SLEEP_COMMANDS)},
    "set_page": {
        vol.Optional("command", default="index"): vol.In(("index", "first", "next", "previous")),
        vol.Optional("index"): integer(1, 64),
    },
    "set_button": {
        vol.Required("connector"): integer(1, 5),
        vol.Optional("side", default="both"): vol.In(("left", "right", "both")),
        vol.Required("on"): bool,
        vol.Optional("page"): integer(1, 64),
    },
    "set_brightness": {vol.Optional(key): integer(0, 100) for key in ("main", "mini", "led")},
    "set_auto_dim": {vol.Required("mode"): vol.In(("auto", "fixed"))},
    "set_rear_lighting": {
        vol.Required("mode"): vol.In(REAR_MODES),
        vol.Optional("color"): vol.Match(r"#[a-fA-F0-9]{6}\Z"),
        vol.Optional("percent"): integer(0, 100),
    },
    "set_info": {vol.Required("info"): vol.All(str, vol.Length(max=1024))},
    "get_status": {},
    "deploy_design": {vol.Optional("reapply", default=False): bool},
}


@callback
def register_services(hass, domain):
    def handler(action):
        async def run(call):
            studio = active_studio(hass)
            if not studio:
                raise ServiceValidationError("Button+ Studio is not configured.")
            fields = dict(call.data)
            device = device_registry.async_get(hass).async_get(fields.pop("device_id"))
            panel = next((key for integration, key in device.identifiers if integration == domain), None) if device else None
            if not panel or not studio.automation.controllable(panel):
                raise ServiceValidationError("Select a paired or Homey-shared Button+ panel.")
            if user_id := call.context.user_id:
                user = await hass.auth.async_get_user(user_id)
                entity_id = entity_registry.async_get(hass).async_get_entity_id("sensor", domain, f"{panel}_page")
                policy = POLICY_READ if action == "get_status" else POLICY_CONTROL
                if not user or not (user.is_admin or action != "deploy_design" and entity_id
                                    and user.permissions.check_entity(entity_id, policy)):
                    raise Unauthorized(context=call.context, entity_id=entity_id, permission=policy)
            try:
                if action == "deploy_design":
                    if studio.automation.shared(panel):
                        outcome = await studio.shared_control.deploy(panel, reapply=fields["reapply"])
                    else:
                        await studio.deploy_saved_design(panel)
                        outcome = {"status": "placed"}
                    if not call.return_response:
                        return None
                    controller = "Homey" if studio.automation.shared(panel) else "Home Assistant"
                    name = device.name_by_user or device.name or panel
                    message = (f"Het opgeslagen ontwerp is al actief op {name}."
                               if outcome["status"] == "already_active"
                               else f"{controller} heeft het opgeslagen ontwerp op {name} geplaatst.")
                    return {**outcome, "controller": controller, "panel": name, "message": message}
                async with studio.transport.lock(panel):
                    if action in NOTIFICATION_SCHEMAS:
                        return await update_notification(studio.automation, panel, action, fields)
                    return await getattr(studio.automation, action)(panel, **fields)
            except PanelRgbError as error:
                raise ServiceValidationError(str(error), translation_domain=domain,
                                             translation_key=error.translation_key) from error
            except ValueError as error:
                raise ServiceValidationError(str(error)) from error
            except (ClientError, OSError) as error:
                raise HomeAssistantError(str(error) or "The panel did not respond.") from error
        return run

    for action, fields in SCHEMAS.items():
        schema = vol.Schema({vol.Required("device_id"): str, **fields})
        if action == "set_brightness":
            schema = vol.All(schema, brightness)
        response = {"get_status": SupportsResponse.ONLY,
                    "deploy_design": SupportsResponse.OPTIONAL}.get(action, SupportsResponse.NONE)
        hass.services.async_register(domain, action, handler(action), schema=schema, supports_response=response)

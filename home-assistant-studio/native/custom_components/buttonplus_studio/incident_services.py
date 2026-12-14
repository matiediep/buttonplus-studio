"""Actions for user-defined incidents on local designs or a shared Homey panel."""
from aiohttp import ClientError
import voluptuous as vol

from homeassistant.core import SupportsResponse
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import device_registry
from homeassistant.helpers.service import async_register_admin_service

from .runtime import active_studio
from .incident_model import INCIDENT_ICON_IDS, MANUAL_CATEGORIES


def register_incident_services(hass, domain):
    """Register validated incident commands for administrators and automations."""
    async def update(call):
        """Route the action to the controller that owns the incident."""
        studio = active_studio(hass)
        if studio is None:
            raise ServiceValidationError("Button+ Studio is not configured.")
        data = dict(call.data)
        device_id = data.pop("device_id", None)
        if device_id is None:
            await studio.incidents.set_custom(**data)
            return {} if call.return_response else None
        device = device_registry.async_get(hass).async_get(device_id)
        panel = next((key for integration, key in device.identifiers if integration == domain), None) if device else None
        if not panel:
            raise ServiceValidationError("Kies een via Homey gedeeld Button+-paneel.")
        incident_id = data.pop("incident_id")
        try:
            outcome = await studio.shared_control.set_incident(panel, incident_id, data or None)
        except ValueError as error:
            raise ServiceValidationError(str(error)) from error
        except (ClientError, OSError) as error:
            raise HomeAssistantError("De ontvangst op het Homey-paneel kon niet worden bevestigd.") from error
        return outcome if call.return_response else None

    identity = {vol.Required("incident_id"): vol.All(
        str, vol.Strip, vol.Match(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,119}\Z"),
    ), vol.Optional("device_id"): str}
    report = vol.Schema({
        **identity,
        vol.Required("title"): vol.All(str, vol.Strip, vol.Length(min=1, max=120)),
        vol.Optional("detail", default=""): vol.All(str, vol.Strip, vol.Length(max=250)),
        vol.Optional("category", default="custom"): vol.In(MANUAL_CATEGORIES),
        vol.Optional("severity", default="normal"): vol.In(("normal", "urgent")),
        vol.Optional("icon", default=""): vol.All(
            str, vol.Strip, vol.In(("", *INCIDENT_ICON_IDS), msg="Select a built-in Button+ Studio icon ID."),
        ),
    })
    async_register_admin_service(hass, domain, "report_incident", update, report, SupportsResponse.OPTIONAL)
    async_register_admin_service(hass, domain, "withdraw_incident", update, vol.Schema(identity), SupportsResponse.OPTIONAL)

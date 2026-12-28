# SPDX-License-Identifier: GPL-3.0-only
"""Button+ Studio integration loaded by Home Assistant Core."""
from __future__ import annotations

from pathlib import Path
import logging

import voluptuous as vol
from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.exceptions import ConfigEntryNotReady
from homeassistant.helpers.storage import Store

from .automation_services import register_services
from .runtime import DOMAIN, active_studio
from .studio import VERSION, Studio
from .usb_setup import UsbSetupView
from .incident_services import register_incident_services
from .pin_prompts import register_pin_services

LOGGER = logging.getLogger(__name__)
STATIC = "/buttonplus_studio_assets"
PLATFORMS = (Platform.SENSOR, Platform.BINARY_SENSOR, Platform.BUTTON)


@websocket_api.websocket_command({
    vol.Required("type"):"buttonplus_studio/request",
    vol.Required("method"):vol.In(("GET","POST")),
    vol.Required("route"):str,
    vol.Optional("body",default={}):dict,
})
@websocket_api.require_admin
@websocket_api.async_response
async def studio_request(hass,connection,msg):
    """Dispatch an admin Studio request to the loaded controller."""
    studio = active_studio(hass)
    if not studio:
        connection.send_error(msg["id"],"unavailable","Button+ Studio is niet geconfigureerd.")
        return
    try:
        result=await studio.dispatch(msg["method"],msg["route"],msg["body"])
    except (ValueError,KeyError,TypeError,TimeoutError,OSError) as error:
        connection.send_error(msg["id"],"studio_error",str(error) or "Het paneel reageerde niet op tijd.")
    except Exception:
        LOGGER.exception("Button+ Studio request failed")
        connection.send_error(msg["id"],"studio_error","De Button+ Studio-aanvraag is mislukt. Raadpleeg het Home Assistant-logboek.")
    else:
        connection.send_result(msg["id"],result)


async def async_setup(hass, config):
    """Register process-wide Studio routes and actions once."""
    data=hass.data.setdefault(DOMAIN,{})
    if not data.get("registered"):
        await hass.http.async_register_static_paths([StaticPathConfig(STATIC,str(Path(__file__).parent/"www"),False)])
        websocket_api.async_register_command(hass,studio_request)
        hass.http.register_view(UsbSetupView)
        register_services(hass, DOMAIN)
        register_incident_services(hass, DOMAIN)
        await register_pin_services(hass, DOMAIN)
        data["registered"]=True
    return True


async def async_setup_entry(hass, entry: ConfigEntry[Studio]):
    """Start the controller and expose its entities and sidebar."""
    store = Store(hass, 1, DOMAIN, private=True, atomic_writes=True, serialize_in_event_loop=False)
    studio = Studio(hass, entry, store)
    panel_registered = False
    try:
        try:
            await studio.start()
            retry_store = Store(hass, 1, f"{DOMAIN}.retry.{entry.entry_id}", private=True, atomic_writes=True)
            await studio.transport.restore_retries(retry_store, entry.data["address"])
        except OSError as error:
            raise ConfigEntryNotReady("Button+ Studio could not start its controller") from error
        entry.runtime_data = studio
        await panel_custom.async_register_panel(
            hass, frontend_url_path="buttonplus-studio", webcomponent_name="buttonplus-native-studio",
            module_url=STATIC+f"/sidebar.js?ha={VERSION}", sidebar_title="Button+ Studio",
            sidebar_icon="mdi:gesture-tap-button", require_admin=True,
        )
        panel_registered = True
        await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    except BaseException:
        if panel_registered:
            frontend.async_remove_panel(hass, "buttonplus-studio")
        await studio.close()
        raise
    return True


async def async_unload_entry(hass, entry: ConfigEntry[Studio]):
    """Unload the entities, detach the sidebar and release the entry runtime."""
    if not await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        return False
    try:
        frontend.async_remove_panel(hass, "buttonplus-studio")
    finally:
        await entry.runtime_data.close()
    return True


async def async_remove_entry(hass, entry):
    """Remove temporary pairing credentials when the integration is removed."""
    await Store(hass, 1, f"{DOMAIN}.retry.{entry.entry_id}", private=True).async_remove()

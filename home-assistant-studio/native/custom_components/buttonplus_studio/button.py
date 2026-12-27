"""Manual restart for paired and delegated Button+ panels."""
from aiohttp import ClientError
from homeassistant.components.button import ButtonDeviceClass, ButtonEntity
from homeassistant.exceptions import HomeAssistantError

from .panel_entity import PanelEntity, setup_entities


async def async_setup_entry(hass, entry, async_add_entities):
    """Follow panel registration and removal through the shared entity lifecycle."""
    setup_entities(hass, entry, async_add_entities, lambda automation, panel: [
        PanelRestart(automation, panel, "restart"),
    ])


class PanelRestart(PanelEntity, ButtonEntity):
    """Expose one restart button on the existing panel device."""

    _attr_device_class = ButtonDeviceClass.RESTART

    async def async_press(self):
        """Use the same locked command as the restart action."""
        try:
            async with self.automation.transport.lock(self.panel):
                await self.automation.restart_panel(self.panel)
        except (ClientError, OSError, ValueError) as error:
            raise HomeAssistantError(str(error) or "The panel did not respond.") from error

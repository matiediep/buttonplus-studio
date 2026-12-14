"""Shared lifecycle for automation entities on paired panels."""
from homeassistant.core import callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import Entity

from .panel_automation import SIGNAL_PANEL_ADDED, SIGNAL_PANEL_REMOVED, SIGNAL_PANEL_STATE

from .runtime import DOMAIN


@callback
def setup_entities(hass, entry, async_add_entities, factory):
    """Register entities from this config entry and subscribe while it is loaded."""
    studio = entry.runtime_data
    entities = {}

    @callback
    def add(panel):
        if panel in entities or not studio.automation.controllable(panel):
            return
        entities[panel] = factory(studio.automation, panel)
        async_add_entities(entities[panel])

    @callback
    def remove(panel):
        for entity in entities.pop(panel, ()):
            if entity.hass is not None:
                studio.spawn(entity.async_remove())

    entry.async_on_unload(async_dispatcher_connect(hass, SIGNAL_PANEL_ADDED, add))
    entry.async_on_unload(async_dispatcher_connect(hass, SIGNAL_PANEL_REMOVED, remove))
    for panel in studio.data["panels"].keys() | studio.shared_control.panels.keys():
        add(panel)


class PanelEntity(Entity):
    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, automation, panel, key):
        self.automation = automation
        self.panel = panel
        self._attr_unique_id = f"{panel}_{key}"
        self._attr_translation_key = key
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, panel)})

    async def async_added_to_hass(self):
        await super().async_added_to_hass()
        self.async_on_remove(async_dispatcher_connect(self.hass, SIGNAL_PANEL_STATE, self._changed))

    @callback
    def _changed(self, panel):
        if panel == self.panel:
            self.async_write_ha_state()

"""Confirmed sleep and automatic sleep status for paired panels."""
from homeassistant.components.binary_sensor import BinarySensorEntity

from .panel_entity import PanelEntity, setup_entities


async def async_setup_entry(hass, entry, async_add_entities):
    setup_entities(hass, entry, async_add_entities, lambda automation, panel: [
        PanelSleep(automation, panel, "asleep", 0), PanelSleep(automation, panel, "automatic_sleep", 1),
        PanelAutoDimming(automation, panel),
    ])


class PanelSleep(PanelEntity, BinarySensorEntity):
    def __init__(self, automation, panel, key, index):
        super().__init__(automation, panel, key)
        self.index = index

    @property
    def available(self):
        return self.panel in self.automation.sleep

    @property
    def is_on(self):
        if value := self.automation.sleep.get(self.panel):
            return value[self.index]
        return None

    @property
    def extra_state_attributes(self):
        if value := self.automation.sleep.get(self.panel):
            return {"sleep_mode": value[2]}
        return None


class PanelAutoDimming(PanelEntity, BinarySensorEntity):
    def __init__(self, automation, panel):
        super().__init__(automation, panel, "auto_dim")

    @property
    def available(self):
        return self.is_on is not None

    @property
    def is_on(self):
        return self.automation.metrics.get(self.panel, {}).get("auto_dim")

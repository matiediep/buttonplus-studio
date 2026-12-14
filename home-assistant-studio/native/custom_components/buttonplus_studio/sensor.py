"""The active page and its runtime panel information."""
from homeassistant.components.sensor import SensorDeviceClass, SensorEntity
from homeassistant.const import LIGHT_LUX, PERCENTAGE, UnitOfTemperature

from .panel_entity import PanelEntity, setup_entities
from .studio import temperature_offset


async def async_setup_entry(hass, entry, async_add_entities):
    setup_entities(hass, entry, async_add_entities, lambda automation, panel: [
        PanelPage(automation, panel),
        PanelMetric(automation, panel, "temperature", UnitOfTemperature.CELSIUS, SensorDeviceClass.TEMPERATURE),
        PanelMetric(automation, panel, "illuminance", LIGHT_LUX, SensorDeviceClass.ILLUMINANCE),
        PanelMetric(automation, panel, "main_brightness", PERCENTAGE),
        PanelMetric(automation, panel, "mini_brightness", PERCENTAGE),
        PanelMetric(automation, panel, "main_actual", PERCENTAGE),
        PanelMetric(automation, panel, "mini_actual", PERCENTAGE),
        PanelRearMode(automation, panel),
    ])


class PanelPage(PanelEntity, SensorEntity):
    def __init__(self, automation, panel):
        super().__init__(automation, panel, "page")

    @property
    def available(self):
        return self.panel in self.automation.pages

    @property
    def native_value(self):
        if value := self.automation.pages.get(self.panel):
            return value[0]
        return None

    @property
    def extra_state_attributes(self):
        _, count = self.automation.pages.get(self.panel, (None, None))
        button_states = self.automation.buttons.get(self.panel, {})
        return {"page_count": count, "info": self.automation.info.get(self.panel, ""),
                "button_states": {str(button): on for (page, button), on in button_states.items()
                                  if page == self.native_value}}


class PanelMetric(PanelEntity, SensorEntity):
    def __init__(self, automation, panel, key, unit, device_class=None):
        super().__init__(automation, panel, key)
        self.key = key
        self._attr_native_unit_of_measurement = unit
        self._attr_device_class = device_class

    @property
    def available(self):
        return self.native_value is not None

    @property
    def native_value(self):
        value = self.automation.metrics.get(self.panel, {}).get(self.key)
        if value is not None and self.key == "temperature":
            return round(value + temperature_offset(self.automation.studio.data["panels"].get(self.panel, {})), 2)
        return value


class PanelRearMode(PanelEntity, SensorEntity):
    def __init__(self, automation, panel):
        super().__init__(automation, panel, "rear_mode")

    @property
    def available(self):
        return self.panel in self.automation.rear

    @property
    def native_value(self):
        return self.automation.rear.get(self.panel, {}).get("mode")

    @property
    def extra_state_attributes(self):
        state = self.automation.rear.get(self.panel, {})
        return {key: state[key] for key in ("color", "percent", "actual") if key in state}

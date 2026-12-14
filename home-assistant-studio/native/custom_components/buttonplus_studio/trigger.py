"""PIN completion trigger for the Home Assistant target picker."""
import probatio as vol

from homeassistant.core import callback
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.target import TargetEntityChangeTracker, TargetSelection
from homeassistant.helpers.trigger import Trigger

from .pin_prompts import RESULT_EVENT, panels_from_entities
from .runtime import DOMAIN

_SCHEMA = vol.Schema({
    vol.Required("target"): vol.All(
        vol.Schema(cv.TARGET_FIELDS), cv.has_at_least_one_key(*cv.TARGET_ID_KEYS),
    ),
})
_RESULT_FIELDS = ("panel_id", "request_id", "outcome", "name", "title")


class _PinTargets(TargetEntityChangeTracker):
    """Track the panel identities behind the selected Home Assistant targets."""

    def __init__(self, hass, target):
        super().__init__(hass, TargetSelection(target), lambda entity_ids: entity_ids)
        self.panels = set()

    @callback
    def _handle_entities_update(self, tracked_entities):
        """Refresh panel identities when a selected target changes."""
        self.panels = panels_from_entities(self._hass, DOMAIN, tracked_entities)


class PinPromptResultTrigger(Trigger):
    """Start an automation when a targeted panel completes a PIN request."""

    @classmethod
    async def async_validate_config(cls, hass, config):
        """Require a Home Assistant panel target."""
        return _SCHEMA(config)

    def __init__(self, hass, config):
        super().__init__(hass, config)
        self._targets = _PinTargets(hass, config.target)

    async def async_attach_runner(self, run_action, did_not_trigger=None):
        """Forward completion fields for the selected panels and detach on reload."""
        stop_tracking = await self._targets.async_setup()

        @callback
        def completed(event):
            """Pass the correlated result to the automation."""
            data = event.data
            if data.get("panel_id") in self._targets.panels and data.get("request_id"):
                fields = {key: data.get(key, "") for key in _RESULT_FIELDS}
                run_action(fields, "PIN screen finished", event.context)

        stop_listening = self._hass.bus.async_listen(RESULT_EVENT, completed)

        @callback
        def remove():
            """Unsubscribe from PIN results and registry changes."""
            stop_listening()
            stop_tracking()

        return remove


async def async_get_triggers(hass):
    """Register PIN completion in the automation editor."""
    return {"pin_prompt_finished": PinPromptResultTrigger}

"""Home Assistant config-entry lookup and Studio runtime lifecycle."""
import asyncio
from datetime import timedelta

from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import EVENT_STATE_CHANGED
from homeassistant.helpers.event import async_track_time_interval, async_track_utc_time_change

from .controller_network import _apply_address, _current

DOMAIN = "buttonplus_studio"


def active_studio(hass):
    """Return the controller of the loaded Button+ Studio entry, if available."""
    return next((entry.runtime_data for entry in hass.config_entries.async_entries(DOMAIN)
                 if entry.state is ConfigEntryState.LOADED), None)


class StudioRuntime:
    """Start and stop the native controller's listeners, tasks and connections."""

    def __init__(self, studio):
        """Own listener removals once each resource is registered."""
        self.studio = studio
        self.listeners = []

    async def start(self):
        """Start native connections, event subscriptions and periodic recovery."""
        from homeassistant.components.energy.data import async_get_manager

        studio = self.studio
        hass = studio.hass
        studio.energy_manager = await async_get_manager(hass)
        await studio.transport.start()
        # Resolve before restoring pending pairings, without waiting for remote peers.
        _apply_address(studio, await _current(hass, studio.entry.data))
        studio.spawn_background(studio.peers.watch_address())
        from .media_artwork import observe
        studio.spawn_background(observe(studio))
        from .camera_images import observe as observe_cameras
        studio.spawn_background(observe_cameras(studio))
        await studio.diagnostics.start()
        self.listeners.append(hass.bus.async_listen(EVENT_STATE_CHANGED, studio.entity_changed))
        self.listeners.append(async_track_time_interval(hass, studio.refresh_clock, timedelta(seconds=15)))
        self.listeners.append(async_track_utc_time_change(hass, studio.live_values.refresh_price_clock, second=0))
        for panel in studio.data["panels"]:
            if record := studio.transport.record(panel):
                studio.register(record)
        for panel in studio.controller_links.direct_panels():
            studio.queue_direct_values(panel, initial=True)
        self.listeners.append(async_track_time_interval(hass, studio.automation.poll, timedelta(seconds=30)))
        await studio.firmware.start()
        await studio.homey_status.start(studio.spawn_background)
        studio.shared_control.schedule()

    async def close(self):
        """Unsubscribe before cancelling tasks and close resources after a partial start."""
        studio = self.studio
        while self.listeners:
            self.listeners.pop()()
        tasks = tuple(studio.tasks)
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        studio.placement.clear()
        try:
            studio.mqtt.close()
        finally:
            try:
                await studio.transport.close()
            finally:
                await studio.diagnostics.close()

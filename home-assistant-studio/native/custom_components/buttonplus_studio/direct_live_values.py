"""Authorized live-value delivery to a Homey-managed panel."""
import logging
import re

from aiohttp import ClientError
from homeassistant.components.dhcp.helpers import async_discovered_service_info

from .pairing import local_ipv4
from .value_delivery import RejectedValues
from .values import (binding_value, cover_state_reading, cover_state_source, derived_sources,
                     energy_flow_reading, energy_flow_source, is_audio_label, solar_reading,
                     solar_source, wire_text)

LOGGER = logging.getLogger(__name__)


class DirectLiveValues:
    """Track updates for shared-panel bindings and their acknowledged lease values."""

    def __init__(self, studio):
        """Own shared-panel pending work and the last confirmed value per field."""
        self.studio = studio
        self.direct_live_tasks = {}
        self.direct_value_windows = {}
        self.direct_live_values = {}
        self.pending = {}

    def dependencies(self, row):
        """Collect underlying sources for a shared display field."""
        return {source for binding in self.studio.binding_sources(row) for source in derived_sources(binding)}

    def entity_changed(self, entity, area):
        """Refresh only shared fields affected by the changed HA source."""
        links = self.studio.controller_links
        for panel in links.direct_panels():
            entry = links.direct_input(panel)
            matches = {source for row in entry["rows"] for source in self.dependencies(row)
                       if self.studio.entity_for(source) == entity
                       or (area and self.studio.controller_links.template_target(source) == "studio-light-room:" + area)}
            if matches:
                self.queue_direct_values(panel, live=True, sources=matches)

    def queue_direct_values(self, panel, *, initial=False, live=False, sources=None):
        """Queue one coalesced update for a shared panel."""
        self.studio.note_value_change(panel, self.direct_value_windows, initial, live)
        if panel in self.pending:
            previous = self.pending[panel]
            sources = None if previous is None or sources is None else previous | sources
        self.pending[panel] = sources
        if panel in self.direct_live_tasks:
            return
        task = self.studio.spawn(self.flush_direct_values(panel))
        self.direct_live_tasks[panel] = task


    async def flush_direct_values(self, panel):
        """Send while changes are pending for the shared panel."""
        try:
            while panel in self.direct_value_windows:
                await self.studio.wait_value_window(panel, self.direct_value_windows)
                await self.send_direct_values(panel, self.pending.pop(panel))
        finally:
            self.direct_live_tasks.pop(panel, None)
            self.direct_value_windows.pop(panel, None)
            self.pending.pop(panel, None)


    async def recover_direct_address(self, panel, entry, payload):
        """Verify and store a changed address after acknowledged delivery."""
        candidates = set()
        for device in async_discovered_service_info(self.studio.hass):
            mac = device.macaddress.replace(":", "").lower()
            if not re.fullmatch(r"[a-f0-9]{12}", mac) or not mac.endswith(panel) or entry.get("mac", mac) != mac:
                continue
            try:
                candidates.add((mac, local_ipv4(device.ip)))
            except ValueError:
                continue
        if len(candidates) != 1:
            return False
        (mac, address), = candidates
        if address == entry["address"] or self.studio.controller_links.direct_input(panel) is not entry:
            return False
        try:
            await self.studio.transport.send_live_values(panel, {**entry, "address": address}, payload)
            if not await self.studio.controller_links.confirm_direct_address(panel, entry, address, mac):
                return False
            for key in [key for key in self.direct_live_values if key[0] == panel]:
                del self.direct_live_values[key]
            return True
        except (ValueError, OSError, TimeoutError, ClientError):
            LOGGER.debug("Could not recover the address for direct Button+ values on %s", panel)
            return False


    async def send_direct_values(self, panel, sources=None):
        """Send authorized values directly to a Homey-owned panel."""
        entry = self.studio.controller_links.direct_input(panel)
        if not entry or not self.studio.peers.has_peer(entry["peer"]):
            return
        now = self.studio.hass.loop.time()
        rooms = {}
        records, updates = [], {}
        for row in entry["rows"]:
            if row.get("mediaArt"):
                continue
            record = self.studio.controller_links.direct_input(panel)
            if record is not entry or not self.studio.controller_links.allow_direct_binding(panel, entry["peer"], row):
                return
            if sources is not None and sources.isdisjoint(self.dependencies(row)):
                continue

            def read(source):
                """Resolve the sources needed for one shared display field."""
                if refs := cover_state_source(source):
                    return cover_state_reading(refs, read)
                if spec := energy_flow_source(source):
                    return energy_flow_reading(spec, read)
                if spec := solar_source(source):
                    return solar_reading(spec, read)
                return self.studio.devices.reading(source, rooms)[1] or {}

            source, reference = self.studio.binding_sources(row)
            limit = 192 if is_audio_label(row) else 48
            reading = read(source)
            if row.get("dynamic"):
                self.studio.live_values.remember(row, source, reading)
            encoded = wire_text(binding_value(row, reading, read(reference), (), self.studio.hass.config.language, limit), limit)
            field = row["id"]
            cache_key = (panel, field)
            previous = self.direct_live_values.get(cache_key)
            if previous and previous[:2] == (entry["token"], encoded) and now - previous[2] < 60:
                continue
            identifier = bytes([field]) if field <= 255 else b"\x00" + field.to_bytes(2, "little")
            records.append(identifier + bytes([len(encoded)]) + encoded)
            updates[cache_key] = (entry["token"], encoded, now)
        if not records:
            return
        try:
            await self.studio.transport.send_live_values(panel, entry, records)
        except RejectedValues as error:
            if not error.fields:
                return
            for field in error.fields:
                updates.pop((panel, field), None)
        except (ValueError, OSError, TimeoutError, ClientError):
            if not await self.recover_direct_address(panel, entry, records):
                return
        if self.studio.controller_links.direct_input(panel) is entry:
            self.direct_live_values.update(updates)

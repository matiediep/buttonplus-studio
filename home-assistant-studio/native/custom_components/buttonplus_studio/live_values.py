"""Live display bindings and paced initial synchronization for local panels."""
import asyncio
from collections import deque
from dataclasses import dataclass
import logging
from urllib.parse import quote

from aiohttp import ClientError

from .binding_index import BindingIndex
from .catalogue import room_id
from .energy_prices import is_price_clock_source, is_price_source
from .firmware_packages import build
from .media_groups import group_numbers
from .mqtt_sources import source_config as mqtt_source
from .transport import VALUE_BATCH_BUILD
from .value_delivery import FULL_UTF8_BUILD, deliver_values, legacy_text
from .values import (dynamic_key, BATTERY_SOURCES, CLOCK_SOURCES, ENERGY_FORMATS, binding_value,
                     cover_state_reading, cover_state_source, derived_sources,
                     energy_flow_reading, energy_flow_source, is_audio_label, number,
                     solar_reading, solar_source, wire_text)
from .weather_history import is_history_source
from .waste_schedule import is_waste_source

LOGGER = logging.getLogger(__name__)


def vehicle_caption(row, reading, choice, panel):
    """Show only this panel's pending choice, otherwise the reported vehicle target."""
    if choice and choice["panel"] == panel:
        return f"{choice['value']}%"
    value = number((reading or {}).get("value"))
    return f"{int(value + .5)}%" if value is not None and 0 <= value <= 100 else row["carLabel"]


def initial_value_page(state, panel, page_number):
    """Return the active layout kind and its referenced bindings."""
    layout = next((row for row in state.get("panels", ()) if row["id"] == panel), {})
    pages = [page for page in layout.get("pages", ()) if page.get("enabled")]
    if not pages:
        return None, set()
    page = pages[page_number - 1] if 1 <= page_number <= len(pages) else next(
        (page for page in pages if page["id"] == layout.get("startPageId")), pages[0])
    template = next((row for row in state.get("pageTemplates", ()) if row["id"] == page.get("templateId")), {})
    face = template if template.get("kind") in {"fixed", "switch"} else page
    screen_id = face.get("screen")
    screen = next((row for row in state.get("screens", ()) if row["id"] == screen_id), {})
    elements = [*screen.get("elements", ()), *(row for row in state.get("globalElements", ())
                if screen_id and screen_id not in row.get("hiddenOnScreens", ()))]
    modules = [row for row in state.get("modules", ()) if row["id"] in face.get("modules", ())]
    sources = set()

    def collect(value):
        if isinstance(value, str):
            if "|" in value:
                sources.add(value)
        elif isinstance(value, (list, tuple, dict)):
            for child in value.values() if isinstance(value, dict) else value:
                collect(child)

    collect((elements, screen.get("mainButtons"), modules, page.get("devices"), face.get("mediaImages"), template))
    return template.get("kind", "fixed"), sources


@dataclass(slots=True)
class SwitchIconPreview:
    """Keep the requested face and its expiry bound to one confirmed design."""

    design: dict
    on: bool
    deadline: asyncio.Task


class LiveValues:
    """Own local panel binding selection, delivery and confirmed value state."""

    def __init__(self, studio):
        """Keep unsent work and acknowledged values within the controller lifetime."""
        self.studio = studio
        self.pose = {}
        self.rejected_values = {}
        self.history = {}
        self.pending_values = {}
        self.value_windows = {}
        self.initial_value_jobs = {}
        self.initial_value_groups = (deque(), deque())
        self.initial_value_task = None
        self.pending_panel_weather = set()
        self.indexes = {}
        self.switch_icons = {}

    def preview_switch_icons(self, panel, source, on):
        """Show the requested selector on this panel without changing the source reading."""
        index = self.index("applied", panel)
        if not index or not any(row.get("source") == source and (row.get("dynamic") or {}).get("selector")
                                for row in index.select(None, {source})):
            return None
        key = panel, source
        self._clear_switch_icon(key)

        def cancel():
            """Revert only this request, preserving any newer command or device event."""
            if self.switch_icons.get(key) is preview:
                self._clear_switch_icon(key)
                if self.studio.confirmed_design(panel) is index.design:
                    self.queue_source_values(panel, {source}, live=True)

        async def expire():
            """Bound the preview if the device never reports its state."""
            await asyncio.sleep(15)
            cancel()

        preview = SwitchIconPreview(index.design, on, self.studio.spawn_background(expire()))
        self.switch_icons[key] = preview
        self.queue_source_values(panel, {source}, live=True)
        return cancel

    def _clear_switch_icon(self, key):
        """Release one pending icon deadline when its source is authoritative again."""
        if preview := self.switch_icons.pop(key, None):
            if preview.deadline is not asyncio.current_task():
                preview.deadline.cancel()

    def remember(self, row, source, reading):
        """Keep distinct source values in this controller's store, never in the design."""
        style = row.get("dynamic")
        if not style or not (style.get("selector") or style.get("remember")) or len(source) > 2048:
            return
        value = dynamic_key(reading.get("value"))
        if not value:
            return
        records = self.studio.data.setdefault("recentValues", [])
        record = next((entry for entry in records if entry["source"] == source), None)
        if record and record["values"][0] == value:
            return
        if record:
            records.remove(record)
        previous = record["values"] if record else []
        records.insert(0, {"source": source, "values": [value] + [v for v in previous if v != value][:15]})
        del records[64:]
        if not getattr(self, "_recent_pending", False):
            self._recent_pending = True
            self.studio.spawn(self._save_recent())

    async def _save_recent(self):
        """Coalesce bursts of changes without delaying live panel updates."""
        await asyncio.sleep(5)
        self._recent_pending = False
        await self.studio.save()

    async def recent(self, body):
        """Return or forget the current installation's history for one source."""
        records = self.studio.data.get("recentValues", [])
        record = next((r for r in records if r["source"] == body.get("source")), None)
        if record and body.get("clear") is True:
            records.remove(record)
            await self.studio.save()
            record = None
        return {"values": record["values"] if record else []}

    def invalidate(self, panel, field=None, *, clear_history=False):
        """Forget acknowledgements that no longer describe the panel's display."""
        if field is None:
            self.pose = {key: value for key, value in self.pose.items() if key[0] != panel}
        else:
            self.pose.pop((panel, field), None)
        if clear_history:
            for key in tuple(self.switch_icons):
                if key[0] == panel:
                    self._clear_switch_icon(key)
            self.history.pop(panel, None)
            self.indexes.pop(("applied", panel), None)
            self.indexes.pop(("placements", panel), None)

    def refresh_periodic(self):
        """Refresh only sources that depend on a timer or an unfinished placement."""
        def periodically_updated(source):
            """Identify data whose source may not emit a Home Assistant state event."""
            return ((source.startswith("studio-system|") and source not in CLOCK_SOURCES)
                    or self.studio.weather.is_source(source) or is_history_source(source) or is_waste_source(source)
                    or (is_price_source(source) and not is_price_clock_source(source))
                    or source in BATTERY_SOURCES or room_id(source.split("|")[0]))

        for panel in self.studio.data["applied"]:
            self.queue_source_values(panel, {source for source in self.index("applied", panel).dependencies
                                             if periodically_updated(source)})
        for panel in self.studio.data["placements"]:
            self.queue_values(panel)

    def dependencies(self, row):
        """Return underlying dependencies of a binding."""
        return {dependency for source in self.studio.binding_sources(row) for dependency in derived_sources(source)}


    def index(self, collection, panel):
        """Reuse only a projection belonging to the current snapshot object."""
        key = collection, panel
        design = self.studio.data[collection].get(panel)
        if design is None:
            self.indexes.pop(key, None)
            return None
        index = self.indexes.get(key)
        if index is None or index.design is not design:
            index = self.indexes[key] = BindingIndex(self.studio, panel, design, self.dependencies)
        return index

    def entity_changed(self, entity, area, group_changed, mute_peers=()):
        """Route state changes only to panels with matching local bindings."""
        data = self.studio.data
        indexes = {panel: tuple(index for collection in ("applied", "placements")
                                if (index := self.index(collection, panel)) is not None)
                   for panel in data["applied"].keys() | data["placements"].keys()}
        # Forget previous snapshots of panels no longer in either collection.
        for key in self.indexes.keys() - {(collection, panel) for collection in ("applied", "placements")
                                          for panel in data[collection]}:
            self.indexes.pop(key)
        battery_event = entity.startswith("sensor.") and any(
            index.battery for panel_indexes in indexes.values() for index in panel_indexes
        ) and any(entity in (charge[0], discharge[0], level)
                  for charge, discharge, level, _ in self.studio.battery_inputs())
        for panel, panel_indexes in indexes.items():
            sources = set()
            for index in panel_indexes:
                sources.update(index.by_entity.get(entity, ()), index.by_area.get(area, ()))
                if self.switch_icons:
                    for source in index.by_entity.get(entity, ()):
                        self._clear_switch_icon((panel, source))
                for peer in mute_peers:
                    sources.update(source for source in index.by_entity.get(peer, ())
                                   if "|sonos_group_mute." in source)
                if battery_event:
                    sources.update(index.battery)
                if group_changed:
                    target = next((item for item in index.design.get("state", {}).get("panels", ())
                                   if item["id"] == panel), {})
                    if any(peer["id"] == entity for _, device in self.studio.media_devices(target)
                           for peer in device.get("groups", ())):
                        # Reconcile the group with existing code even when older persisted metadata is incomplete.
                        self.studio.queue_values(panel, live=True)
                        break
            else:
                self.queue_source_values(panel, sources, live=True)

    def mqtt_changed(self, panel):
        """Queue changed MQTT sources for a panel."""
        sources = {source for collection in ("applied", "placements")
                   if (index := self.index(collection, panel)) is not None
                   for source in index.dependencies if mqtt_source(source)}
        self.queue_source_values(panel, sources, live=True)


    async def refresh_price_clock(self,_):
        """Refresh the controller clock and minute-dependent energy prices."""
        def minute_source(source):
            return source in CLOCK_SOURCES or is_price_clock_source(source)

        for panel in self.studio.data["applied"]:
            self.queue_source_values(panel, {source for source in self.index("applied", panel).dependencies
                                             if minute_source(source)})


    def queue_values(self, panel, *, initial=False, live=False):
        """Schedule initial synchronization or a complete update."""
        if initial and self.studio.transport.available(panel) and not self.studio.data["placements"].get(panel):
            self._queue_initial_values(panel)
        else:
            self._queue_values(panel, None, initial=initial, live=live)


    def _queue_initial_values(self, panel):
        """Queue the current design for initial synchronization."""
        design = self.studio.data["applied"].get(panel)
        if not design:
            return
        job = {"design": design, "revision": 0, "verified": False}
        self.initial_value_jobs[panel] = job
        self.initial_value_groups[0].append((panel, job, None))
        if self.initial_value_task is None:
            self.initial_value_task = self.studio.spawn(self._flush_initial_values())


    async def _flush_initial_values(self):
        """Send the visible groups first and yield to live changes."""
        try:
            if hasattr(self.studio, "mqtt"):
                await self.studio.sync_mqtt_sources()
            while any(self.initial_value_groups):
                queue = next(queue for queue in self.initial_value_groups if queue)
                panel, job, fields = queue.popleft()
                design = job["design"]
                if self.initial_value_jobs.get(panel) is not job:
                    continue
                if self.studio.data["applied"].get(panel) is not design or not self.studio.transport.available(panel):
                    self.initial_value_jobs.pop(panel, None)
                    continue
                if fields is None:
                    await self._prepare_initial_groups(panel, job, design)
                    continue
                retry = False
                try:
                    if panel in self.pending_values:
                        retry = True
                    else:
                        retry = await self._send_values(panel, None, fields=fields, initial_job=job) is False
                except (ClientError, OSError, ValueError):
                    LOGGER.debug("Button+ %s initial value group failed", panel)
                if retry:
                    queue.append((panel, job, fields))
                else:
                    job["remaining"] -= 1
                    if not job["remaining"] and self.initial_value_jobs.get(panel) is job:
                        self.initial_value_jobs.pop(panel, None)
                if any(self.initial_value_groups):
                    await asyncio.sleep(.250)
        finally:
            self.initial_value_task = None
            self.initial_value_jobs.clear()
            for group in self.initial_value_groups:
                group.clear()


    async def _prepare_initial_groups(self, panel, job, design):
        """Group visible and background bindings for paced initial synchronization."""
        state = design["state"]
        layout = next((row for row in state.get("panels", ()) if row["id"] == panel), {})
        if panel not in self.studio.automation.pages and sum(bool(page.get("enabled")) for page in layout.get("pages", ())) > 1:
            async with self.studio.transport.lock(panel):
                if panel not in self.studio.automation.pages:
                    try:
                        await self.studio.automation.read_page(panel)
                    except (ClientError, OSError, ValueError):
                        LOGGER.debug("Could not read the initial page for Button+ panel %s", panel)
        page, _ = self.studio.automation.pages.get(panel, (0, 0))
        kind, sources = initial_value_page(state, panel, page)
        media_groups, visible, remaining = [], [], []
        index = self.index("applied", panel)
        if index is None or index.design is not design:
            if self.initial_value_jobs.get(panel) is job:
                self.initial_value_jobs.pop(panel, None)
            return
        for row in index.rows:
            if row["source"].startswith("studio-media-group|"):
                media_groups.append(row["id"])
                continue
            dependencies = index.row_dependencies[id(row)]
            active = (kind is None or not sources.isdisjoint(dependencies) or row["source"] in CLOCK_SOURCES
                      or kind == "energy" and (row.get("item") or {}).get("valueFormat") in ENERGY_FORMATS
                      or kind == "weather" and self.studio.weather.is_source(row["source"]))
            (visible if active else remaining).append(row["id"])
        job["remaining"] = int(bool(media_groups))
        if media_groups:
            self.initial_value_groups[0].append((panel, job, set(media_groups)))
        # Reserve one group for rounding at the boundary between the two priorities.
        group_limit = 9 if visible and remaining else 10
        group_size = max(6, (len(visible) + len(remaining) + group_limit - 1) // group_limit)
        for queue, rows in zip(self.initial_value_groups, (visible, remaining)):
            for offset in range(0, len(rows), group_size):
                queue.append((panel, job, set(rows[offset:offset + group_size])))
                job["remaining"] += 1
        if not job["remaining"]:
            self.initial_value_jobs.pop(panel, None)


    def queue_source_values(self, panel, sources, *, live=False):
        """Queue a live refresh for a nonempty selection."""
        if sources:
            self._queue_values(panel, sources, live=live)


    def _queue_values(self, panel, sources, *, initial=False, live=False):
        """Merge overlapping requests into one panel send loop."""
        if not self.studio.transport.available(panel):
            return
        if job := getattr(self, "initial_value_jobs", {}).get(panel):
            job["revision"] += 1
        version = self.studio.data["panels"].get(panel, {}).get("firmware", "") if initial else ""
        self.studio.note_value_change(panel, self.value_windows, build(version) >= VALUE_BATCH_BUILD, live)
        if panel in self.pending_values:
            previous = self.pending_values[panel]
            self.pending_values[panel] = None if previous is None or sources is None else previous | sources
            return
        self.pending_values[panel] = sources
        self.studio.spawn(self.flush_values(panel))


    async def flush_values(self, panel):
        """Drain updates after the panel send window expires."""
        try:
            while True:
                await self.studio.wait_value_window(panel, self.value_windows)
                sources = self.pending_values[panel]
                self.pending_values[panel] = set()
                try:
                    await self._send_values(panel, sources)
                except Exception as error:
                    LOGGER.debug("Button+ %s value update failed: %s", panel, error)
                pending = self.pending_values[panel]
                if pending is not None and not pending:
                    return
        finally:
            self.pending_values.pop(panel, None)
            self.value_windows.pop(panel, None)


    async def refresh_panel_weather(self, panel, sources):
        """Fetch required weather data and schedule changed values."""
        before = self.studio.weather.readings(sources)
        try:
            await self.studio.weather.devices(sources)
            if before != self.studio.weather.readings(sources):
                self.queue_source_values(panel, sources)
        finally:
            self.pending_panel_weather.discard(panel)


    async def send_values(self, panel):
        """Send a complete initial set of applicable values immediately."""
        await self._send_values(panel, None)


    async def _send_values(self, panel, changed_sources, *, fields=None, initial_job=None):
        """Send values for the active design and reconcile any confirmed pending placement."""
        revision = initial_job["revision"] if initial_job is not None else None

        def live_pending():
            return initial_job is not None and (panel in self.pending_values or revision != initial_job["revision"])

        applied = self.studio.data["applied"].get(panel)
        placement = self.studio.data["placements"].get(panel)
        if placement:
            if initial_job is not None:
                self.queue_values(panel)
                return
            # Resolve a pending placement with a complete refresh for either possible active design.
            changed_sources = None
        candidates = {collection: index for collection in ("applied", "placements")
                      if (index := self.index(collection, panel)) is not None}
        selected = {collection: index.select(fields, changed_sources)
                    for collection, index in candidates.items()}
        if not placement and not any(selected.values()):
            return

        if fields is None and changed_sources is None and hasattr(self.studio, "mqtt"):
            await self.studio.sync_mqtt_sources()
        dependencies_by_design = {collection: candidates[collection].sources_for(rows)
                                  for collection, rows in selected.items()}
        dependencies = set().union(*dependencies_by_design.values())
        waste_sources = {source for source in dependencies if is_waste_source(source)}
        waste = await self.studio.waste.readings(waste_sources) if waste_sources else {}
        weather_sources = {source for source in dependencies if self.studio.weather.is_source(source)}
        if weather_sources and panel not in self.pending_panel_weather:
            self.pending_panel_weather.add(panel)
            self.studio.spawn(self.refresh_panel_weather(panel, weather_sources))
        price_sources = {source for source in dependencies if is_price_source(source)}
        def price_template(template_id):
            states = [self.studio.data["state"], *(index.design.get("state", {}) for index in candidates.values())]
            return next((template for state in states for template in state.get("pageTemplates", [])
                         if template.get("id") == template_id and template.get("kind") == "energy"), None)

        prices = await self.studio.energy_prices.readings(price_sources, price_template) if price_sources else {}
        historical_sources = {source for source in dependencies if is_history_source(source)}
        history = await self.studio.weather_history.readings(historical_sources) if historical_sources else {}
        homey_sources = {source for source in dependencies if self.studio.is_homey_binding(source)}
        homey_readings = {}
        if homey_sources:
            try:
                homey_readings = await self.studio.peers.template_read(panel, homey_sources)
            except (ClientError, TimeoutError, ValueError):
                LOGGER.debug("Could not refresh Homey device values for Button+ panel %s", panel)

        async with self.studio.transport.lock(panel):
            if live_pending():
                return False
            if (self.studio.data["applied"].get(panel) is not applied
                    or self.studio.data["placements"].get(panel) is not placement):
                if initial_job is None or self.studio.data["placements"].get(panel):
                    self.queue_values(panel)
                return
            if not ((applied or {}).get("token") or placement):
                return
            batch_firmware = build(self.studio.data["panels"].get(panel, {}).get("firmware", "")) >= VALUE_BATCH_BUILD
            if initial_job is None or not initial_job["verified"] or not batch_firmware:
                status = await self.studio.transport.status(panel)
                if initial_job is None:
                    await self.studio.placement.reconcile_placement(panel, status)
                    applied = self.studio.data["applied"].get(panel, {})
                if status[:4].hex() != (applied or {}).get("token"):
                    if initial_job is not None:
                        self.initial_value_jobs.pop(panel, None)
                    return
                if initial_job is not None:
                    initial_job["verified"] = True
            if live_pending():
                return False
            collection = "placements" if placement is not None and applied is placement else "applied"
            controller_values = selected.get(collection, ())
            sources = {source for row in controller_values for source in self.studio.binding_sources(row) if source}
            dependencies = dependencies_by_design.get(collection, set())
            weather = self.studio.weather.readings(dependencies)
            rooms = {}
            battery = self.studio.battery_readings() if dependencies & BATTERY_SOURCES.keys() else {}
            readings = {
                source: battery[BATTERY_SOURCES[source]] if source in BATTERY_SOURCES else
                waste.get(source, {}) if is_waste_source(source) else
                history.get(source, {}) if is_history_source(source) else
                prices.get(source, {}) if is_price_source(source) else
                weather.get(source, {}) if self.studio.weather.is_source(source) else
                homey_readings.get(source, {}) if self.studio.is_homey_binding(source) else self.studio.reading(source, panel, rooms)
                for source in dependencies
            }
            def read(source):
                return readings.get(source, {})
            for source in sources:
                if spec := energy_flow_source(source):
                    readings[source] = energy_flow_reading(spec, read)
                elif spec := solar_source(source):
                    readings[source] = solar_reading(spec, read)
                elif refs := cover_state_source(source):
                    readings[source] = cover_state_reading(refs, read)
            target = next((item for item in applied["state"]["panels"] if item["id"] == panel), {})
            media = [(entity, device, "studio-media-group|" + quote(device["status"], safe=""))
                     for entity, device in self.studio.media_devices(target) if device.get("groups")]
            firmware_build = build(self.studio.data["panels"].get(panel, {}).get("firmware", ""))
            numbers = (group_numbers({entity: self.studio.media_groups.linked_peers(entity)
                                      for entity, _, _ in media})
                       if firmware_build >= 194 and any(source in sources for _, _, source in media) else {})
            for entity, device, source in media:
                if source in sources:
                    rows = self.studio.media_groups.snapshot(entity, device["groups"])
                    bitmap = "".join("1" if row["linked"] is True else "0" if row["linked"] is False else "-"
                                     for row in rows)
                    group_number = numbers.get(entity)
                    readings[source] = {"type": "string", "value": f"{bitmap}:{group_number}" if group_number else bitmap}
            trends = {row["source"] for row in controller_values if row.get("trendChart") or
                      (row.get("valueMedia") or {}).get("trend")}
            history = self.history.setdefault(panel, {}) if trends else {}
            for source in trends:
                n = number(readings[source].get("value"))
                samples = history.setdefault(source, deque(maxlen=24))
                if n is None:
                    samples.clear()
                elif not samples or samples[-1] != n:
                    samples.append(n)
            date_time = self.studio.settings()["dateTime"]
            language = date_time["langCode"]
            can_scroll = firmware_build >= 186
            def value_priority(row):
                if row.get("devicePage") and (row.get("valueMedia") or {}).get("text"):
                    return 0
                return 1 if (row.get("item") or {}).get("valueFormat") in ENERGY_FORMATS else 2

            values = sorted(controller_values, key=value_priority)
            records = []
            for row in values:
                if live_pending():
                    return False
                source, reference = self.studio.binding_sources(row)
                limit = 192 if row.get("dayBars") or can_scroll and is_audio_label(row) else 48
                self.remember(row, source, readings.get(source, {}))
                reading = readings.get(source, {})
                preview = self.switch_icons.get((panel, source))
                if preview and preview.design is applied and (row.get("dynamic") or {}).get("selector"):
                    reading = {**reading, "value": preview.on}
                value = binding_value(row, reading, readings.get(reference, {}),
                                      list(history.get(source, ())), language, limit, date_time)
                if row.get("carLabel") and source.startswith("studio-car|choice:"):
                    choice = self.studio.button_actions.vehicle_choices.get(source.removeprefix("studio-car|choice:"))
                    value = vehicle_caption(row, readings.get(reference), choice, panel)
                encoded = wire_text(legacy_text(value) if firmware_build < FULL_UTF8_BUILD else value, limit)
                index = row["id"]
                key = (panel, index)
                if self.pose.get(key) == encoded:
                    continue
                address = bytes([index]) if index <= 255 else b"\x00" + index.to_bytes(2, "little")
                if firmware_build >= VALUE_BATCH_BUILD:
                    records.append((key, encoded, address + bytes([len(encoded)]) + encoded))
                    continue
                reply = await self.studio.transport.command(
                    panel, "core/values/set", address + bytes([len(encoded)]) + encoded,
                    "core/values/ack", lambda data: len(data) == len(address) + 1 and data.startswith(address),
                )
                if reply[-1] == 0:
                    self.pose[key] = encoded
            if records:
                record = self.studio.transport.record(panel)
                async def send(payload):
                    """Keep all subrequests under the current panel lock."""
                    await self.studio.transport.value_batch_locked(panel, record, payload)

                async for index in deliver_values(panel, applied["token"], [row[2] for row in records],
                                                  send, self.rejected_values):
                    key, encoded, _ = records[index]
                    self.pose[key] = encoded

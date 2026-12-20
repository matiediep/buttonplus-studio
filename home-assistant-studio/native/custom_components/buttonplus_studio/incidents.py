"""Native incident persistence, observations and panel delivery."""
import asyncio
import re
from collections import defaultdict, deque
from secrets import token_bytes
from time import monotonic, time
from uuid import uuid4

from .incident_model import (
    BATCH_INTERVAL_SECONDS, CATEGORY_LABELS, CUSTOM_CATEGORY, DAY_MS, FRAME_REPLY, FRAME_ROUTE, MANUAL_CATEGORIES,
    applicable_days, device_incident_icon, incident_contents, incident_updates, milliseconds,
    mqtt_reading, observations, panel_dismissal, panel_frames, source_entries, supports_deltas,
)


PANEL_DISMISSAL_QUIET_SECONDS = 0.6  # Firmware retries a full event queue after 250 ms.


class IncidentStore:
    """The native controller owns these records in its existing durable store."""

    def __init__(self, studio):
        """Keep pending observations and acknowledged deliveries within the controller."""
        self.studio = studio
        self.lock = asyncio.Lock()
        self.syncing = set()
        self.deliveries = {}
        self._dismissal_updates = set()
        self._panel_dismissals = set()
        self._dismissal_deadline = 0
        self._dismissal_task = None
        self.pending_states = {}
        self.observation_options = None
        self.topic_readings = {}
        self.pending_mqtt = defaultdict(lambda: deque(maxlen=32))
        self.mqtt_refresh_pending = False

    async def permanent_for_panel(self, panel, key=None, selection=None):
        """Preview, confirm, read or lift a permanent dismissal on the directly paired panel."""
        if not isinstance(panel, str) or not self.studio.panel_record(panel):
            raise ValueError("Dit paneel is niet gekoppeld aan Button+ Studio.")
        if key is not None and (not isinstance(key, str) or not re.fullmatch(r"[a-f0-9]{32}", key)):
            raise ValueError("Ongeldige permanente afmelding.")
        nonce = token_bytes(4)
        payload = nonce + (bytes.fromhex(key) if key else b"")
        if selection is not None:
            operation, scope = selection.get("operation"), selection.get("scope")
            page, ids = selection.get("page"), selection.get("ids")
            commit = operation == "confirm"
            pattern = r"[a-f0-9]{32}" if commit else r"[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}"
            if (key is not None or operation not in ("preview", "confirm") or scope not in ("recent", "all")
                    or type(page) is not int or not 1 <= page <= 16 or not isinstance(ids, list)
                    or len(ids) > (32 if commit else 64) or (commit and not ids)
                    or any(not isinstance(value, str) or not re.fullmatch(pattern, value) for value in ids)
                    or len(set(ids)) != len(ids)):
                raise ValueError("Ongeldige permanente afmelding.")
            payload += bytes((0xA2 if commit else 0xA1, page, int(scope == "recent")))
            payload += b"".join(bytes.fromhex(value) if commit else value.encode("ascii") for value in ids)
        transport = self.studio.transport
        async with transport.lock(panel):
            reply = await transport.command(panel, "core/incidents/permanent", payload,
                                            "core/incidents/permanent/state",
                                            lambda data: len(data) >= 5 and data.startswith(nonce))
        if reply[4] == 2:
            raise ValueError("Maximaal 32 permanente afmeldingen per paneel.")
        if reply[4] == 3:
            raise ValueError("Deze melding is inmiddels gewijzigd.")
        if reply[4]:
            raise ValueError("Permanente afmeldingen konden niet worden bijgewerkt.")
        rows = []
        offset = 5
        error = "Het paneel gaf een ongeldige lijst met afmeldingen terug."
        while offset < len(reply):
            if len(rows) == 32 or len(reply) - offset < 19:
                raise ValueError(error)
            identifier = reply[offset:offset + 16].hex()
            offset += 16
            fields = []
            for limit in (56, 65, 56):
                if offset == len(reply):
                    raise ValueError(error)
                size = reply[offset]
                offset += 1
                if size > limit or offset + size > len(reply):
                    raise ValueError(error)
                fields.append(reply[offset:offset + size].decode(errors="replace"))
                offset += size
            rows.append({"id": identifier, "name": fields[0], "room": fields[1], "category": fields[2]})
        return rows

    def catalogue(self):
        """Project one category per group and expose independent topic health."""
        now = int(time() * 1000)
        data = self.studio.data
        sources = source_entries(data["state"])
        connected = bool(sources) and self.studio.mqtt.connected()
        groups = {}
        visible_sources = set()
        for entry in sources:
            identifier = entry["id"]
            group = groups.setdefault(entry["category"], {
                "id": entry["category"], "name": entry["groupName"], "topics": [], "stale": True})
            reading = self.topic_readings.get(identifier)
            live = (connected and reading is not None and reading[2]
                    and (reading[3] is None or reading[3] > now))
            group["topics"].append({"id": identifier, "stale": not live})
            if live:
                group["stale"] = False
                visible_sources.add("mqtt:" + identifier)
        categories = [{"id": key, "name": label} for key, label in CATEGORY_LABELS.items()]
        return {"incidentCategories": categories + list(groups.values()),
                "language": data.get("dateTime", {}).get("langCode", "nl"),
                "incidents": [row for row in data.get("incidents", {}).values()
                              if row.get("dismissedAt") is None and (row["category"] in CATEGORY_LABELS
                                  or row.get("source", row["category"]) in visible_sources)]}

    def mqtt_topics(self):
        """Return the broker topics referenced by the configured incident sources."""
        return {entry["topic"] for entry in source_entries(self.studio.data.get("state", {}))}

    def mqtt_changed(self, topic, sample):
        """Queue source transitions even when several messages arrive in one loop iteration."""
        self.pending_mqtt[topic].append(sample)
        if not self.mqtt_refresh_pending:
            self.mqtt_refresh_pending = True
            self.studio.spawn(self._flush_mqtt())

    async def _flush_mqtt(self):
        """Drain bounded topic queues and reuse the normal panel publication path."""
        try:
            while self.pending_mqtt:
                await self.refresh_and_publish()
        finally:
            self.mqtt_refresh_pending = False

    async def refresh_and_publish(self):
        """Reconcile the current sources and schedule panel delivery."""
        await self.refresh()
        self._schedule_dismissals()
        for panel in self.studio.confirmed_panel_ids():
            self.studio.spawn(self.sync_panel(panel))

    def panel_reconnected(self, panel):
        """Rebuild the panel's incident list after a new connection."""
        self.forget_panel(panel)
        self.studio.spawn(self.sync_panel(panel))

    def forget_panel(self, panel):
        """Discard the last delivered incident state for one panel."""
        self.deliveries.pop(panel, None)
        self._dismissal_updates.discard(panel)

    async def sync_panel(self, panel):
        """Deliver the relevant incident pages for the confirmed layout."""
        design = self.studio.confirmed_design(panel)
        if not design or panel in self.syncing or not self.studio.transport.available(panel):
            return
        firmware = (self.studio.panel_record(panel) or {}).get("firmware")
        delta = supports_deltas(firmware)
        delivery = self.deliveries.get(panel)
        if delivery is None or delivery["token"] != design.get("token"):
            delivery = {"token": design.get("token"), "pages": {}, "last": float("-inf")}
            self.deliveries[panel] = delivery
        immediate = panel in self._dismissal_updates
        if not immediate and delta and monotonic() - delivery["last"] < BATCH_INTERVAL_SECONDS:
            return

        self._dismissal_updates.discard(panel)
        self.syncing.add(panel)
        try:
            for frame in panel_frames(panel, design, self.catalogue(), firmware,
                                      language=self.studio.hass.config.language):
                page = frame[4]
                if delta:
                    current = incident_contents(frame)
                    wires = incident_updates(frame, current, delivery["pages"].get(page))
                    if not wires:
                        continue
                else:
                    wires = [frame]
                async with self.studio.transport.lock(panel):
                    if (self.studio.confirmed_design(panel) is not design
                            or self.deliveries.get(panel) is not delivery):
                        return
                    if delta:
                        delivery["last"] = monotonic()
                    try:
                        for wire in wires:
                            ack = wire[:5]
                            if delta:
                                nonce = token_bytes(4)
                                wire = wire[:7] + nonce + wire[11:]
                                ack += nonce
                            await self.studio.transport.command(
                                panel, FRAME_ROUTE, wire, FRAME_REPLY, lambda reply: reply == ack,
                            )
                    except BaseException:
                        delivery["pages"].pop(page, None)
                        if immediate:
                            delivery["last"] = float("-inf")
                        raise
                    if delta:
                        delivery["pages"][page] = current
        finally:
            self.syncing.discard(panel)
            if panel in self._dismissal_updates and self.deliveries.get(panel) is delivery:
                self.studio.spawn(self.sync_panel(panel))

    async def dismiss_from_panel(self, panel, payload):
        """Collect validated physical dismissals sent as a burst by the panel."""
        design = self.studio.confirmed_design(panel)
        if not design:
            return
        row = panel_dismissal(panel, design, payload, self.studio.data.get("incidents", {}).values())
        if not row or row.get("dismissedAt") is not None:
            return
        dismissal = (panel, design["token"], row["key"], row["generation"])
        if dismissal not in self._panel_dismissals:
            self._panel_dismissals.add(dismissal)
            self._dismissal_deadline = monotonic() + PANEL_DISMISSAL_QUIET_SECONDS
        self._schedule_dismissals()

    def _schedule_dismissals(self):
        """Start the single dismissal worker when there is pending work."""
        if self._panel_dismissals and self._dismissal_task is None:
            self._dismissal_task = self.studio.spawn(self._flush_panel_dismissals())

    async def _flush_panel_dismissals(self):
        """Save each burst together, rechecking placement and occurrence under the store lock."""
        try:
            while self._panel_dismissals:
                while (remaining := self._dismissal_deadline - monotonic()) > 0:
                    await asyncio.sleep(remaining)
                async with self.lock:
                    if monotonic() < self._dismissal_deadline:
                        continue
                    dismissals, self._panel_dismissals = self._panel_dismissals, set()
                    occurrences = {(key, generation) for panel, token, key, generation in dismissals
                                   if (self.studio.confirmed_design(panel) or {}).get("token") == token}
                    try:
                        _, changed = await self._commit_dismissals(occurrences)
                    except Exception:
                        self._panel_dismissals.update(dismissals)
                        raise
                if changed:
                    self._publish_dismissals()
        finally:
            self._dismissal_task = None

    def _publish_dismissals(self):
        """Prioritise the acknowledged delta for every confirmed connected design."""
        for panel in self.studio.confirmed_panel_ids():
            self._dismissal_updates.add(panel)
            if panel not in self.syncing:
                self.studio.spawn(self.sync_panel(panel))

    async def dismiss(self, key, generation):
        """Persist a Studio dismissal and deliver it through the same priority path."""
        if not isinstance(key, str) or not isinstance(generation, str):
            return False
        async with self.lock:
            valid, changed = await self._commit_dismissals(((key, generation),))
        if changed:
            self._publish_dismissals()
        return valid

    async def set_custom(self, incident_id, *, title=None, detail="", severity="normal", icon="", category="custom"):
        """Update or withdraw by manual ID, independently of the visible category."""
        key = f"{CUSTOM_CATEGORY}|{incident_id}"
        async with self.lock:
            data = self.studio.data
            previous = data.get("incidents", {})
            row = previous.get(key)
            current = dict(previous)
            if title is None:
                current.pop(key, None)
            else:
                category_id = MANUAL_CATEGORIES[category]
                if row and row["category"] != category_id:
                    row = None
                current[key] = {
                    **(row or {"key": key, "category": category_id, "subject": incident_id,
                               "generation": str(uuid4()), "startedAt": int(time() * 1000)}),
                    "name": title, "detail": detail, "icon": icon, "urgent": severity == "urgent",
                }
            if current == previous:
                return
            data["incidents"] = current
            try:
                await self.studio.save()
            except BaseException:
                data["incidents"] = previous
                raise
        await asyncio.gather(*(self.sync_panel(panel) for panel in self.studio.confirmed_panel_ids()),
                             return_exceptions=True)

    async def _commit_dismissals(self, occurrences):
        """Save valid, still-active occurrences with one durable write."""
        records = self.studio.data.get("incidents", {})
        changed = {}
        valid = False
        now = int(time() * 1000)
        for key, generation in occurrences:
            row = records.get(key)
            if row and row.get("generation") == generation:
                valid = True
                if row.get("dismissedAt") is None:
                    changed[key] = row
        if changed:
            records.update({key: {**row, "dismissedAt": now, "dismissReason": "manual"}
                            for key, row in changed.items()})
            try:
                await self.studio.save()
            except BaseException:
                records.update(changed)
                raise
        return valid, bool(changed)

    def entity_changed(self, entity_id, state):
        self.pending_states[entity_id] = state

    async def refresh(self):
        async with self.lock:
            await self._refresh()

    async def _refresh(self):
        """Reconcile observed and external incidents with the durable records."""
        data = self.studio.data
        configuration = data["state"]
        sources = source_entries(configuration)
        if not sources and not any(row.get("kind") == "incidents" for row in configuration.get("pageTemplates", ())):
            self.pending_states.clear()
            self.pending_mqtt.clear()
            self.observation_options = None
            return
        previous = data.get("incidents", {})
        previous_times = data.get("incidentMqttTimes", {})
        active_ids = {entry["id"] for entry in sources}
        times = {key: value for key, value in previous_times.items() if key in active_ids}
        readings = {key: value for key, value in self.topic_readings.items() if key in active_ids}
        now = int(time() * 1000)
        registry = self.studio.devices.entities
        options = data.get("incidentConfiguration", {})
        urgent = frozenset(options.get("urgentEntities", ()))
        threshold = options.get("batteryThreshold", 20)
        settings = (urgent, threshold)
        pending = self.pending_states
        self.pending_states = {}
        complete = self.observation_options != settings
        if complete:
            states = self.studio.hass.states.async_all()
            known = {state.entity_id for state in states}
        else:
            states = [state for state in pending.values() if state is not None]
            known = None
        removed = {key for key, state in pending.items() if state is None and registry.async_get(key) is None}
        source_ids = {"mqtt:" + entry["id"] for entry in sources}
        current = {
            key: row for key, row in previous.items()
            if key.startswith(CUSTOM_CATEGORY + "|") or row.get("source", row["category"]) in source_ids or (row["category"] in CATEGORY_LABELS
                and row["subject"] not in removed and (not complete or row["subject"] in known
                    or registry.async_get(row["subject"]) is not None))
        }
        for state in states:
            observed = tuple(observations(state, threshold))
            area = icon = None
            if any(active is True for _, active, _, _ in observed):
                registry_entry = registry.async_get(state.entity_id)
                area_id = self.studio.devices.entity_area(registry_entry)
                area = self.studio.devices.areas.async_get_area(area_id) if area_id else None
                icon = device_incident_icon(self.studio.hass, registry, state, registry_entry)
            for category, active, detail, start in observed:
                key = f"{category}|{state.entity_id}"
                if active is False:
                    current.pop(key, None)
                elif active is True:
                    existing = current.get(key)
                    current[key] = {
                        **(existing or {"key": key, "category": category, "subject": state.entity_id,
                                        "generation": str(uuid4()), "startedAt": min(now, start or now)}),
                        "name": state.name, "detail": detail, "icon": icon, "area": area.name if area else None,
                        "urgent": category == "ha:unavailable" and state.entity_id in urgent,
                    }
        connected = bool(sources) and self.studio.mqtt.connected()
        pending_mqtt = self.pending_mqtt
        self.pending_mqtt = defaultdict(lambda: deque(maxlen=32))
        for entry in sources:
            identifier = entry["id"]
            category = entry["category"]
            source = "mqtt:" + identifier
            signature = [entry.get(key) for key in ("broker", "topic", "mode", "path",
                         "activeValue", "healthyValue")]
            previous_signature = times.get(identifier, {}).get("signature")
            if previous_signature is not None and previous_signature != signature:
                current = {key: row for key, row in current.items()
                           if row.get("source", row["category"]) != source}
                times.pop(identifier, None)
            sample = self.studio.mqtt.samples.get(entry["topic"]) if connected else None
            if not sample:
                readings.pop(identifier, None)
                continue
            for received_sample in pending_mqtt.get(entry["topic"]) or (sample,):
                previous_reading = readings.get(identifier)
                if previous_reading and previous_reading[:2] == (entry, received_sample[1]):
                    continue
                received = milliseconds(received_sample[1]) or now
                parsed = mqtt_reading(entry, received_sample[0], received, now)
                if not parsed:
                    if entry.get("mode") == "value" or not previous_reading:
                        readings[identifier] = (entry, received_sample[1], False, None)
                    continue
                stamp, expires, incidents = parsed
                previous_stamp = times.get(identifier, {}).get("timestamp")
                if stamp is not None and previous_stamp is not None and (
                        previous_stamp > stamp or previous_stamp == stamp and previous_reading):
                    continue
                readings[identifier] = (entry, received_sample[1], True, expires)
                times[identifier] = {"timestamp": stamp, "signature": signature}
                prefix = source + "|"
                keys = {prefix + item["id"] for item in incidents}
                current = {key: row for key, row in current.items()
                           if row.get("source", row["category"]) != source or key in keys}
                for item in incidents:
                    key = prefix + item["id"]
                    started_at = milliseconds(item.get("startedAt"))
                    current[key] = {
                        **current.get(key, {"key": key, "category": category, "source": source, "subject": item["id"],
                                            "generation": str(uuid4()), "startedAt": min(received, started_at or received)}),
                        "name": item["name"], "detail": item.get("detail"), "icon": item.get("icon"),
                        "urgent": entry.get("allowUrgent") is True and item.get("severity") == "urgent",
                    }
        dismiss_days = {}
        for key, row in current.items():
            if row.get("dismissedAt") is not None:
                continue
            category = row["category"]
            if category not in dismiss_days:
                dismiss_days[category] = applicable_days(configuration, category)
            days = dismiss_days[category]
            if days is not None and now - row["startedAt"] >= days * DAY_MS:
                current[key] = {**row, "dismissedAt": now, "dismissReason": "automatic"}
        if current != previous or times != previous_times:
            data["incidents"] = current
            data["incidentMqttTimes"] = times
            try:
                await self.studio.save()
            except BaseException:
                data["incidents"] = previous
                data["incidentMqttTimes"] = previous_times
                self.pending_states = {**pending, **self.pending_states}
                for topic, samples in pending_mqtt.items():
                    self.pending_mqtt[topic] = deque([*samples, *self.pending_mqtt[topic]], maxlen=32)
                raise
        self.observation_options = settings
        self.topic_readings = readings

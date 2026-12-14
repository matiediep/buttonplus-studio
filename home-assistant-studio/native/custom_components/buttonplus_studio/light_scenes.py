"""Resolve existing lighting scenes without storing platform credentials or actions."""
from collections import Counter, defaultdict
from hashlib import sha256
import struct
import json
import re

_UUID = re.compile(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")


def _entry(catalogue, entity):
    """Exclude hidden, removed and disabled targets."""
    item = catalogue.entities.async_get(entity)
    return item if item and not item.hidden_by and not item.disabled_by else None


def _groups(catalogue):
    """Group Hue scenes and grouped lights share an HA device."""
    groups = defaultdict(list)
    for light in catalogue.hass.states.async_all("light"):
        if (light.attributes.get("is_hue_group") and light.state != "unavailable"
                and (entry := _entry(catalogue, light.entity_id)) and entry.platform == "hue" and entry.device_id):
            groups[entry.device_id].append(light)
    return {key: items[0] for key, items in groups.items() if len(items) == 1}


def _targets(catalogue, scene, entry, groups):
    """Accept an explicit Hue group or a pure light scene contained in one area."""
    if entry.platform == "hue":
        group = groups.get(entry.device_id)
        if not group:
            return
        yield "ha-device:" + entry.device_id + "|onoff." + group.entity_id
        area = catalogue.light_area(group.entity_id)
        children = group.attributes.get("entity_id") or []
        if (group.attributes.get("hue_type") != "room"
                or any(catalogue.light_area(light) not in (None, area) for light in children)):
            return
    else:
        lights = scene.attributes.get("entity_id")
        if not isinstance(lights, (list, tuple, set)) or not lights:
            return
        areas = set()
        for light in lights:
            if not isinstance(light, str) or not light.startswith("light.") or not catalogue.hass.states.get(light):
                return
            member = _entry(catalogue, light)
            state = catalogue.hass.states.get(light)
            if (not member or member.platform == "group" or state.attributes.get("is_hue_group")
                    or "entity_id" in state.attributes):
                return
            areas.add(catalogue.light_area(light))
        if len(areas) != 1:
            return
        area = areas.pop()
        if entry.area_id and entry.area_id != area:
            return
        if area and len(lights) == 1:
            entity = next(iter(lights))
            device = _entry(catalogue, entity).device_id
            yield ("ha-device:" + device if device else "ha-entity:" + entity) + "|onoff." + entity
    if area and (not entry.area_id or entry.area_id == area):
        yield "studio-light-room:" + area + "|onoff"


def choices(catalogue):
    """Index by exact status source and stable identity, including the displayed name."""
    result = defaultdict(dict)
    groups = _groups(catalogue)
    for scene in catalogue.hass.states.async_all("scene"):
        entry = _entry(catalogue, scene.entity_id)
        if not entry or scene.state == "unavailable":
            continue
        name = (scene.attributes.get("name") if entry.platform == "hue" else None) or scene.name
        if not isinstance(name, str) or not name.strip():
            continue
        key = "ha:" + sha256((entry.id + "|" + name).encode()).hexdigest()[:32]
        for target in _targets(catalogue, scene, entry, groups):
            result[target][key] = (name.strip(), scene.entity_id)
    return result


def labels(index, source):
    """Publish only opaque identifiers and labels in deterministic order."""
    if len(index.get(source, {})) > 128:
        return []
    return [{"id": key, "name": item[0]} for key, item in
            sorted(index.get(source, {}).items(), key=lambda row: (row[1][0].casefold(), row[0]))]


def populate(studio, state, panel):
    """Refresh the compiler's copy and retain exactly that order for activation."""
    target = next(item for item in state["panels"] if item["id"] == panel)
    selection = {}
    index = None
    for page in target["pages"]:
        for device in page.get("devices", []) if page.get("enabled") else []:
            status = device.get("status", "")
            if len(device.get("actions") or []) != 5 or not status.startswith(("ha-device:", "ha-entity:", "studio-light-room:")):
                continue
            if index is None:
                index = choices(studio.devices)
            selection[status] = labels(index, status)
            device.pop("scenes", None)
            if selection[status]:
                device["scenes"] = selection[status]
    return selection


async def activate(studio, status, key):
    """Never use the old ordinal to address a new catalogue."""
    match = choices(studio.devices).get(status, {}).get(key)
    if not match:
        raise ValueError("Deze scène is niet meer beschikbaar.")
    await studio.hass.services.async_call("scene", "turn_on", {"entity_id": match[1]}, blocking=True)
    return {"ok": True}


def hue_links(catalogue, body):
    """Return only requested light keys proven to belong to one Hue room by HA."""
    for field in ("scenes", "groups", "lights"):
        rows = body.get(field)
        if not isinstance(rows, list) or len(rows) > 1024 or not all(
                isinstance(v, str) and (_UUID.fullmatch(v) or field == "lights" and re.fullmatch(r"z:[a-f0-9]{32}", v))
                for v in rows):
            raise ValueError("Ongeldige Hue-identificatie.")
    groups = _groups(catalogue)
    matches = {}
    lights = set(body["lights"])
    # The Zigbee device key omits the endpoint. Reject any ambiguous device.
    counts = Counter(entry.device_id for entry in catalogue.entities.entities.values()
                     if entry.platform == "hue" and entry.entity_id.startswith("light.")) if any(
                         key.startswith("z:") for key in lights) else {}
    for scene in catalogue.hass.states.async_all("scene"):
        entry = _entry(catalogue, scene.entity_id)
        if (not entry or entry.platform != "hue" or entry.unique_id not in body["scenes"]
                or scene.state == "unavailable" or not (group := groups.get(entry.device_id))
                or group.attributes.get("hue_type") != "room"):
            continue
        device = catalogue.devices.async_get(entry.device_id)
        ids = [v for k, v in device.identifiers if k == "hue" and v in body["groups"]] if device else []
        if len(ids) != 1:
            continue
        members = []
        for entity in group.attributes.get("entity_id") or []:
            light = _entry(catalogue, entity)
            bulb = catalogue.devices.async_get(light.device_id) if light and light.device_id else None
            if not bulb or light.platform != "hue":
                break
            common = lights.intersection({light.unique_id, *(v for k, v in bulb.identifiers if k == "hue")})
            if not common and counts.get(light.device_id) == 1:
                common = lights.intersection("z:" + sha256(value.lower().encode()).hexdigest()[:32]
                                             for kind, value in bulb.connections if kind == "zigbee")
            if len(common) != 1:
                break
            members.extend(common)
        else:
            if members and len(set(members)) == len(members):
                matches[entry.unique_id] = {"group": ids[0], "lights": members}
    return matches


async def handle(studio, panel, applied, page, offset, status, kind, requested, remote=False):
    """Refresh a single open target or activate a choice from the exact list shown."""
    index = {} if remote else choices(studio.devices)
    if len(index.get(status, {})) > 128:
        raise ValueError("Deze kamer heeft meer dan 128 scènes.")
    rows = await studio.peers.template_action(panel, "scene-list|" + status) if remote else labels(index, status)
    if (not isinstance(rows, list) or len(rows) > 128 or remote and any(
            not isinstance(row, dict) or not re.fullmatch(r"(?:mood|homey-hue):[a-f0-9-]{36}", row.get("id", ""))
            or not isinstance(row.get("name"), str) for row in rows)):
        raise ValueError("Ongeldige scènelijst.")
    version = sha256(json.dumps([status, rows], sort_keys=True).encode()).digest()[:8]
    if kind != 228 and version == requested:
        if 0 <= kind - 64 < len(rows):
            if remote:
                await studio.peers.template_action(panel, "scene|" + status + "|" + rows[kind - 64]["id"])
                return
            entity = index[status][rows[kind - 64]["id"]][1]
            await studio.hass.services.async_call("scene", "turn_on", {"entity_id": entity}, blocking=True)
        return
    names = bytearray()
    for row in rows:
        text = re.sub(r"[\x00-\x1f]", " ", row["name"]).strip().encode()
        if not 1 <= len(text) <= 96:
            raise ValueError("Ongeldige scènenaam.")
        names.extend(bytes([len(text)]) + text + b"\0")
    transport = studio.transport
    async with transport.lock(panel):
        record = transport.record(panel)
        for start in range(0, max(1, len(names)), 4000):
            if studio.confirmed_design(panel) is not applied:
                return
            header = bytes.fromhex(applied["token"]) + version + struct.pack(
                "<BBHHHB", 255, page, offset, len(names), start, len(rows))
            await transport.value_batch_locked(panel, record, header + names[start:start + 4000])

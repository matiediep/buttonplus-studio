"""Adapt Home Assistant devices and entity readings to Studio's catalogue."""
from datetime import date
import math
import re

from . import sonos_group_mute
from homeassistant.components.climate.const import ClimateEntityFeature
from homeassistant.components.cover.const import CoverEntityFeature
from homeassistant.components.media_player.const import MediaPlayerEntityFeature
from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.helpers import area_registry, device_registry, entity_registry, floor_registry, label_registry

from . import light_scenes

MEASUREMENTS = {
    "battery": "measure_battery",
    "carbon_dioxide": "measure_co2",
    "current": "measure_current",
    "energy": "meter_power",
    "humidity": "measure_humidity",
    "illuminance": "measure_luminance",
    "power": "measure_power",
    "pressure": "measure_pressure",
    "atmospheric_pressure": "measure_pressure",
    "irradiance": "measure_radiation",
    "precipitation": "measure_rain",
    "precipitation_intensity": "measure_rain_rate",
    "wind_direction": "measure_wind_angle",
    "wind_speed": "measure_wind_strength",
    "wind_speed_gust": "measure_gust_strength",
    "uv_index": "measure_ultraviolet",
    "temperature": "measure_temperature",
    "voltage": "measure_voltage",
}
CLIMATE = (
    ("current_temperature", "measure_temperature", "Gemeten temperatuur", "number"),
    ("temperature", "target_temperature", "Doeltemperatuur", "number"),
    ("hvac_action", "heating_active", "Verwarming actief", "boolean"),
    ("hvac_action", "thermostat_activity", "Thermostaatactiviteit", "string"),
)
COVER_NUMERIC = {
    "windowcoverings_set": ("current_position", "Positie", "position", CoverEntityFeature.SET_POSITION),
    "windowcoverings_tilt_set": ("current_tilt_position", "Lamellenhoek", "tilt_position", CoverEntityFeature.SET_TILT_POSITION),
}
COVER_COMMANDS = {
    "open": ("open_cover", CoverEntityFeature.OPEN),
    "close": ("close_cover", CoverEntityFeature.CLOSE),
    "stop": ("stop_cover", CoverEntityFeature.STOP),
    "open_tilt": ("open_cover_tilt", CoverEntityFeature.OPEN_TILT),
    "close_tilt": ("close_cover_tilt", CoverEntityFeature.CLOSE_TILT),
}
MEDIA = (
    ("media_title", "media_title", "Tracktitel", "string"),
    ("media_artist", "media_artist", "Artiest", "string"),
    ("media_position", "media_position", "Afspeeltijd", "number"),
    ("media_duration", "media_duration", "Trackduur", "number"),
    ("source", "media_source", "Bron", "string"),
)
ATTRIBUTES = {"climate": CLIMATE, "media_player": MEDIA}
ATTRIBUTE_PREFIX = "attribute_"
ATTRIBUTE_METADATA = {
    "attribution", "device_class", "editable", "entity_id", "entity_picture", "friendly_name",
    "icon", "id", "options", "restored", "state_class", "supported_features", "unit_of_measurement", "user_id",
}
ATTRIBUTE_SECRET = re.compile(
    r"(?:^|_)(?:tokens?|password|passphrase|secrets?|credentials?|api_key|private_key|authorization)(?:_|$)",
    re.I,
)
BOOLEAN_DOMAINS = {"automation", "binary_sensor", "fan", "input_boolean", "light", "switch"}
DEVICE_PREFIX = "ha-device:"
ENTITY_PREFIX = "ha-entity:"
LIGHT_ROOM_PREFIX = "studio-light-room:"
ROOM_NUMERIC = ("dim", "light_hue", "light_temperature", "light_saturation")


def room_id(identifier):
    return identifier[len(LIGHT_ROOM_PREFIX):] if identifier.startswith(LIGHT_ROOM_PREFIX) else ""


def camera_reference(identifier, state):
    """Expose the same safe lens identifier in the full catalogue and camera picker."""
    return {"source": identifier + "|camera." + state.entity_id, "name": state.name}


def source_parts(source):
    if not isinstance(source, str):
        return None
    identifier, separator, capability_id = source.partition("|")
    _, delimiter, entity_id = capability_id.partition(".")
    if separator and delimiter and identifier.startswith((DEVICE_PREFIX, ENTITY_PREFIX)):
        return identifier, capability_id, entity_id
    return None


def numeric(value):
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return number if math.isfinite(number) else None


def vehicle_limit(state):
    """Describe percentage limits only on recognised vehicle number entities."""
    if not state or state.domain != "number" or not re.search(
        r"(?:^|_)(charge_limit|target_soc|charge_target|charging_target|battery_target|target_state_of_charge|charging_limit|charge_limit_soc)$",
        state.entity_id.split(".")[-1],
    ) or state.attributes.get("unit_of_measurement") not in (None, "%"):
        return None
    limits = {key: numeric(state.attributes.get(key)) for key in ("min", "max", "step")}
    if None in limits.values() or limits["step"] <= 0 or not 0 <= limits["min"] < limits["max"] <= 100:
        return None
    return limits


def capability(state, kind, title, value, value_type, unit=None):
    if state.state in {STATE_UNKNOWN, STATE_UNAVAILABLE}:
        value = None
    if value_type == "number":
        value = numeric(value)
    return {
        "id": f"{kind}.{state.entity_id}", "title": title, "value": value,
        "type": value_type, "units": unit, "getable": True, "setable": False,
    }


def attribute_reading(value):
    """Recognize values that a Studio value object can display."""
    if isinstance(value, bool):
        return "boolean", value
    if isinstance(value, (int, float)) and numeric(value) is not None:
        return "number", value
    if isinstance(value, str):
        return "string", value
    if isinstance(value, date):
        return "string", value.isoformat()
    if isinstance(value, (list, tuple)) and value and all(isinstance(item, str) for item in value):
        return "string", value
    return None, None


def attribute_capabilities(state, requested, represented, area, device_name):
    """List attribute labels for browsing or resolve just the requested live value."""
    if requested is None:
        names = state.attributes
    else:
        kind, _, _ = requested.partition(".")
        if not kind.startswith(ATTRIBUTE_PREFIX):
            return
        try:
            names = (bytes.fromhex(kind[len(ATTRIBUTE_PREFIX):]).decode(),)
        except (ValueError, UnicodeError):
            return
    for name in names:
        key = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", name)
        key = re.sub(r"[^a-zA-Z0-9]+", "_", key).strip("_")
        if not key or name in represented or key.casefold() in ATTRIBUTE_METADATA or ATTRIBUTE_SECRET.search(key):
            continue
        value_type, value = attribute_reading(state.attributes.get(name))
        if not value_type:
            continue
        title = name.replace("_", " ").strip()
        title = title[:1].upper() + title[1:]
        kind = ATTRIBUTE_PREFIX + name.encode().hex()
        if requested is None:
            value = None
        elif isinstance(value, (list, tuple)):
            value = ", ".join(value)
        if state.name != device_name:
            title = f"{state.name} · {title}"
        item = capability(state, kind, title, value, value_type)
        item["zone"] = area
        yield item


SWITCH_DOMAINS = {"light", "switch", "fan", "input_boolean"}


LIGHT_COLOR_MODES = {"hs", "xy", "rgb", "rgbw", "rgbww"}
LIGHT_DIM_MODES = LIGHT_COLOR_MODES | {"brightness", "color_temp", "white"}


def light_capabilities(state):
    attrs = state.attributes
    modes = set(attrs.get("supported_color_modes") or ())
    result = []

    def add(kind, title, value, minimum=0, maximum=1, unit=None):
        item = capability(state, kind, title, value, "number", unit)
        item.update(setable=True, min=minimum, max=maximum)
        result.append(item)

    if modes & LIGHT_DIM_MODES:
        brightness = numeric(attrs.get("brightness"))
        add("dim", "Dimniveau", brightness / 255 if brightness is not None else 0, unit="%")
    if modes & LIGHT_COLOR_MODES:
        hue, saturation = attrs.get("hs_color") or (0, 100)
        add("light_hue", "Kleur", hue / 360)
        add("light_saturation", "Verzadiging", saturation / 100, unit="%")
    if "color_temp" in modes:
        minimum = numeric(attrs.get("min_color_temp_kelvin")) or 2000
        maximum = numeric(attrs.get("max_color_temp_kelvin")) or 6500
        kelvin = numeric(attrs.get("color_temp_kelvin")) or (minimum + maximum) / 2
        add("light_temperature", "Wittint", kelvin, minimum, maximum, "K")

    rgb = attrs.get("rgb_color")
    if rgb is None and attrs.get("color_mode") == "color_temp" and attrs.get("color_temp_kelvin"):
        temperature = numeric(attrs.get("color_temp_kelvin"))
        if temperature is not None:
            fraction = min(1, max(0, (temperature - 2200) / (6500 - 2200)))
            rgb = (255 - 85 * fraction, 179 + 34 * fraction, 105 + 150 * fraction)
    color = "off"
    if state.state == "on":
        color = "#" + "".join(f"{min(255, max(0, round(channel))):02X}" for channel in rgb) if rgb else "on"
    result.append(capability(state, "lamp_color", "Actuele lampkleur", color, "string"))
    return result


class DeviceCatalogue:
    def __init__(self, hass):
        self.hass = hass
        self.entities = entity_registry.async_get(hass)
        self.devices = device_registry.async_get(hass)
        self.areas = area_registry.async_get(hass)
        self.floors = floor_registry.async_get(hass)

    def describe(self, state, requested=None):
        """Project an entity and its supported live values into the Studio catalogue."""
        entry = self.entities.async_get(state.entity_id)
        if entry and (entry.disabled_by or entry.hidden_by):
            return None
        device = self.devices.async_get(entry.device_id) if entry and entry.device_id else None
        name = (device.name_by_user or device.name if device else None) or state.name
        if state.domain in {"climate", "cover"}:
            name = state.name
        area = (entry.area_id if entry else None) or (device.area_id if device else None)
        attributes = state.attributes
        unit = attributes.get("unit_of_measurement")
        kind = MEASUREMENTS.get(attributes.get("device_class"))
        reading = "number" if kind or unit or numeric(state.state) is not None else "string"
        value = state.state
        if state.domain in BOOLEAN_DOMAINS:
            kind, reading = "onoff", "boolean"
            value = {"on": True, "off": False}.get(state.state)
        capabilities = [
            capability(state, kind or "state", state.name, value, reading, unit),
        ]
        if state.domain in SWITCH_DOMAINS:
            capabilities[0]["setable"] = True
        represented = {field for field, _, _, _ in ATTRIBUTES.get(state.domain, ())}
        if state.domain == "light":
            capabilities.extend(light_capabilities(state))
            represented.update(("brightness", "color_temp", "color_temp_kelvin", "hs_color"))
        if state.domain == "weather":
            capabilities.append(capability(state, "weather_condition", state.name, state.state, "string"))
            for field, key, units in (
                ("temperature", "measure_temperature", attributes.get("temperature_unit")),
                ("humidity", "measure_humidity", "%"),
                ("pressure", "measure_pressure", attributes.get("pressure_unit")),
                ("wind_speed", "measure_wind_strength", attributes.get("wind_speed_unit")),
                ("wind_gust_speed", "measure_gust_strength", attributes.get("wind_speed_unit")),
                ("wind_bearing", "measure_wind_angle", "°"),
                ("uv_index", "measure_ultraviolet", ""),
            ):
                represented.add(field)
                if field in attributes or requested == f"{key}.{state.entity_id}":
                    capabilities.append(capability(state, key, field, attributes.get(field), "number", units))
        for attribute, kind, title, reading in ATTRIBUTES.get(state.domain, ()):
            if (attribute not in attributes and f"{kind}.{state.entity_id}" != requested
                    and not (state.domain == "media_player" and kind in {"media_title", "media_artist", "media_source"})):
                continue
            value = attributes.get(attribute)
            if kind == "heating_active" and value is not None:
                value = value == "heating"
            attribute_unit = self.hass.config.units.temperature_unit if attribute in {
                "current_temperature", "temperature"
            } else {"current_position": "%", "media_position": "s", "media_duration": "s"}.get(attribute)
            item = capability(state, kind, title, value, reading, attribute_unit)
            if kind == "target_temperature":
                item["setable"] = bool(attributes.get("supported_features", 0) & ClimateEntityFeature.TARGET_TEMPERATURE)
                item["min"] = numeric(attributes.get("min_temp"))
                item["max"] = numeric(attributes.get("max_temp"))
                item["step"] = numeric(attributes.get("target_temp_step"))
            capabilities.append(item)
        if state.domain == "climate":
            for kind, title, value, options, allowed in (
                ("thermostat_mode", "Verwarmingsstand", state.state, attributes.get("hvac_modes"), True),
                ("climate_preset", "Verwarmingsprogramma", attributes.get("preset_mode"), attributes.get("preset_modes"),
                 bool(attributes.get("supported_features", 0) & ClimateEntityFeature.PRESET_MODE)),
            ):
                if not options:
                    continue
                item = capability(state, kind, title, value, "enum")
                item.update(setable=allowed, values=[{"id": choice, "title": choice.replace("_", " ").capitalize()}
                                                   for choice in options if isinstance(choice, str)])
                capabilities.append(item)
        if state.domain == "cover":
            features = int(attributes.get("supported_features") or 0)
            capabilities[0].update(
                coverClass=attributes.get("device_class"),
                coverCommands=[verb for verb, (_, feature) in COVER_COMMANDS.items() if features & feature],
            )
            for key, (attribute, title, _, feature) in COVER_NUMERIC.items():
                represented.add(attribute)
                supported = bool(features & feature)
                if attribute not in attributes and not supported and f"{key}.{state.entity_id}" != requested:
                    continue
                item = capability(state, key, title, attributes.get(attribute), "number", "%")
                item.update(min=0, max=100, setable=supported, getable=attribute in attributes)
                capabilities.append(item)
            motion = {"opening": "up", "closing": "down", "open": "idle", "closed": "idle"}
            capabilities.append(capability(state, "windowcoverings_state", "Bewegingsstatus",
                                           motion.get(state.state), "enum"))
        if state.domain == "media_player":
            represented.add("volume_level")
            if sonos_group_mute.supports(entry, state):
                _, muted = sonos_group_mute.snapshot(self.hass, self.entities, state)
                group = capability(state, sonos_group_mute.KIND, "Groep dempen", muted, "boolean")
                group["setable"] = True
                capabilities.append(group)
            features = int(attributes.get("supported_features") or 0)
            capabilities[0]["mediaClass"] = attributes.get("device_class")
            playback = MediaPlayerEntityFeature.PLAY | MediaPlayerEntityFeature.PAUSE
            power = MediaPlayerEntityFeature.TURN_ON | MediaPlayerEntityFeature.TURN_OFF
            for key, title, value, feature in (
                ("media_playing", "Afspelen", state.state == "playing", playback),
                ("media_power", "Aan / uit", state.state != "off", power),
                ("media_previous", "Vorig nummer", None, MediaPlayerEntityFeature.PREVIOUS_TRACK),
                ("media_next", "Volgend nummer", None, MediaPlayerEntityFeature.NEXT_TRACK),
            ):
                item = capability(state, key, title, value, "boolean")
                item["setable"] = features & feature == feature
                item["getable"] = value is not None
                capabilities.append(item)
            if "volume_level" in attributes or features & MediaPlayerEntityFeature.VOLUME_SET:
                volume = capability(state, "volume_set", "Volume", attributes.get("volume_level"), "number", "%")
                volume.update(min=0, max=1, setable=bool(features & MediaPlayerEntityFeature.VOLUME_SET))
                capabilities.append(volume)
        for item in capabilities:
            item["zone"] = area
        capabilities.extend(attribute_capabilities(state, requested, represented, area, name))
        identifier = DEVICE_PREFIX + device.id if device else ENTITY_PREFIX + state.entity_id
        return {"id": identifier, "name": name, "zone": area, "capabilities": capabilities}

    def light_area(self, entity_id):
        entry = self.entities.async_get(entity_id)
        if not entry or entry.disabled_by or entry.hidden_by:
            return None
        return self.entity_area(entry)

    def entity_area(self, entry):
        if not entry or entry.area_id:
            return entry.area_id if entry else None
        device = self.devices.async_get(entry.device_id) if entry.device_id else None
        return device.area_id if device else None

    def room_members(self, area, states=None):
        if not area or not self.areas.async_get_area(area):
            return []
        members = []
        for state in states if states is not None else sorted(self.hass.states.async_all("light"), key=lambda item: item.entity_id):
            if state.domain != "light" or not (device := self.describe(state)) or device["zone"] != area:
                continue
            caps = {cap["id"].partition(".")[0]: cap for cap in device["capabilities"]}
            members.append((state, caps))
        return members

    def room_descriptor(self, area, members):
        item = self.areas.async_get_area(area)
        lit = [caps for state, caps in members if state.state == "on"]
        known = any(state.state == "off" for state, _ in members)
        on = True if lit else False if known else None
        caps = [{"id": "onoff", "title": "Aan / uit", "type": "boolean", "getable": True, "setable": bool(members), "value": on}]
        for key in ROOM_NUMERIC:
            options = [values[key] for _, values in members if key in values and values[key]["setable"]]
            if not options:
                continue
            active = [values[key] for values in lit if key in values and values[key]["setable"]]
            current = next((cap["value"] for cap in [*active, *options] if cap["value"] is not None), None)
            if current is not None and key == "light_temperature":
                current = min(1, max(0, (current - 2200) / 4300))
            caps.append({"id": key, "title": options[0]["title"], "type": "number", "getable": True, "setable": True, "value": current, "min": 0, "max": 1})
        color = next((values["lamp_color"]["value"] for values in lit
                      if str(values["lamp_color"]["value"]).startswith("#")), "on" if lit else "off" if known else None)
        caps.append({"id": "lamp_color", "title": "Actuele lampkleur", "type": "string", "getable": True, "setable": False, "value": color})
        return {"id": LIGHT_ROOM_PREFIX + area, "name": item.name if item else area, "capabilities": caps}

    def add_picker_filters(self, devices):
        """Attach metadata once per eligible entity, exclusively for editor choices."""
        labels = label_registry.async_get(self.hass)
        for device in devices:
            if not device["id"].startswith((DEVICE_PREFIX, ENTITY_PREFIX)):
                continue
            filters = {}
            for cap in device["capabilities"]:
                entity_id = cap["id"].partition(".")[2]
                if entity_id in filters:
                    continue
                state = self.hass.states.get(entity_id)
                if state is None:
                    continue
                info = filters[entity_id] = {}
                if state.state == STATE_UNAVAILABLE:
                    info["unavailable"] = True
                if state.domain == "binary_sensor" and (kind := state.attributes.get("device_class")):
                    info["binaryClass"] = kind
                entry = self.entities.async_get(entity_id)
                if not entry:
                    continue
                info["integration"] = entry.platform
                if entry.entity_category:
                    info["category"] = entry.entity_category.value
                parent = self.devices.async_get(entry.device_id) if entry.device_id else None
                ids = entry.labels | parent.labels if parent else entry.labels
                if ids:
                    info["labels"] = sorted({label.name for key in ids if (label := labels.async_get_label(key))})
            if filters:
                device["entityFilters"] = filters

    def action_devices(self, kind):
        """Keep writable targets and zones, including numeric defaults and room controls."""
        data = self._with_rooms()
        wanted = "boolean" if kind == "switch" else "number"
        for device in data["devices"]:
            device["capabilities"] = [c for c in device["capabilities"] if c.get("setable") and c.get("type") == wanted]
        data["devices"] = [d for d in data["devices"] if d["capabilities"]]
        return data

    def page_devices(self, kind):
        """Keep entity grouping and display names identical to the full device list."""
        if kind == "lamp":
            devices = self.catalogue()["devices"]
        else:
            devices = self._device_groups().values()
        result = []
        for device in devices:
            capabilities = []
            for cap in device["capabilities"]:
                key, _, entity = cap["id"].partition(".")
                if kind == "car":
                    if (device["id"].startswith(DEVICE_PREFIX) and entity.startswith("number.")
                            and (limits := vehicle_limit(self.hass.states.get(entity)))):
                        capabilities.append({**{k: v for k, v in cap.items() if k != "value"},
                                             **limits, "type": "number", "setable": True})
                        continue
                    keep = device["id"].startswith(DEVICE_PREFIX) and entity.startswith((
                        "sensor.", "binary_sensor.", "lock.", "switch.", "device_tracker.",
                    ))
                elif kind == "heat":
                    keep = key in ("measure_temperature", "target_temperature", "onoff") or cap["type"] == "enum"
                elif kind == "cover":
                    keep = entity.startswith("cover.")
                elif kind in ("media", "artwork"):
                    keep = entity.startswith("media_player.")
                else:
                    keep = key in ("onoff", "dim", "light_hue", "light_saturation", "light_temperature")
                if keep:
                    capabilities.append({k: v for k, v in cap.items() if k != "value"})
            if kind == "car" and not any(
                any(word in cap["id"].lower() for word in ("range", "battery", "soc", "autonomy", "charging", "preheat"))
                for cap in capabilities
            ):
                continue
            if capabilities and (kind != "heat" or any(c["id"].startswith("measure_temperature.") for c in capabilities)):
                result.append({**device, "capabilities": capabilities})
        return result

    def _device_groups(self):
        """Describe registered entities once per request in stable entity order."""
        groups = {}
        for state in sorted(self.hass.states.async_all(), key=lambda item: item.entity_id):
            if item := self.describe(state):
                group = groups.setdefault(item["id"], {**item, "capabilities": []})
                group["capabilities"].extend(item["capabilities"])
                if state.domain == "camera":
                    group.setdefault("cameras", []).append(camera_reference(item["id"], state))
        return groups

    def _with_rooms(self):
        """Add native light rooms and zones to the grouped device descriptors."""
        groups = self._device_groups()
        light_states = sorted(self.hass.states.async_all("light"), key=lambda item: item.entity_id)
        result = {
            "devices": [*groups.values(), *(
                self.room_descriptor(area.id, members) for area in self.areas.async_list_areas()
                if (members := self.room_members(area.id, light_states))
            )],
            "zones": [
                *({"id": "floor:" + floor.floor_id, "name": floor.name} for floor in self.floors.async_list_floors()),
                *({"id": area.id, "name": area.name, "parent": "floor:" + area.floor_id if area.floor_id else None}
                  for area in self.areas.async_list_areas()),
            ],
        }

        return result

    def catalogue(self):
        """Add scene choices to the complete native inventory."""
        result = self._with_rooms()
        index = light_scenes.choices(self)
        for device in result["devices"]:
            for cap in device["capabilities"]:
                if items := light_scenes.labels(index, device["id"] + "|" + cap["id"]):
                    cap["scenes"] = items
        return result

    def reading(self, source, rooms=None):
        identifier, _, capability_id = source.partition("|") if isinstance(source, str) else ("", "", "")
        if area := room_id(identifier):
            if rooms is None:
                rooms = {}
            if area not in rooms:
                rooms[area] = self.room_descriptor(area, self.room_members(area))
            device = rooms[area]
            cap = next((cap for cap in device["capabilities"] if cap["id"] == capability_id), None)
            return device, cap or {"id": capability_id, "value": None}
        if not (parts := source_parts(source)):
            return None, None
        identifier, capability_id, entity_id = parts
        state = self.hass.states.get(entity_id)
        if not state or not (device := self.describe(state, capability_id)) or device["id"] != identifier:
            return {"id": identifier, "capabilities": []}, {"id": capability_id, "value": None}
        capability = next((cap for cap in device["capabilities"] if cap["id"] == capability_id), None)
        return device, capability or {"id": capability_id, "value": None}

    def live(self, sources):
        if not isinstance(sources, list) or len(sources) > 128:
            raise ValueError("Verwacht maximaal 128 Button+ Studio-bronnen per aanvraag.")
        groups = {}
        rooms = {}
        for source in dict.fromkeys(source for source in sources if isinstance(source, str)):
            device, capability = self.reading(source, rooms)
            if device:
                group = groups.setdefault(device["id"], {**device, "capabilities": []})
                group["capabilities"].append(capability)
        return {"devices": list(groups.values())}

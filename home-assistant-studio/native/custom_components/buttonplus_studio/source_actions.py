"""Execute configured Home Assistant and MQTT source actions."""
import asyncio
import json
import math
import re
from time import monotonic
from urllib.parse import unquote

from . import bluos_favorites, media_favorites
from .catalogue import COVER_COMMANDS, COVER_NUMERIC, ROOM_NUMERIC, SWITCH_DOMAINS, numeric, room_id, source_parts
from .mqtt_sources import BROKER as HA_MQTT_BROKER
from .values import number

TEMPERATURE_CONFIRMATION_SECONDS = 30
ENTITY = re.compile(r"[a-z][a-z0-9_]*\.[a-z0-9_]+")
START = {"scene","script","button","input_button"}


def config_value(value):
    """Decode a native Home Assistant action serialized by the editor."""
    if not isinstance(value,str) or not value.startswith("mqtt|") or len(value)>30000:
        return None
    try:
        data=json.loads(unquote(value[5:]))
    except ValueError:
        return None
    return data if isinstance(data,dict) and data.get("broker")=="ha-api" and ENTITY.fullmatch(str(data.get("topic",""))) else None



def targets(entity):
    """Return the supported editor actions for an entity."""
    domain=entity.partition(".")[0]
    return ["toggle","turn_on","turn_off"] if domain in SWITCH_DOMAINS else ["activate"] if domain in START else []



class SourceActions:
    """Own HA action dispatch and pending controller-confirmed adjustment state."""

    def __init__(self, studio):
        """Keep action locks and pending targets within the controller lifetime."""
        self.studio = studio
        self.volume_actions = asyncio.Lock()
        self.volume_targets = {}
        self.light_targets = {}
        self.temperature_actions = asyncio.Lock()
        self.pending_temperatures = {}
        self.cover_targets = {}

    def repeat_busy(self, media):
        """Check whether an adjustment still owns its existing action lock."""
        return (self.volume_actions if media else self.temperature_actions).locked()

    def entity_changed(self, entity, previous, updated):
        """Clear pending adjustment values when HA reports their result."""
        if entity.startswith("climate."):
            self.confirm_temperature(entity, previous, updated)
        if entity.startswith("media_player.") and (pending := self.volume_targets.get(entity)):
            level = number(updated.attributes.get("volume_level")) if updated else None
            if level is not None and abs(level - pending[0]) < .005:
                self.volume_targets.pop(entity, None)

    async def adjust_temperature(self, action):
        """Adjust the latest requested thermostat setpoint."""
        fields = action.split("|")
        if len(fields) != 4 or fields[0] != "adjust" or not fields[2].startswith("target_temperature.climate."):
            raise ValueError("Kies een instelbare thermostaat.")
        source = "|".join(fields[1:3])
        parts = source_parts(source)
        step = numeric(fields[3])
        if not parts or not step:
            raise ValueError("Vul een geldige temperatuurstap in.")
        entity = parts[2]
        async with self.temperature_actions:
            _, capability = self.studio.devices.reading(source)
            if not capability or not capability.get("setable") or capability.get("value") is None:
                raise ValueError("De thermostaat geeft geen actuele doeltemperatuur.")
            reported = capability["value"]
            expected, deadline = self.pending_temperatures.get(entity, (None, 0))
            if monotonic() >= deadline:
                expected = None
                self.pending_temperatures.pop(entity, None)
            current = expected[-1] if expected else reported
            target = round(current + step, 8)
            if capability["min"] is not None:
                target = max(target, capability["min"])
            if capability["max"] is not None:
                target = min(target, capability["max"])
            result = {"deviceId": parts[0], "capabilityId": parts[1], "value": target}
            if target == current:
                return result

            # A service can report its result before the call returns.
            expected = list(expected or ())
            expected.append(target)
            self.pending_temperatures[entity] = (expected, monotonic() + TEMPERATURE_CONFIRMATION_SECONDS)
            try:
                await self.studio.hass.services.async_call("climate", "set_temperature",
                                                    {"entity_id": entity, "temperature": target}, blocking=True)
            except BaseException:
                pending = self.pending_temperatures.get(entity)
                if pending is not None and pending[0] is expected:
                    expected.pop()
                    if expected:
                        self.pending_temperatures[entity] = (expected, deadline)
                    else:
                        self.pending_temperatures.pop(entity, None)
                raise
            return result


    def confirm_temperature(self, entity, previous, updated):
        """Reconcile a thermostat report with the outstanding setpoints."""
        pending = self.pending_temperatures.get(entity)
        if pending is None:
            return
        expected, deadline = pending
        if updated is None or updated.state in {"unknown", "unavailable"} or monotonic() >= deadline:
            self.pending_temperatures.pop(entity, None)
            return
        reported = numeric(updated.attributes.get("temperature"))
        if reported is not None and previous and reported == numeric(previous.attributes.get("temperature")):
            return
        if reported in expected:
            del expected[:expected.index(reported) + 1]
            if expected:
                return
        self.pending_temperatures.pop(entity, None)


    async def heat_mode_action(self, action):
        """Validate and apply a native climate mode or preset."""
        fields = action.split("|")
        if len(fields) != 4 or fields[0] != "heat-mode":
            raise ValueError("Kies een beschikbare verwarmingsstand.")
        source = "|".join(fields[1:3])
        parts = source_parts(source)
        kind = fields[2].partition(".")[0]
        service = {"thermostat_mode": "hvac_mode", "climate_preset": "preset_mode"}.get(kind)
        value = unquote(fields[3])
        if not parts or not parts[2].startswith("climate.") or not service:
            raise ValueError("Kies een beschikbare verwarmingsstand.")
        async with self.temperature_actions:
            _, capability = self.studio.devices.reading(source)
            if not capability or not capability.get("setable") or not any(
                choice["id"] == value for choice in capability.get("values", [])
            ):
                raise ValueError("Kies een beschikbare verwarmingsstand.")
            await self.studio.hass.services.async_call("climate", "set_" + service,
                                                {"entity_id": parts[2], service: value}, blocking=True)
        return {"ok": True}


    @staticmethod
    def is_room_action(action):
        """Recognize an action aimed at a Home Assistant light area."""
        fields = action.split("|") if isinstance(action, str) else []
        return len(fields) >= 2 and bool(room_id(fields[1]))


    def light_target(self, source, kind, reported):
        """Use the last accepted light value while its report is pending."""
        key = source, kind
        target, deadline = self.light_targets.get(key, (None, 0))
        if deadline > monotonic():
            return target
        self.light_targets.pop(key, None)
        return reported


    def remember_light_target(self, source, kind, target):
        """Keep the accepted light value for consecutive adjustments."""
        self.light_targets[source, kind] = (target, monotonic() + 10)


    def light_hs(self, source, state):
        """Combine the reported and last accepted color components."""
        hue, saturation = state.attributes.get("hs_color") or (0, 100)
        return (self.light_target(source, "light_hue", hue / 360) * 360,
                self.light_target(source, "light_saturation", saturation / 100) * 100)


    async def room_action(self, action):
        """Apply the selected operation to lights in one area."""
        fields = action.split("|")
        operation, identifier, kind = fields[:3] if len(fields) >= 3 else ("", "", "")
        boolean = len(fields) == 3 and kind == "onoff" and operation in {"toggle", "on", "off"}
        amount = numeric(fields[3]) if len(fields) == 4 else None
        if not boolean and (kind not in ROOM_NUMERIC or operation not in {"adjust", "set"} or amount is None
                            or operation == "adjust" and amount == 0):
            raise ValueError("Kies een geldige kameractie.")
        area = room_id(identifier)
        async with self.temperature_actions:
            members = self.studio.devices.room_members(area)
            caps = self.studio.devices.room_descriptor(area, members)["capabilities"]
            capability = next((cap for cap in caps if cap["id"] == kind and cap["setable"]), None)
            if not capability:
                raise ValueError("Deze ruimte heeft geen lampen met deze functie.")
            current = capability["value"]
            if boolean:
                if operation == "toggle" and current is None:
                    raise ValueError("De actuele schakelstand is niet beschikbaar.")
                target = not current if operation == "toggle" else operation == "on"
                entities = [state.entity_id for state, _ in members]
                await self.studio.hass.services.async_call("light", "turn_on" if target else "turn_off", {"entity_id": entities}, blocking=True)
                self.light_targets.pop((identifier, "dim"), None)
            else:
                if kind == "dim" and caps[0]["value"] is False:
                    current = 0
                current = self.light_target(identifier, kind, current)
                if operation == "adjust" and current is None:
                    raise ValueError("De actuele lampwaarde is niet beschikbaar.")
                scale = 100 if kind in {"dim", "light_saturation"} else 1
                target = amount / scale + (current if operation == "adjust" else 0)
                target = target % 1 if kind == "light_hue" else min(1, max(0, target))
                commands = {}
                for state, values in members:
                    if not (cap := values.get(kind)) or not cap["setable"]:
                        continue
                    if kind == "dim":
                        pair = ("brightness", max(1, round(target * 255))) if target else None
                    elif kind == "light_temperature":
                        kelvin = min(cap["max"], max(cap["min"], 2200 + target * 4300))
                        pair = ("color_temp_kelvin", round(kelvin))
                    else:
                        hue, saturation = self.light_hs(identifier, state)
                        pair = ("hs_color", (target * 360, saturation) if kind == "light_hue" else (hue, target * 100))
                    commands.setdefault(pair, []).append(state.entity_id)
                results = await asyncio.gather(*(
                    self.studio.hass.services.async_call("light", "turn_on" if pair else "turn_off",
                        {"entity_id": entities, **(dict([pair]) if pair else {})}, blocking=True)
                    for pair, entities in commands.items()
                ), return_exceptions=True)
                if any(isinstance(result, Exception) for result in results):
                    self.light_targets.pop((identifier, kind), None)
                    raise ValueError("Een of meer lampen hebben de kameractie niet bevestigd.")
                self.remember_light_target(identifier, kind, target)
            return {"deviceId": identifier, "capabilityId": kind, "value": target}


    async def play_media_favorite(self, action):
        """Play a favorite on the requested media player."""
        fields = action.split("|")
        parts = source_parts("|".join(fields[1:3])) if len(fields) == 4 else None
        if not parts or not parts[1].startswith("state.media_player.") or not self.studio.devices.reading("|".join(fields[1:3]))[1]:
            raise ValueError("Kies een geldige mediafavoriet.")
        await media_favorites.play(self.studio.hass, self.studio.devices.entities, parts[2], fields[3])
        return {"favoriteStarted": True}


    async def control_media_group(self, action, allowed=None):
        """Dispatch a group control anchored to a current local media entity."""
        fields = action.split("|")
        source = "|".join(fields[1:3])
        parts = source_parts(source) if len(fields) == 5 else None
        if not parts or not parts[1].startswith("state.media_player.") or not self.studio.devices.reading(source)[1]:
            raise ValueError("Kies een geldige audiospeler.")
        return await self.studio.media_groups.control(parts[2], fields[3], unquote(fields[4]), allowed, self.numeric_action)

    async def media_group_command(self, action):
        """Read or update the requested media player's group."""
        fields = action.split("|")
        kind = fields[0]
        source = unquote(fields[1]) if len(fields) > 1 else ""
        parts = source_parts(source)
        if not parts or not parts[1].startswith("state.media_player.") or not self.studio.devices.reading(source)[1]:
            raise ValueError("Kies een geldige audiospeler.")
        entity = parts[2]
        if kind == "media-group-read" and len(fields) == 2:
            return self.studio.media_groups.snapshot(entity)
        if kind not in {"media-group-join", "media-group-leave"} or len(fields) != 3:
            raise ValueError("Ongeldige groepsactie.")
        peer, join = unquote(fields[2]), kind == "media-group-join"
        await self.studio.media_groups.change(entity, peer, join)
        for delay in (0, .25, .6, 1):
            if delay:
                await asyncio.sleep(delay)
            rows = self.studio.media_groups.snapshot(entity)
            if any(row["id"] == peer and row["linked"] is join for row in rows):
                return rows
        raise ValueError("De speler heeft de groepswijziging nog niet bevestigd.")


    async def media_action(self, action):
        """Apply a supported playback or media power action."""
        fields = action.split("|")
        if len(fields) != 3:
            raise ValueError("Kies een geldige multimedia-actie.")
        verb, identifier, capability_id = fields
        device, cap = self.studio.devices.reading(identifier + "|" + capability_id)
        parts = source_parts(identifier + "|" + capability_id)
        kind = capability_id.partition(".")[0]
        if not parts or not parts[2].startswith("media_player.") or not device or not cap or not cap.get("setable"):
            raise ValueError("Deze mediafunctie is niet beschikbaar.")
        commands = {"media_previous": "media_previous_track", "media_next": "media_next_track"}
        if verb in ("media-play", "media-pause") and kind == "media_playing":
            command = "media_play" if verb == "media-play" else "media_pause"
        elif verb == "media-toggle" and kind == "media_playing" and isinstance(cap["value"], bool):
            command = "media_pause" if cap["value"] else "media_play"
        elif verb == "media-toggle" and kind == "media_power" and isinstance(cap["value"], bool):
            command = "turn_off" if cap["value"] else "turn_on"
        elif verb == "media-press" and kind in commands:
            command = commands[kind]
        else:
            raise ValueError("Kies een beschikbare multimedia-actie.")
        await self.studio.hass.services.async_call("media_player", command, {"entity_id": parts[2]}, blocking=True)
        return {"ok": True}


    async def cover_action(self, action):
        """Run an advertised command for a cover entity."""
        fields = action.split("|")
        if len(fields) != 4 or fields[0] != "cover":
            raise ValueError("Deze raambekledingsfunctie is niet beschikbaar.")
        _, device_id, capability_id, verb = fields
        parts = source_parts(device_id + "|" + capability_id)
        if not parts or capability_id != f"state.{parts[2]}" or not parts[2].startswith("cover."):
            raise ValueError("Deze raambekledingsfunctie is niet beschikbaar.")
        async with self.temperature_actions:
            _, control = self.studio.devices.reading(device_id + "|" + capability_id)
            if not control or control.get("value") is None or verb not in control.get("coverCommands", ()):
                raise ValueError("Deze raambekledingsfunctie is niet beschikbaar.")
            self.cover_targets.pop((parts[2], verb.endswith("_tilt")), None)
            await self.studio.hass.services.async_call("cover", COVER_COMMANDS[verb][0], {"entity_id": parts[2]}, blocking=True)
        return {"deviceId": device_id, "capabilityId": capability_id}


    async def cover_position_action(self, entity, source, kind, operation, amount):
        """Adjust the pending position of a cover or its tilt."""
        async with self.temperature_actions:
            _, control = self.studio.devices.reading(source)
            if amount is None or not control or not control.get("setable"):
                raise ValueError("Deze raambekledingsfunctie is niet beschikbaar.")
            axis = COVER_NUMERIC[kind][2]
            tilt = axis == "tilt_position"
            pending, deadline = self.cover_targets.get((entity, tilt), (None, 0))
            reported = number(control.get("value"))
            current = pending if deadline > monotonic() else reported
            if operation == "adjust" and current is None:
                raise ValueError("De actuele waarde is niet beschikbaar.")
            target = max(0, min(100, math.floor(amount + (current if operation == "adjust" else 0) + .5)))
            service = "set_cover_tilt_position" if tilt else "set_cover_position"
            await self.studio.hass.services.async_call("cover", service, {"entity_id": entity, axis: target}, blocking=True)
            self.cover_targets[entity, tilt] = (target, monotonic() + 10)
        return {"deviceId": source.partition("|")[0], "capabilityId": source.partition("|")[2]}


    async def numeric_action(self, action):
        """Dispatch an absolute or relative adjustment to its native entity type."""
        fields = action.split("|")
        if len(fields) != 4 or fields[0] not in {"adjust", "set"}:
            raise ValueError("Kies een geldige numerieke actie.")
        operation, device_id, capability_id, amount = fields
        if capability_id.startswith("target_temperature.climate."):
            return await self.adjust_temperature(action)
        parts = source_parts(device_id + "|" + capability_id)
        value = numeric(amount)
        kind = capability_id.partition(".")[0]
        if parts and parts[2].startswith("cover.") and kind in COVER_NUMERIC:
            return await self.cover_position_action(parts[2], device_id + "|" + capability_id, kind, operation, value)
        if parts and parts[2].startswith("media_player.") and kind == "volume_set":
            entity = parts[2]
            async with self.volume_actions:
                device, capability = self.studio.devices.reading(device_id + "|" + capability_id)
                reported = number((capability or {}).get("value"))
                pending, deadline = self.volume_targets.get(entity, (None, 0))
                current = pending if deadline > monotonic() else reported
                if not device or not (capability or {}).get("setable") or value is None or (operation == "adjust" and current is None):
                    raise ValueError("Het actuele volume is niet beschikbaar.")
                target = round(min(1, max(0, value / 100 + (current if operation == "adjust" else 0))), 4)
                registry = getattr(self.studio.devices, "entities", None)
                entry = registry.async_get(entity) if registry else None
                if entry and entry.platform == "bluesound":
                    _, player = media_favorites.registered_player(self.studio.hass, registry, entity)
                    origin = media_favorites.bluos_origin(player) if player else ""
                    if not origin:
                        raise ValueError("Deze BluOS-speler is niet beschikbaar.")
                    await bluos_favorites.set_volume(self.studio.hass, origin, round(target * 100), grouped=False)
                else:
                    await self.studio.hass.services.async_call("media_player", "volume_set",
                        {"entity_id": entity, "volume_level": target}, blocking=True)
                latest = number((self.studio.devices.reading(device_id + "|" + capability_id)[1] or {}).get("value"))
                if latest is not None and abs(latest - target) < .005:
                    self.volume_targets.pop(entity, None)
                else:
                    self.volume_targets[entity] = (target, monotonic() + 10)
                return {"deviceId": device_id, "capabilityId": capability_id, "value": target}
        if not parts or not parts[2].startswith("light.") or kind not in {
            "dim", "light_hue", "light_saturation", "light_temperature"
        } or value is None or (operation == "adjust" and value == 0):
            raise ValueError("Kies een instelbare lampfunctie.")
        entity = parts[2]
        async with self.temperature_actions:
            state = self.studio.hass.states.get(entity)
            device = self.studio.devices.describe(state, capability_id) if state else None
            capability = next((item for item in (device or {}).get("capabilities", [])
                               if item["id"] == capability_id and item["setable"]), None)
            if not capability or device["id"] != device_id or capability["value"] is None:
                raise ValueError("De actuele lampwaarde is niet beschikbaar.")
            factor = 100 if kind in {"dim", "light_saturation"} else 1
            current = self.light_target(entity, kind, capability["value"])
            target = value / factor + (current if operation == "adjust" else 0)
            target = target % 1 if kind == "light_hue" else min(capability["max"], max(capability["min"], target))
            command = "turn_on"
            data = {"entity_id": entity}
            if kind == "dim":
                if target == 0:
                    command = "turn_off"
                else:
                    data["brightness"] = max(1, round(target * 255))
            elif kind == "light_temperature":
                data["color_temp_kelvin"] = round(target)
            else:
                hue, saturation = self.light_hs(entity, state)
                data["hs_color"] = (target * 360, saturation) if kind == "light_hue" else (hue, target * 100)
            try:
                await self.studio.hass.services.async_call("light", command, data, blocking=True)
            except Exception:
                self.light_targets.pop((entity, kind), None)
                raise
            self.remember_light_target(entity, kind, target)
            return {"deviceId": device_id, "capabilityId": capability_id, "value": target}


    async def action(self, config):
        """Publish a configured MQTT action or invoke its native Home Assistant service."""
        if config.get("broker") == HA_MQTT_BROKER:
            return await self.studio.mqtt.publish(config)
        entity=config["topic"]
        domain=entity.split(".")[0]
        verb=config.get("payload")
        if verb not in targets(entity):
            raise ValueError("Kies een beschikbare Home Assistant-actie.")
        if verb=="activate":
            verb="press" if domain.endswith("button") else "turn_on"
        await self.studio.hass.services.async_call(domain,verb,{"entity_id":entity},blocking=True)

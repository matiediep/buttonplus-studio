"""Physical Button+ input and dispatch for confirmed panel designs."""
import asyncio
from collections import deque
from contextlib import nullcontext
import logging
from urllib.parse import quote

from . import light_scenes
from . import media_favorites
from .catalogue import room_id, vehicle_limit
from .design_snapshot import ACTION_FIELDS
from .media_groups import JOIN_EVENT, LEAVE_EVENT, group_event
from .mqtt_sources import source_config as mqtt_source
from .panel_automation import GESTURES as AUTOMATION_GESTURES, switch_entity
from .source_actions import config_value
from .transport import (COVER_STOP, MEDIA_VOLUME_REPEAT, OVERVIEW_CLOSE, OVERVIEW_LOWER, OVERVIEW_PRIMARY,
                        OVERVIEW_RAISE, MEDIA_GROUP_CONTEXT, WIDE_DEVICE_CONTEXT, decode_input, device_input, lamp_repeat)
from .controller_links import homey_template_source

LOGGER = logging.getLogger(__name__)
GESTURES = {2: "click", 3: "double", 4: "triple", 7: "longpress"}


def overview_devices(page):
    """Resolve visible slots using the same membership and placement as the compiler."""
    devices = page.get("devices", [])
    groups = page.get("deviceGroups", [])
    if not groups:
        return devices
    lookup = {device["id"]: device for device in devices}
    by_member = {}
    for group in groups:
        members = [lookup[identifier] for identifier in group["members"]]
        for member in members:
            by_member[member["id"]] = members
    entries, seen = [], set()
    for device in devices:
        members = by_member.get(device["id"])
        if members is None:
            entries.append(device)
        elif members[0]["id"] not in seen:
            seen.add(members[0]["id"])
            entries.append(members)
    return entries


def cover_increases_to_open(device):
    """Match the selected endpoint including manually reversed commands."""
    opening = (device["actions"][0] or "").split("|")[-1]
    if opening in ("0", "100"):
        return opening == "100"
    return (device.get("coverClosedAtZero") is not False) != (opening in ("down", "close", "on"))


def cover_preset(device, amount):
    """Use the writable position of this member rather than its leader's source."""
    half = device["actions"][2]
    if not half or not half.startswith("set|") or not half.endswith("|50"):
        return None
    return half[:-2] + str(amount if cover_increases_to_open(device) else 100 - amount)


def cover_button_action(device, keys, button, kind, sorted_presets=True, layout=None):
    """Map a cover gesture to its configured action."""
    opening, closing, half, stop = device["actions"]
    if layout is None and device.get("coverType") == "shutter":
        stop = None
    if kind == 2 and button in keys:
        if layout is not None:
            slots = layout.get("slots") if isinstance(layout, dict) else None
            if not isinstance(slots, list) or len(slots) > 7:
                return None
            index = keys.index(button)
            control = slots[index] if index < len(slots) else None
            if not isinstance(control, str):
                return None
            if control in ("quarter", "threeQuarter"):
                return cover_preset(device, 25 if control == "quarter" else 75)
            # Tilt is a local switch on the panel, never a controller command.
            return {"open": opening, "close": closing, "half": half, "stop": stop}.get(control)
        tilt = device["adjustTilt"]
        controls = ([opening, closing, half, stop, None] if len(keys) >= 5 else
                    [opening, closing, None if tilt else half or stop] if len(keys) == 3 else
                    [None if tilt else stop or half])
        if len(keys) >= 5:
            controls.extend([None] * (len(keys) - 5))
            free = [5, 6] if len(keys) == 7 and (stop or tilt) else [
                slot for slot, used in ((3, stop), (4, tilt)) if not used]
            for index, amount in zip(free, (25, 75)):
                controls[index] = cover_preset(device, amount)
            if sorted_presets and free and controls[free[0]]:
                controls[2], controls[free[0]] = controls[free[0]], controls[2]
        return controls[keys.index(button)]
    if kind in (17, 18) and len(keys) == 1:
        return (opening, closing)[button-1]
    if button not in (1, 2) or kind not in (9, 10, 11, 12, 20, 21, 22, 23):
        return None
    if kind in (20, 21) and device.get("level") and half:
        step = 5 if (button == 1) == cover_increases_to_open(device) else -5
        return f"adjust|{device['level']}|{step}"
    tilt = kind in (11, 12, 22, 23)
    if tilt and not device["tiltSet"]:
        return device["tiltDirections"][button-1] if kind < 20 else None
    source = device.get("tilt") if tilt else device.get("level") if device["adjustPosition"] else None
    delta = -5 if (button == 1) == (tilt or device.get("coverClosedAtZero") is False) else 5
    return f"adjust|{source}|{delta}" if source else None



def lamp_mode_action(device, keys, button, kind, group_on=None):
    """Resolve a light button gesture to the appropriate action and configuration."""
    power = config_value(device.get("power") or next((item for item in device["actions"]
                                                       if isinstance(item, str) and config_value(item)), ""))
    direction = 1 if button == 2 else -1
    device_power = device.get("power") or ""
    fields = device_power.split("|") if isinstance(device_power, str) else []
    direct = len(fields) == 3 and fields[0] == "toggle" and (room_id(fields[1]) or homey_template_source("|".join(fields[1:])))
    # Rooms and Homey lights use a normalized white tone. Native HA lights use kelvin.
    normalized_tint = direct or homey_template_source(device.get("temperature") or "")
    if kind == 19:
        if button != keys[0]:
            return None, None
        if group_on is None:
            return device_power if direct else None, power
        return lamp_mode_action(device, keys, 2 if not group_on else 1, 9)
    fine = lamp_repeat(kind)
    mode = 1 + (kind - 20) // 2 if fine else (kind - 9) // 2
    if mode >= len(keys) or not keys[mode]:
        return None, None
    if mode == 0:
        if direct:
            return ("on|" if direction > 0 else "off|") + device_power[7:], None
        return None, {**power, "payload": "turn_on" if direction > 0 else "turn_off"} if power else None
    source, step = (
        (None, 0),
        (None if device.get("readOnlyLevel") else device.get("level"), 5),
        (device.get("hue"), 15/360),
        (None if device.get("readOnlyTemperature") else device.get("temperature"), 100/4300 if normalized_tint else 100),
        (device.get("saturation"), 10),
    )[mode]
    if fine:
        step /= 5
    return f"adjust|{source}|{step * direction}" if source else None, None



# Directed pairs in the same order as the five detail modes.
LAMP_STEPS = ("off", "on", "dimDown", "dimUp", "hueDown", "hueUp", "tintDown", "tintUp",
              "saturationDown", "saturationUp", "toggle")


def media_overview_action(device, kind):
    """Resolve a confirmed media capability without changing the meaning of toggle."""
    actions = device.get("actions", [])
    if len(actions) != 7:
        return None
    if kind in (244, 245):
        return actions[kind - 242]
    if kind == 246:
        return None if device.get("playback") else actions[0]
    if not device.get("playback") or not actions[0]:
        return None
    if kind == 241:
        return actions[0]
    verb, _, target = actions[0].partition("|")
    if verb not in ("toggle", "media-toggle") or kind not in (242, 243):
        return None
    commands = ("on", "off") if verb == "toggle" else ("media-play", "media-pause")
    return commands[kind - 242] + "|" + target


def lamp_overview_allowed(template, kind):
    """Check a directed event against the placed actions, including reversible holds."""
    choices = template.get("lampGestures") or []
    if template.get("kind") != "lamp" or not isinstance(choices, list) or len(choices) != 4:
        return False
    return LAMP_STEPS[kind - 230] in choices or (
        232 <= kind <= 239 and choices[3] == ("dim", "hue", "tint", "saturation")[(kind - 232) // 2])


def lamp_overview_action(device, kind, group_on=None):
    """Reuse the detail step sizes without requiring a physical detail key."""
    if kind == 240:
        return lamp_mode_action(device, [1], 1, 19, group_on)
    return lamp_mode_action(device, [1] * 5, 1 + (kind - 230) % 2, kind - 221)


class ButtonActions:
    """Own input deduplication, gesture routing and per-panel repeat control."""

    def __init__(self, studio):
        """Keep transient input state for the lifetime of the controller."""
        self.studio = studio
        self.seen = deque(maxlen=256)
        self.device_repeat_inflight = set()
        self.cover_locks = {}
        self.vehicle_choices = {}

    def receive(self, panel, payload):
        """Validate one decoded button event and publish its existing automation events."""
        if (decoded := decode_input(payload)) is None:
            return
        page, button, kind, context, boot, sequence = decoded
        device = device_input(context, button, kind)
        if not 1 <= page <= 64 or not 1 <= button <= 12 or kind not in AUTOMATION_GESTURES and kind not in (5, 6) and not device:
            return
        identity=(panel,boot,sequence)
        if identity in self.seen:
            return
        self.seen.append(identity)
        if not device:
            self.studio.automation.button_input(panel, page, button, kind, context, boot)
            if kind in (5, 6) and not context:
                self.studio.spawn(self.studio.automation.switch_action(panel, page, button, kind == 6))
            if kind not in GESTURES:
                return
        gesture=GESTURES.get(kind, "click")
        if not device:
            self.studio.hass.bus.async_fire("buttonplus_studio_click",{"panel_id":panel,"page":page,"button":button,"gesture":gesture})
        if applied:=self.studio.confirmed_design(panel):
            self.studio.spawn(self.run_gesture(panel,applied,page,button,gesture,context,kind,*([payload[13:25]] if len(payload) in (25, 26) else [])))


    @staticmethod
    def heating_action(device, keys, button, kind):
        """Resolve a heating gesture to a configured mode or target step."""
        if kind == 28 and button in (1, 2):
            step = device["step"] * (-1 if button == 1 else 1)
            return "adjust|" + device["target"] + "|" + str(step)
        controls = device.get("controls", device["modes"])
        if kind != 2 or button not in keys or keys.index(button) >= len(controls):
            return None
        mode = controls[keys.index(button)]
        return "heat-mode|" + mode["source"] + "|" + quote(mode["value"], safe="")


    async def group_lamp_power(self, panel, members):
        """Read a group power direction from the controllers that own its lamps."""
        sources = [device["status"] for device in members]
        homey = {source for source in sources if homey_template_source(source)}
        foreign = await self.studio.peers.template_read(panel, homey) if homey else {}
        rooms = {}
        values = [(foreign.get(source, {}) if source in homey else self.studio.reading(source, panel, rooms)).get("value")
                  for source in sources]
        if any(type(value) is not bool and value not in ("true", "false", "on", "off") for value in values):
            raise ValueError("De actuele schakelstand van de groep is niet beschikbaar.")
        return any(value is True or value in ("true", "on") for value in values)

    async def dispatch_device(self, panel, device, action, config):
        """Use the ordinary device route and controller permissions for each action."""
        if homey_template_source(device.get("id")):
            await self.studio.peers.template_action(panel, action)
        elif config := config or config_value(action):
            await self.studio.source_actions.action(config)
        elif self.studio.source_actions.is_room_action(action):
            await self.studio.source_actions.room_action(action)
        elif action.startswith("media-favorite|"):
            await self.studio.source_actions.play_media_favorite(action)
        elif action.startswith("media-group-control|"):
            await self.studio.source_actions.control_media_group(action)
        elif action.startswith("media-group-"):
            await self.studio.source_actions.media_group_command(action)
        elif action.startswith(("media-toggle|", "media-press|", "media-play|", "media-pause|")):
            await self.studio.source_actions.media_action(action)
        elif action.startswith("cover|"):
            await self.studio.source_actions.cover_action(action)
        elif action.startswith("heat-mode|"):
            await self.studio.source_actions.heat_mode_action(action)
        elif action.startswith(("adjust|", "set|")):
            await self.studio.source_actions.numeric_action(action)

    async def run_device_group(self, panel, applied, members, action, config, lamp_keys, button, kind):
        """Run the displayed gesture for compatible members of a confirmed group."""
        leader = members[0]
        actions = leader.get("actions", [])
        cover = bool(leader.get("coverType"))
        media = len(actions) == 7
        heat = bool(leader.get("target") and leader.get("measured"))
        slot = actions.index(action) if action in actions and action else None
        preset = next((value for value in (25, 75) if action and action == cover_preset(leader, value)), None) if cover else None
        toggle = len(actions) == 5 and not cover and kind in (19, OVERVIEW_PRIMARY, 240)
        async with self.studio.transport.lock(panel):
            if self.studio.confirmed_design(panel) is not applied:
                return
            current = await self.studio.transport.status(panel)
            if self.studio.confirmed_design(panel) is not applied or current[:4].hex() != applied["token"]:
                return
        on = await self.group_lamp_power(panel, members) if toggle else None
        if self.studio.confirmed_design(panel) is not applied:
            return
        commands = []
        for member in members:
            member_config = None
            if media and 241 <= kind <= 246:
                command = media_overview_action(member, kind)
            elif (media or cover) and slot is not None:
                command = member["actions"][slot]
            elif cover:
                command = cover_preset(member, preset) if preset else cover_button_action(member, lamp_keys, button, kind, applied.get("sortedCoverPresets", False))
            elif heat:
                if kind == 28:
                    command = self.heating_action(member, lamp_keys, button, kind)
                else:
                    modes = leader.get("controls", leader["modes"])
                    mode = modes[lamp_keys.index(button)]
                    match = next((entry for entry in member["modes"] if entry["value"] == mode["value"]
                                  and bool(entry.get("power")) == bool(mode.get("power"))), None)
                    command = ("off|" + match["source"] if match.get("power") else
                               "heat-mode|" + match["source"] + "|" + quote(match["value"], safe="")) if match else None
                    if command and command.startswith("off|") and not homey_template_source(member.get("id")):
                        command = None
            elif 230 <= kind <= 240:
                command, member_config = lamp_overview_action(member, kind, on)
            elif toggle:
                command, member_config = lamp_mode_action(member, [button], button, 19, on)
            elif kind in (OVERVIEW_LOWER, OVERVIEW_RAISE):
                source = None if member.get("readOnlyLevel") else member.get("level")
                command = f"adjust|{source}|{-5 if kind == OVERVIEW_LOWER else 5}" if source else None
            elif kind == 2:
                command = member["actions"][lamp_keys.index(button)] if button in lamp_keys else None
            else:
                command, member_config = lamp_mode_action(member, lamp_keys, button, kind)
            if command or member_config:
                commands.append(self.dispatch_device(panel, member, command, member_config))
        results = await asyncio.gather(*commands, return_exceptions=True)
        self.studio.queue_values(panel)
        if any(isinstance(result, Exception) for result in results):
            raise ValueError("Een of meer apparaten hebben de groepsactie niet bevestigd.")

    def _select_limit(self, panel, applied, vehicle, caption, levels, steps):
        """Show the last choice immediately and restart one timer per vehicle."""
        device = vehicle["device"]
        source = vehicle["target"]["source"]
        previous = self.vehicle_choices.get(device)
        if previous and previous["source"] == source:
            current = previous["value"]
        else:
            goal = vehicle.get("fields", {}).get("goal") or source
            _, cap = self.studio.devices.reading(device + "|" + goal)
            current = (cap or {}).get("value")
        levels = sorted(levels)
        first = next((i for i, n in enumerate(levels) if isinstance(current, (int, float)) and n > current), 0)
        value = levels[(first + steps - 1) % len(levels)]
        choice = {"panel": panel, "source": source, "value": value}
        self.vehicle_choices[device] = choice
        refresh = self.studio.live_values.queue_source_values
        if previous:
            if previous.get("timer"):
                previous["timer"].cancel()
            if previous["panel"] != panel:
                refresh(previous["panel"], {caption}, live=True)
        refresh(panel, {caption}, live=True)

        async def send():
            """Discard superseded work even if another click arrives during the status check."""
            try:
                await asyncio.sleep(5)
                choice["timer"] = None
                if self.vehicle_choices.get(device) is choice and self.studio.confirmed_design(panel) is applied:
                    await self._write_limit(panel, applied, vehicle, value, choice)
            except Exception:
                LOGGER.warning("Could not set the vehicle charge limit")
            finally:
                if self.vehicle_choices.get(device) is choice:
                    del self.vehicle_choices[device]
                    refresh(panel, {caption}, live=True)

        choice["timer"] = self.studio.spawn(send())

    async def _vehicle_limit(self, panel, applied, vehicle, bars, button, gesture):
        """Recheck the placed design, entity ownership and current limits before one write."""
        target = vehicle.get("target") or {}
        levels = target.get("levels", [])
        if not levels or levels != [n for n in (80, 100, 70, 90) if n in levels]:
            return
        if not target.get("source", "").startswith("state.number."):
            return
        caption = "studio-car|choice:" + vehicle["device"]
        if any(row.get("carLabel") and row["source"] == caption for row in applied.get("values", [])):
            steps = {"click": 1, "double": 2, "triple": 3}.get(gesture)
            if steps and button == bars[2] * 2 + 1:
                self._select_limit(panel, applied, vehicle, caption, levels, steps)
            return
        # Older placements still show the fixed short and hold assignments.
        buttons = [slot * 2 + side for slot in bars[2:] for side in (1, 2)][:-1]
        if button not in buttons or gesture not in ("click", "longpress"):
            return
        index = buttons.index(button)
        if gesture == "longpress":
            if button != buttons[-1]:
                return
            index += 1
        if index < len(levels):
            await self._write_limit(panel, applied, vehicle, levels[index])

    async def _write_limit(self, panel, applied, vehicle, value, choice=None):
        """Check panel identity, live range and ownership before writing a supported target."""
        source = vehicle["target"]["source"]
        entity = source.removeprefix("state.")
        async with self.studio.transport.lock(panel):
            current = await self.studio.transport.status(panel)
            if self.studio.confirmed_design(panel) is not applied or current[:4].hex() != applied["token"]:
                return
            _, cap = self.studio.devices.reading(vehicle["device"] + "|" + source)
            limits = vehicle_limit(self.studio.hass.states.get(entity))
            if not limits or not cap or cap.get("value") is None or not limits["min"] <= value <= limits["max"]:
                return
            if choice and (self.vehicle_choices.get(vehicle["device"]) is not choice or cap["value"] == value):
                return
            steps = (value - limits["min"]) / limits["step"]
            if abs(steps - round(steps)) > 1e-7:
                return
        await self.studio.hass.services.async_call("number", "set_value", {"entity_id": entity, "value": value}, blocking=True)

    async def run_gesture(self,panel,applied,page,button,gesture,context=0,kind=2,scene_request=b""):
        """Resolve and run a gesture against the confirmed panel layout."""
        if self.studio.confirmed_design(panel) is not applied or not applied.get("token"):
            return
        state=applied["state"]
        configuration=next((item for item in state["panels"] if item["id"]==panel),None)
        pages=[item for item in configuration["pages"] if item["enabled"]] if configuration else []
        if page>len(pages):
            return
        selected=pages[page-1]
        if device_input(context, button, kind):
            wide = context >= WIDE_DEVICE_CONTEXT
            offset = context - WIDE_DEVICE_CONTEXT if wide else context-101 if context>=101 else 27+context-98
            live_group = wide and bool(offset & MEDIA_GROUP_CONTEXT) and offset >= len(overview_devices(selected))
            if live_group:
                offset &= ~MEDIA_GROUP_CONTEXT
            slots=configuration.get("barSlots") or list(range(1,configuration["count"]+1))
            keys=[slot*2+side for slot in slots for side in (1,2)]
            old_keys=keys[:1 if len(keys)==2 else 3]
            lamp_keys=keys[:-1][:5]
            candidates = [(page, selected)] if wide else enumerate(pages, 1)
            for number, candidate in candidates:
                devices=overview_devices(candidate)
                if offset<len(devices):
                    if number!=page or gesture!="click":
                        return
                    entry=devices[offset]
                    members=entry if isinstance(entry, list) else None
                    device=members[0] if members else entry
                    heat = bool(device.get("target") and device.get("measured"))
                    actions=device.get("actions", [])
                    if live_group and (members or len(actions) != 7 or not device.get("groups")):
                        return
                    # Resolve lamp gestures against the placed template, including empty slots.
                    if len(actions) == 5 and not heat and not device.get("coverType"):
                        template = next((t for t in state.get("pageTemplates", [])
                                         if t["id"] == selected.get("templateId")), {})
                        layout = template.get("lampLayout")
                        scenes_allowed = not layout or "scenes" in layout["slots"][:len(lamp_keys)] or (
                            "scenes" in template.get("lampGestures", []))
                        if scene_request:
                            if (not members and button == keys[0] and scene_request[:4].hex() == applied["token"]
                                    and scenes_allowed):
                                await light_scenes.handle(self.studio, panel, applied, page, offset, device["status"],
                                                          kind, scene_request[4:], homey_template_source(device["status"]))
                            return
                        if 64 <= kind < 192:
                            scenes = device.get("scenes", [])
                            if (not members and button == keys[0] and kind - 64 < len(scenes)
                                    and scenes_allowed):
                                await light_scenes.activate(self.studio, device["status"], scenes[kind - 64]["id"])
                            return
                        if layout:
                            if kind == 2:
                                return
                            bindings = dict(zip(layout["slots"], lamp_keys))
                            lamp_keys = [bindings.get(role, 0) for role in ("on", "dim", "hue", "tint", "saturation")]
                    action_keys=lamp_keys if len(actions)==5 else old_keys
                    config = None
                    cover = bool(device.get("coverType"))
                    if 241 <= kind <= 246:
                        template = next((t for t in state.get("pageTemplates", [])
                                         if t["id"] == selected.get("templateId")), {})
                        choices = template.get("mediaGestures") or (["toggle"] if template.get("mediaLayout") else [])
                        role = ("toggle", "play", "pause", "previous", "next", "power")[kind - 241]
                        if (not wide or template.get("kind") != "media" or role not in choices
                                or button not in keys[:1 if len(keys) == 2 else -2]):
                            return
                        action = media_overview_action(device, kind)
                    elif 230 <= kind <= 240:
                        if (not wide or cover or heat or len(actions) != 5 or button not in keys[:1 if len(keys) == 2 else -2]
                                or not lamp_overview_allowed(template, kind)):
                            return
                        action, config = lamp_overview_action(device, kind)
                    elif kind == COVER_STOP:
                        if not cover or button not in keys[:1 if len(keys) == 2 else -2]:
                            return
                        owner = next((g for g in candidate.get("deviceGroups", [])
                                      if device["id"] in g["members"]), {}) if members else device
                        if owner.get("coverPress", [])[3:] not in (["move"], ["open"], ["close"]) or not all(
                                (member["actions"][3] or "").startswith("cover|") and
                                member["actions"][3].endswith(("|idle", "|stop")) for member in members or [device]):
                            return
                        action = actions[3]
                    elif OVERVIEW_PRIMARY <= kind <= OVERVIEW_RAISE:
                        if button not in keys[:1 if len(keys) == 2 else -2]:
                            return
                        direction = -1 if kind == OVERVIEW_LOWER else 1
                        action = None
                        if cover and kind in (OVERVIEW_PRIMARY, OVERVIEW_CLOSE):
                            action = actions[kind - OVERVIEW_PRIMARY]
                        elif len(actions) == 7:
                            if kind == OVERVIEW_PRIMARY and device.get("playback"):
                                action = actions[0]
                            elif kind in (OVERVIEW_LOWER, OVERVIEW_RAISE):
                                action = actions[5 if direction < 0 else 6]
                        elif len(actions) == 5:
                            if kind == OVERVIEW_PRIMARY:
                                action, config = lamp_mode_action(device, [button], button, 19)
                            elif kind in (OVERVIEW_LOWER, OVERVIEW_RAISE) and (
                                    level := None if device.get("readOnlyLevel") else device.get("level")):
                                action = f"adjust|{level}|{direction * 5}"
                    elif cover:
                        lamp_keys = keys[:-1][:7]
                        action = cover_button_action(device, lamp_keys, button, kind,
                                                     applied.get("sortedCoverPresets", False), selected.get("coverLayout"))
                    elif heat:
                        action = self.heating_action(device, lamp_keys, button, kind)
                    elif len(actions) == 7:
                        if members and (kind == 30 or group_event(kind) or kind >= media_favorites.FAVORITE_EVENT):
                            return
                        if kind == 29:
                            self.studio.queue_values(panel)
                            return
                        padded = (lamp_keys + [0] * 5)[:5]
                        a, b, c, d, e = padded
                        media_keys = [a, b if d else 0, c if d else b, d or c, e if d else 0]
                        favorites = device.get("favorites", [])
                        index = kind - media_favorites.FAVORITE_EVENT
                        if kind == 30 and device.get("groups") and button in (media_keys[0], media_keys[4]):
                            self.studio.queue_values(panel)
                            return
                        if group_event(kind):
                            join = kind < LEAVE_EVENT
                            groups = device.get("groups", [])
                            index = kind - (JOIN_EVENT if join else LEAVE_EVENT)
                            action = ("media-group-" + ("join" if join else "leave") + "|" +
                                      quote(device["status"], safe="") + "|" + quote(groups[index]["id"], safe="")
                                      if button == media_keys[0] and index < len(groups) else None)
                        elif 0 <= index < len(favorites) and button == media_keys[0]:
                            action = "media-favorite|" + device["status"] + "|" + quote(favorites[index]["id"], safe="")
                        else:
                            action = actions[button+4] if kind in (28, MEDIA_VOLUME_REPEAT) else (
                                actions[media_keys.index(button)] if kind == 2 and button in media_keys else None)
                    elif kind == 2:
                        action = actions[action_keys.index(button)] if button in action_keys else None
                    elif len(actions) == 5:
                        action, config = lamp_mode_action(device, lamp_keys, button, kind)
                    else:
                        return
                    if not config and not isinstance(action,str) and not (members and 230 <= kind <= 240):
                        return
                    if live_group:
                        if action.startswith("media-favorite|"):
                            operation, value = "favorite", action.rsplit("|", 1)[1]
                        elif kind in (28, MEDIA_VOLUME_REPEAT, OVERVIEW_LOWER, OVERVIEW_RAISE):
                            operation = "volume" if kind == 28 else "volume-repeat"
                            value = action.rsplit("|", 1)[1]
                        else:
                            operation = {242: "play", 243: "pause"}.get(kind) or {0: "playback", 2: "previous", 3: "next"}.get(actions.index(action))
                            value = ""
                            if not operation:
                                return
                        action = "media-group-control|" + device["status"] + "|" + operation + "|" + value
                    media_repeat = len(actions) == 7 and kind in (MEDIA_VOLUME_REPEAT, OVERVIEW_LOWER, OVERVIEW_RAISE)
                    repeat = lamp_repeat(kind) or 232 <= kind <= 239 or kind in (OVERVIEW_LOWER, OVERVIEW_RAISE) or media_repeat
                    if repeat and (panel in self.device_repeat_inflight or
                                   self.studio.source_actions.repeat_busy(media_repeat)):
                        return
                    if repeat:
                        self.device_repeat_inflight.add(panel)
                    try:
                        # Keep movement and release ordered without serializing other templates.
                        lock = self.cover_locks.setdefault((panel, button), asyncio.Lock()) if cover and kind in (
                            OVERVIEW_PRIMARY, OVERVIEW_CLOSE, COVER_STOP) else nullcontext()
                        async with lock:
                            if members:
                                await self.run_device_group(panel, applied, members, action, config, lamp_keys, button, kind)
                                return
                            async with self.studio.transport.lock(panel):
                                if self.studio.confirmed_design(panel) is not applied:
                                    return
                                current = await self.studio.transport.status(panel)
                                if self.studio.confirmed_design(panel) is not applied or current[:4].hex() != applied["token"]:
                                    return
                            await self.dispatch_device(panel, device, action, config)
                            if cover or heat or len(actions) in (5, 7) or homey_template_source(device.get("id")):
                                self.studio.queue_values(panel)
                    except Exception as error:
                        LOGGER.warning("Button+ %s device action failed: %s",panel,error)
                        if len(actions) == 7 and (action == actions[0] or action and action.startswith("media-favorite|")):
                            async with self.studio.transport.lock(panel):
                                if self.studio.confirmed_design(panel) is applied:
                                    for binding in applied.get("values", []):
                                        if binding.get("source") == device.get("status"):
                                            self.studio.live_values.invalidate(panel, binding["id"])
                                    self.studio.queue_values(panel)
                    finally:
                        if repeat:
                            self.device_repeat_inflight.discard(panel)
                    return
                offset-=len(devices)
            return
        if not context:
            link = selected.get("navigation", {}).get(str(button))
            if (isinstance(link, str) and gesture == "click"
                    or isinstance(link, dict) and link.get("gesture") == gesture):
                return
        slot = (button - 1) // 2
        connectors = (self.studio.panel_record(panel) or {}).get("connectors")
        main = slot == 0 if connectors is None else any(
            item["id"] == slot and item["type"] in (2, 3) for item in connectors
        )
        vehicle = next((t for t in state.get("pageTemplates", ()) if t.get("kind") == "car"
                        and t.get("id") == selected.get("templateId")), None) if not context else None
        if vehicle:
            # Match CarTemplate.keys using physical connector numbers, including gaps.
            bars = configuration.get("barSlots") or list(range(1, configuration["count"] + 1))
            first = bars[0] if bars else 0
            if (bars and main) or (not bars and not main):
                return
            if slot in bars[2:] and vehicle.get("target"):
                await self._vehicle_limit(panel, applied, vehicle, bars, button, gesture)
                return
            if slot == first and button % 2 and gesture == "click":
                role, command = "heat", "on"
            elif len(bars) >= 3 and slot == bars[1] and gesture == "click":
                role, command = "charge", "on" if button % 2 else "off"
            elif len(bars) < 3 and slot == first and not button % 2:
                role = "charge"
                split = vehicle["controls"].get(role) != vehicle.get("fields", {}).get("charging")
                if gesture != "click" and not (split and gesture == "longpress"):
                    return
                command = ("on" if gesture == "click" else "off") if split else "toggle"
            else:
                return
            capability = vehicle["controls"].get(role)
            if not capability or not capability.startswith("onoff.switch."):
                return
            source = vehicle["device"] + "|" + capability
            _, current = self.studio.devices.reading(source)
            if not current or not current.get("setable") or not isinstance(current.get("value"), bool):
                return
            face = {ACTION_FIELDS[gesture]: [command + "|" + source] * 2}
        elif context:
            if not main:
                return
            face = applied.get("contextButtons", {}).get(str(context), {})
        elif main:
            screen=next((item for item in state["screens"] if item["id"]==selected["screen"]),{})
            face=screen.get("mainButtons",{})
        else:
            slots=configuration.get("barSlots",[])
            if slot not in slots or slots.index(slot)>=len(selected["modules"]):
                return
            target=selected["modules"][slots.index(slot)]
            face=next((item for item in state["modules"] if item["id"]==target),{})
        actions=face.get(ACTION_FIELDS[gesture],[])
        side=(button-1)%2
        if side>=len(actions):
            return
        action=actions[side]
        config = config_value(action) or mqtt_source(action, action=True)
        power, _, source = action.partition("|")
        entity = switch_entity(source) if power in ("toggle", "on", "off") else None
        destination = None
        if action.startswith("page|"):
            index_by_id = {item["id"]: index for index, item in enumerate(pages, 1)}
            destination = index_by_id.get(action[5:])
        if destination is not None and applied.get("localPageRoutes"):
            return
        adjustment=action.startswith(("adjust|","set|"))
        if not config and destination is None and not adjustment and not entity:
            return
        try:
            async with self.studio.transport.lock(panel):
                current=await self.studio.transport.status(panel)
                if self.studio.confirmed_design(panel) is not applied or current[:4].hex()!=applied["token"]:
                    return
                if destination is not None and destination!=page:
                    await self.studio.transport.command(panel,"core/page/set",bytes([destination]),"core/page/state",
                                                 lambda payload: bool(payload) and payload[0]==destination)
                    return
            if config:
                await self.studio.source_actions.action(config)
            elif entity:
                if power != "toggle" or gesture != "click" or not any(
                    row["page"] == page and row["index"] == button - 1 for row in applied.get("switches", ())
                ):
                    await self.studio.automation.control_entity(source, power)
            elif adjustment:
                await self.studio.source_actions.numeric_action(action)
        except Exception as error:
            LOGGER.warning("Button+ %s gesture could not run: %s",panel,error)

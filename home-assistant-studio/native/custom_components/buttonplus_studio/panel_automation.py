"""Automation state and commands for local and owner-shared panels."""
import json
import logging
import math
import re
import secrets

from aiohttp import ClientError

from .firmware_packages import build
from . import sonos_group_mute
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.dispatcher import async_dispatcher_send

from .catalogue import SWITCH_DOMAINS, source_parts

LOGGER = logging.getLogger(__name__)
SIGNAL_PANEL_ADDED = "buttonplus_studio_panel_added"
SIGNAL_PANEL_REMOVED = "buttonplus_studio_panel_removed"
SIGNAL_PANEL_STATE = "buttonplus_studio_panel_state"
SLEEP_COMMANDS = {"sleep_once": 1, "automatic": 2, "stay_awake": 3, "wake": 4}
SLEEP_MODES = ("design", "once", "automatic", "awake")
REAR_MODES = ("button", "fixed", "auto")
GESTURES = {0: "press", 1: "release", 2: "click", 3: "double", 4: "triple", 7: "longpress", 8: "repeat"}


class PanelRgbError(ValueError):
    def __init__(self, translation_key, message):
        super().__init__(message)
        self.translation_key = translation_key


def page_state(data):
    if len(data) == 2 and 1 <= data[0] <= data[1] <= 64:
        return tuple(data)
    return None


def sleep_state(data):
    if len(data) == 4 and data[0] == 1 and data[1] <= 1 and data[2] <= 1 and data[3] < len(SLEEP_MODES):
        return bool(data[1]), bool(data[2]), SLEEP_MODES[data[3]]
    return None


def rear_lighting(data):
    if len(data) == 6 and data[0] < len(REAR_MODES) and data[4] <= 100 and data[5] <= 100:
        return {"mode": REAR_MODES[data[0]], "color": "#" + data[1:4].hex(),
                "percent": data[4], "actual": data[5]}
    return None


def detected_rgb_connectors(connectors):
    rgb = tuple(row["id"] for row in connectors if row["type"] in (1, 2))
    if rgb or all(row["type"] == 3 for row in connectors):
        return rgb
    return None


def configured_lighting(data, page):
    if len(data) < 5 or data[0] not in (1, 2) or not 1 <= page <= data[1] <= 64:
        return None
    size = 60 if data[0] == 1 else 88
    if len(data) != 5 + size * data[1]:
        return None
    values = data[5+(page-1)*size:9+(page-1)*size]
    if any(value > 100 for value in values):
        return None
    return dict(zip(("front_leds", "rear_leds", "main", "mini"), values))


def button_states(data):
    if len(data) < 2 or data[0] not in (1, 2) or not 1 <= data[1] <= 64:
        return None
    width = data[0]
    stride = 1 + width * 2
    if len(data) != 2 + data[1] * stride:
        return None
    states = {}
    for page, offset in enumerate(range(2, len(data), stride), 1):
        mask = int.from_bytes(data[offset + 1:offset + 1 + width], "little")
        on = int.from_bytes(data[offset + 1 + width:offset + stride], "little")
        if data[offset] != page or mask >> 10 or on & ~mask:
            return None
        states.update({(page, bit + 3): bool(on & (1 << bit)) for bit in range(10) if mask & (1 << bit)})
    return states


def switch_entity(source):
    """Accept an exact registered switch or Sonos group source."""
    if (parts := source_parts(source)) and parts[1] == f"{sonos_group_mute.KIND}.{parts[2]}" and parts[2].startswith("media_player."):
        return parts[2]
    if (parts := source_parts(source)) and parts[1] == f"onoff.{parts[2]}" and parts[2].split(".", 1)[0] in SWITCH_DOMAINS:
        return parts[2]
    return None


def validate_switches(switches, page_count):
    if not isinstance(switches, list) or len(switches) > 160:
        raise ValueError("Invalid button switch bindings.")
    seen = set()
    for row in switches:
        if (not isinstance(row, dict) or set(row) != {"page", "index", "source"}
                or type(row["page"]) is not int or not 1 <= row["page"] <= page_count
                or type(row["index"]) is not int or not 2 <= row["index"] <= 11
                or not switch_entity(row["source"])):
            raise ValueError("Choose a supported Home Assistant switch entity for each toggle button.")
        key = row["page"], row["index"]
        if key in seen:
            raise ValueError("Duplicate button switch binding.")
        seen.add(key)
    return switches


def button_address(button):
    return {"button": button, "connector": (button - 1) // 2, "side": "right" if button % 2 == 0 else "left"}


def page_target(pages, current, command, index):
    if command == "index":
        if index not in pages:
            raise ValueError("Select an active destination page on this panel.")
        return index
    if command == "first":
        return pages[0]
    if command == "next":
        return next((page for page in pages if page > current), pages[0])
    return next((page for page in reversed(pages) if page < current), pages[-1])


class PanelAutomation:
    def __init__(self, studio):
        self.studio = studio
        self.hass = studio.hass
        self.transport = studio.transport
        self.pages = {}
        self.designs = {}
        self.sleep = {}
        self.buttons = {}
        self.info = {}
        self.metrics = {}
        self.rear = {}
        self.rgb_connectors = {}
        self.repeats = {}
        self.overrides = {}
        self.sync_tasks = {}
        self.pending_sync = set()

    def paired(self, panel):
        """Check whether this controller can address a locally registered panel."""
        return self.studio.panel_record(panel) is not None and bool(self.transport.record(panel))

    def shared(self, panel):
        control = getattr(self.studio, "shared_control", None)
        return bool(control and not self.paired(panel) and control.known(panel))

    def controllable(self, panel):
        return self.paired(panel) or self.shared(panel)

    def record_rgb_connectors(self, panel, connectors):
        if panel in self.rgb_connectors and self.rgb_connectors[panel] == connectors:
            return
        self.rgb_connectors[panel] = connectors
        self.studio.update_panel_rgb(panel, connectors)

    async def read_rgb_connectors(self, panel):
        if self.shared(panel):
            connectors = self.rgb_connectors.get(panel)
            if connectors is None:
                connectors = await self.studio.shared_control.read_rgb_connectors(panel)
        else:
            hardware = await self.transport.hardware_state_locked(panel)
            connectors = detected_rgb_connectors(
                [{"id": position, "type": kind} for position, kind in enumerate(hardware[2:]) if kind])
        self.record_rgb_connectors(panel, connectors)
        return connectors

    async def require_rgb(self, panel):
        connectors = await self.read_rgb_connectors(panel)
        if connectors is None:
            raise PanelRgbError("panel_rgb_unknown", "The RGB modules of this panel could not be identified.")
        if not connectors:
            raise PanelRgbError("panel_has_no_rgb", "The selected panel has no RGB LEDs.")
        if self.shared(panel) and not self.studio.shared_control.supports_control_firmware(panel):
            raise PanelRgbError("shared_rgb_firmware", "Direct RGB control of a shared Homey panel requires firmware 0.3.251 or later.")

    async def command(self, panel, route, payload, reply, predicate):
        if not self.shared(panel):
            return await self.transport.command(panel, route, payload, reply, predicate)
        data = await self.studio.shared_control.command(panel, route, payload)
        if not predicate(data):
            raise ValueError(f"The panel did not confirm {route}.")
        return data

    def changed(self, panel):
        async_dispatcher_send(self.hass, SIGNAL_PANEL_STATE, panel)

    def fire(self, panel, event, **data):
        self.hass.bus.async_fire(f"buttonplus_studio_{event}", {"panel_id": panel, **data})

    def clear(self, panel):
        self.pages.pop(panel, None)
        self.designs.pop(panel, None)
        self.sleep.pop(panel, None)
        self.buttons.pop(panel, None)
        self.repeats.pop(panel, None)
        self.metrics.pop(panel, None)
        self.rear.pop(panel, None)
        self.changed(panel)

    def remove(self, panel):
        self.rgb_connectors.pop(panel, None)
        self.clear(panel)
        self.overrides.pop(panel, None)
        self.info.pop(panel, None)
        async_dispatcher_send(self.hass, SIGNAL_PANEL_REMOVED, panel)

    def update_page(self, panel, value):
        previous = self.pages.get(panel)
        if previous == value:
            return
        self.pages[panel] = value
        self.changed(panel)
        if previous and previous[0] != value[0]:
            self.fire(panel, "page_changed", page=value[0], previous_page=previous[0])

    def update_sleep(self, panel, value):
        previous = self.sleep.get(panel)
        if previous == value:
            return
        self.sleep[panel] = value
        self.changed(panel)
        if previous and previous[:2] != value[:2]:
            self.fire(panel, "sleep_changed", asleep=value[0], automatic=value[1], mode=value[2])

    def update_buttons(self, panel, values, *, replace=False):
        previous = self.buttons.get(panel, {})
        updated = values if replace else {**previous, **values}
        if updated == previous:
            return
        self.buttons[panel] = updated
        self.changed(panel)
        for (page, button), on in values.items():
            if (page, button) in previous and previous[page, button] != on:
                self.fire(panel, "button_state_changed", page=page, on=on, **button_address(button),
                          **self.button_design(panel, page, button))

    def design_changed(self, panel):
        """Update automation state from the newly confirmed design."""
        self.confirm_design(panel, self.studio.confirmed_design(panel)["token"])
        self.buttons.pop(panel, None)
        self.overrides.pop(panel, None)
        self.changed(panel)
        self.queue_switch_sync(panel)

    def confirm_design(self, panel, token):
        if self.paired(panel):
            self.designs[panel] = token

    def bindings(self, panel):
        return (self.studio.confirmed_design(panel) or {}).get("switches", ())

    def receive_metric(self, panel, route, payload):
        try:
            value = json.loads(payload)
        except (ValueError, UnicodeError):
            return
        if route == "core/brightness/state":
            if not isinstance(value, dict) or any(
                type(value.get(key)) is not int or not 0 <= value[key] <= 100 for key in ("main", "mini")
            ):
                return
            readings = {"main_brightness": value["main"], "mini_brightness": value["mini"]}
        elif route == "core/auto-dim/state":
            if (not isinstance(value, dict) or type(value.get("enabled")) is not bool
                    or any(type(value.get(key)) is not int or not 0 <= value[key] <= 100 for key in ("main", "mini"))):
                return
            readings = {"auto_dim": value["enabled"], "main_actual": value["main"], "mini_actual": value["mini"]}
        else:
            if value is not None and (type(value) not in (int, float) or not math.isfinite(value)):
                return
            key = "temperature" if route == "core/temperature/state" else "illuminance"
            readings = {key: value}
        metrics = self.metrics.setdefault(panel, {})
        if any(metrics.get(key) != value for key, value in readings.items()):
            metrics.update(readings)
            self.changed(panel)

    def update_rear(self, panel, state):
        if self.rear.get(panel) != state:
            self.rear[panel] = state
            self.changed(panel)

    def receive(self, panel, route, payload):
        if route == "core/page/state" and (state := page_state(payload)):
            self.update_page(panel, state)
        elif route == "core/sleep/state" and (state := sleep_state(payload)):
            self.update_sleep(panel, state)
        elif route == "core/button/state" and len(payload) == 3:
            page, button, on = payload
            if 1 <= page <= 64 and 3 <= button <= 12 and on <= 1:
                self.update_buttons(panel, {(page, button): bool(on)})
        elif route == "core/button/states" and (states := button_states(payload)) is not None:
            self.update_buttons(panel, states, replace=True)
        elif route == "core/switch-sync/state" and len(payload) in (11, 12) and payload[10] and panel not in self.sync_tasks:
            self.queue_switch_sync(panel)
        elif route == "core/rear-light/state" and (state := rear_lighting(payload)):
            self.update_rear(panel, state)
        elif route in {"core/brightness/state", "core/auto-dim/state", "core/temperature/state", "core/illuminance/state"}:
            self.receive_metric(panel, route, payload)

    def button_input(self, panel, page, button, kind, context, boot):
        if kind in (5, 6):
            if context == 0 and button >= 3:
                self.update_buttons(panel, {(page, button): kind == 6})
            return
        if kind not in GESTURES:
            return
        session, repeats = self.repeats.get(panel, (None, {}))
        if session != boot:
            repeats = {}
            self.repeats[panel] = boot, repeats
        key = page, button, context
        repeat = repeats.get(key, 0) + 1 if kind == 8 else 0
        if kind == 8:
            repeats[key] = repeat
        else:
            repeats.pop(key, None)
        self.fire(panel, "button", page=page, gesture=GESTURES[kind], context=context, repeat_count=repeat,
                  **button_address(button), **self.button_design(panel, page, button))

    async def read_page(self, panel):
        data = await self.command(panel, "core/page/get", b"\0", "core/page/state", page_state)
        value = page_state(data)
        self.update_page(panel, value)
        return value

    async def read_sleep(self, panel):
        nonce = secrets.token_bytes(4)
        data = await self.command(
            panel, "core/sleep/get", nonce, "core/sleep/state",
            lambda data: data[:4] == nonce and sleep_state(data[4:]) is not None,
        )
        self.update_sleep(panel, sleep_state(data[4:]))

    async def read_buttons(self, panel):
        data = await self.command(
            panel, "core/button/states/get", b"\0", "core/button/states", lambda data: button_states(data) is not None,
        )
        states = button_states(data)
        self.update_buttons(panel, states, replace=True)
        return states

    async def refresh(self, panel):
        async with self.transport.lock(panel):
            if not self.paired(panel):
                return
            try:
                await self.read_page(panel)
                await self.read_sleep(panel)
                await self.read_rear(panel)
                await self.read_rgb_connectors(panel)
            except (ClientError, OSError, ValueError):
                LOGGER.debug("Could not read initial automation state for Button+ panel %s", panel)
        self.queue_switch_sync(panel)

    async def refresh_shared(self, panel):
        page, _ = await self.read_page(panel)
        await self.read_sleep(panel)
        await self.read_buttons(panel)
        await self.read_lighting(panel, page)
        await self.read_shared_environment(panel)

    async def read_shared_environment(self, panel):
        for route in ("core/illuminance/state", "core/temperature/state"):
            data = await self.command(panel, route, b"\0", None, bool)
            self.receive_metric(panel, route, data)

    async def poll(self, _now):
        """Reconcile reachable local panels and refresh shared control leases."""
        if control := getattr(self.studio, "shared_control", None):
            control.schedule()
        for panel in self.studio.paired_panel_ids():
            if self.transport.available(panel) and panel not in self.pages:
                self.studio.spawn(self.refresh(panel))
            elif not self.transport.available(panel) and (panel in self.pages or panel in self.sleep or panel in self.metrics):
                self.clear(panel)

    def applied_pages(self, panel, token):
        """Resolve enabled pages of the currently confirmed design."""
        applied = self.studio.confirmed_design(panel)
        if not applied or applied.get("token") != token or not applied.get("state"):
            return None, []
        state = applied["state"]
        design = next((item for item in state["panels"] if item["id"] == panel), None)
        if not design:
            return state, []
        return state, [page for page in design["pages"] if page["enabled"]]

    def page_designs(self, panel, token):
        state, pages = self.applied_pages(panel, token)
        if not pages:
            return []
        slots = self.transport.record(panel).get("barSlots", ())
        templates = {row["id"]: row for row in state.get("pageTemplates", ())}
        names = {row["id"]: row.get("name", "") for key in ("screens", "modules") for row in state.get(key, ())}
        designs = []
        for number, page in enumerate(pages, 1):
            template = templates.get(page.get("templateId"), {})
            display = template.get("screen", page.get("screen"))
            modules = dict(zip(map(str, slots), template.get("modules", page.get("modules", []))))
            designs.append({
                "page": number, "id": page["id"], "name": page.get("name", ""),
                "template_id": page.get("templateId"), "display_design_id": display,
                "display_design_name": names.get(display), "button_modules": modules,
                "button_module_names": {slot: names.get(identifier) for slot, identifier in modules.items()},
            })
        return designs

    def button_design(self, panel, page, button):
        token = self.designs.get(panel)
        pages = self.page_designs(panel, token) if token else []
        if not 1 <= page <= len(pages):
            return {}
        design = pages[page - 1]
        connector = str(button_address(button)["connector"])
        if connector in design["button_modules"]:
            identifier, name = design["button_modules"][connector], design["button_module_names"][connector]
        else:
            identifier, name = design["display_design_id"], design["display_design_name"]
        return {"page_id": design["id"], "design_id": identifier, "design_name": name}

    async def get_status(self, panel):
        current, count = await self.read_page(panel)
        await self.read_sleep(panel)
        states = await self.read_buttons(panel)
        lighting = await self.read_lighting(panel, current)
        token = None
        if not self.shared(panel):
            token = (await self.transport.status(panel))[:4].hex()
            self.confirm_design(panel, token)
        else:
            await self.read_shared_environment(panel)
        asleep, automatic, mode = self.sleep[panel]
        return {
            "panel_id": panel, "page": current, "page_count": count,
            "asleep": asleep, "automatic_sleep": automatic, "sleep_mode": mode, "info": self.info.get(panel, ""),
            "design_token": token, "lighting": lighting, "rgb_connectors": self.rgb_connectors.get(panel),
            "pages": self.page_designs(panel, token) if token is not None else [],
            "illuminance": self.metrics.get(panel, {}).get("illuminance"),
            "temperature": self.metrics.get(panel, {}).get("temperature"),
            "buttons": [{"page": page, "on": on, **button_address(button)}
                        for (page, button), on in states.items()],
        }

    async def restart_panel(self, panel):
        """Request one reboot with the panel lock held and verify the acknowledgement."""
        if not self.controllable(panel):
            raise ValueError("Kies een gekoppeld of gedeeld paneel met bedieningsrechten.")
        if self.shared(panel):
            supported = self.studio.shared_control.supports_control_firmware(panel, 395)
        else:
            supported = build(self.transport.record(panel).get("firmware")) >= 395
        if not supported:
            raise ValueError("Herstarten vereist paneelfirmware 0.3.395 of nieuwer.")
        nonce = secrets.token_bytes(4)
        ack = await self.command(panel, "core/restart/set", nonce, "core/restart/ack",
                                 lambda data: len(data) == 5 and data.startswith(nonce))
        if ack[4]:
            raise ValueError("Het paneel is bezig en kan nu niet herstarten.")

    async def set_sleep(self, panel, mode):
        request = secrets.token_bytes(4) + bytes([SLEEP_COMMANDS[mode]])
        ack = await self.command(
            panel, "core/sleep/set", request, "core/sleep/ack",
            lambda data: len(data) == 6 and data[:5] == request,
        )
        if ack[5]:
            raise ValueError("The panel rejected the sleep command.")
        await self.read_sleep(panel)

    async def set_page(self, panel, command, index=None):
        current, count = await self.read_page(panel)
        if self.shared(panel):
            response = await self.command(panel, "core/page/selectable", b"\0", None, lambda data: len(data) == (8 if count > 16 else 2))
            mask = int.from_bytes(response, "little")
            selectable = [i for i in range(1, count + 1) if mask & (1 << (i - 1))]
        else:
            token = (await self.transport.status(panel))[:4].hex()
            state, pages = self.applied_pages(panel, token)
            switch_templates = {item["id"] for item in (state or {}).get("pageTemplates", ()) if item["kind"] == "switch"}
            selectable = [i for i in range(1, count + 1)
                          if i > len(pages) or pages[i - 1].get("templateId") not in switch_templates]
        if not selectable:
            raise ValueError("There is no active destination page on this panel.")
        target = page_target(selectable, current, command, index)
        data = await self.command(
            panel, "core/page/set", bytes([target]), "core/page/state",
            lambda data: page_state(data) is not None and data[0] == target,
        )
        self.update_page(panel, page_state(data))

    async def write_button(self, panel, page, button, on):
        request = bytes([page, button, on])
        ack = await self.command(
            panel, "core/button/set", request, "core/button/ack",
            lambda data: len(data) == 3 and data[:2] == request[:2],
        )
        if ack[2]:
            raise ValueError(f"The panel rejected button {button} on page {page}.")
        self.update_buttons(panel, {(page, button): on})

    async def set_button(self, panel, connector, side, on, page=None):
        states = await self.read_buttons(panel)
        first = connector * 2 + 1
        buttons = {"left": (first,), "right": (first + 1,), "both": (first, first + 1)}[side]
        targets = [(number, button) for number, button in states
                   if button in buttons and (page is None or page == number)]
        if not targets:
            raise ValueError("No configurable on/off button was found at this connector and page.")
        for number, button in targets:
            await self.write_button(panel, number, button, on)
            self.overrides.setdefault(panel, {})[number, button] = on

    async def set_brightness(self, panel, main=None, mini=None, led=None):
        if led is not None:
            await self.require_rgb(panel)
        for screen, percent in (("main", main), ("mini", mini), ("led", led)):
            if percent is None:
                continue
            ack = await self.command(
                panel, f"core/brightness/{screen}/set", str(percent).encode("ascii"),
                f"core/brightness/{screen}/ack", lambda data: len(data) == 1,
            )
            if ack[0]:
                raise ValueError(f"The panel rejected the {screen} brightness.")

    async def set_auto_dim(self, panel, mode):
        enabled = mode == "auto"
        ack = await self.command(
            panel, "core/auto-dim/set", bytes([enabled]), "core/auto-dim/ack", lambda data: len(data) == 1,
        )
        if ack[0]:
            raise ValueError("The panel rejected the screen brightness mode.")
        metrics = self.metrics.setdefault(panel, {})
        if metrics.get("auto_dim") != enabled:
            metrics["auto_dim"] = enabled
            self.changed(panel)

    def auto_brightness(self, panel):
        metrics = self.metrics.get(panel, {})
        if "auto_dim" not in metrics:
            return None
        return {"enabled": metrics["auto_dim"], "main": metrics.get("main_actual"),
                "mini": metrics.get("mini_actual")}

    async def read_rear(self, panel):
        raw = await self.command(
            panel, "core/rear-light/get", b"\0", "core/rear-light/state",
            lambda data: rear_lighting(data) is not None,
        )
        state = rear_lighting(raw)
        self.update_rear(panel, state)
        return state

    async def read_lighting(self, panel, page):
        if self.shared(panel):
            raw = await self.command(panel, "core/lighting/get", b"\0", None,
                                     lambda data: len(data) == 4 and max(data) <= 100)
            configured = dict(zip(("front_leds", "rear_leds", "main", "mini"), raw))
            self.receive_metric(panel, "core/brightness/state",
                                json.dumps({key: configured[key] for key in ("main", "mini")}))
            screen_state = await self.command(panel, "core/auto-dim/state", b"\0", None, bool)
            self.receive_metric(panel, "core/auto-dim/state", screen_state)
        else:
            raw = await self.command(panel, "core/config/get", b"\0", "core/config/state",
                                     lambda data: configured_lighting(data, page) is not None)
            configured = configured_lighting(raw, page)
        return {"configured": configured, "screens": self.auto_brightness(panel), "rear": await self.read_rear(panel)}

    async def set_rear_lighting(self, panel, mode, color=None, percent=None):
        if mode not in REAR_MODES:
            raise ValueError("Invalid rear lighting mode.")
        await self.require_rgb(panel)
        current = await self.read_rear(panel) if color is None or percent is None else {}
        color = current["color"] if color is None else color.lower() if isinstance(color, str) else color
        percent = current["percent"] if percent is None else percent
        if not isinstance(color, str) or not re.fullmatch(r"#[a-f0-9]{6}", color) or type(percent) is not int or not 0 <= percent <= 100:
            raise ValueError("Enter #RRGGBB and a percentage from 0 to 100.")
        payload = bytes([REAR_MODES.index(mode)]) + bytes.fromhex(color[1:]) + bytes([percent])
        ack = await self.command(
            panel, "core/rear-light/set", payload, "core/rear-light/ack",
            lambda data: len(data) == 6 and data[1:] == payload,
        )
        if ack[0]:
            raise ValueError("The panel rejected the rear lighting settings.")
        confirmed = await self.read_rear(panel)
        if (confirmed["mode"], confirmed["color"], confirmed["percent"]) != (mode, color, percent):
            raise ValueError("The panel did not confirm the rear lighting settings.")

    async def set_info(self, panel, info):
        self.info[panel] = info
        self.changed(panel)

    def entity_changed(self, entity, before, after):
        """Update panel switches that use the changed entity."""
        anchors = sonos_group_mute.anchors(entity, before, after)
        if not anchors and (before and before.state) == (after and after.state):
            return
        for panel in self.studio.confirmed_panel_ids():
            entries = [row for row in self.bindings(panel) if switch_entity(row["source"]) in (anchors or {entity})]
            if entries:
                overrides = self.overrides.get(panel, {})
                for row in entries:
                    overrides.pop((row["page"], row["index"] + 1), None)
                self.queue_switch_sync(panel)

    async def control_entity(self, source, action):
        entity = switch_entity(source)
        _, capability = self.studio.devices.reading(source)
        if not entity or not capability or not capability.get("setable"):
            raise ValueError("The Home Assistant switch entity is unavailable.")
        if entity.startswith("media_player."):
            return await self.studio.media_groups.mute(entity, action)
        await self.hass.services.async_call(
            entity.split(".", 1)[0], {"on": "turn_on", "off": "turn_off", "toggle": "toggle"}[action],
            {"entity_id": entity}, blocking=True,
        )

    async def switch_action(self, panel, page, button, on):
        """Preview linked icons only after checking the active panel design."""
        cancel_preview = None
        applied = self.studio.confirmed_design(panel)
        row = next((row for row in self.bindings(panel) if (row["page"], row["index"] + 1) == (page, button)), None)
        if not row:
            return
        try:
            async with self.transport.lock(panel):
                token = (await self.transport.status(panel))[:4].hex()
                if self.studio.confirmed_design(panel) is not applied or token != applied["token"]:
                    return
            self.overrides.get(panel, {}).pop((page, button), None)
            if applied.get("values"):
                cancel_preview = self.studio.live_values.preview_switch_icons(panel, row["source"], on)
            await self.control_entity(row["source"], "on" if on else "off")
            cancel_preview = None
        except (ClientError, OSError, ValueError, HomeAssistantError):
            LOGGER.warning("Could not control the Home Assistant entity for Button+ %s, button %s", panel, button)
        finally:
            if cancel_preview:
                cancel_preview()
            self.queue_switch_sync(panel)

    def queue_switch_sync(self, panel):
        if not self.bindings(panel):
            return
        self.pending_sync.add(panel)
        if panel not in self.sync_tasks:
            task = self.studio.spawn(self.sync_switches(panel))
            if not task.done():
                self.sync_tasks[panel] = task

    async def sync_switches(self, panel):
        """Reconcile switch states for the active panel layout."""
        try:
            while panel in self.pending_sync:
                self.pending_sync.remove(panel)
                async with self.transport.lock(panel):
                    if self.paired(panel) and (bindings := self.bindings(panel)):
                        await self.sync_switches_locked(panel, bindings)
        except (ClientError, OSError, ValueError):
            LOGGER.debug("Could not synchronize Button+ toggle faces for %s", panel, exc_info=True)
        finally:
            self.sync_tasks.pop(panel, None)
            self.pending_sync.discard(panel)

    async def sync_switches_locked(self, panel, bindings):
        """Keep unresolved buttons unchanged while confirming the other switches."""
        state = await self.command(
            panel, "core/switch-sync/get", b"\0", "core/switch-sync/state",
            lambda data: len(data) in (11, 12) and any(data[:4]) and 1 <= data[8] <= 64 and data[10] <= 1,
        )
        design = self.studio.confirmed_design(panel)
        if not design or state[4:8].hex() != design["token"]:
            return
        page = state[8]
        mask = state[9] | (state[11] << 8 if len(state) == 12 else 0)
        desired = {}
        for row in bindings:
            key = row["page"], row["index"] + 1
            override = self.overrides.get(panel, {}).get(key)
            _, capability = self.studio.devices.reading(row["source"])
            value = (capability or {}).get("value")
            desired[key] = override if override is not None else value if isinstance(value, bool) else None

        # A complete visible handshake needs no separate panel read. Other pages
        # and ordinary live updates need a comparison before individual writes.
        states = {}
        if not state[10] or any(key[0] != page or value is None for key, value in desired.items()):
            states = await self.read_buttons(panel)
            if self.studio.confirmed_design(panel) is not design:
                return
            desired = {key: states[key] if value is None else value
                       for key, value in desired.items() if key in states}
        if state[10]:
            visible = {key: on for key, on in desired.items() if key[0] == page}
            if mask != sum(1 << (button - 3) for _, button in visible):
                return
            on = sum(1 << (button - 3) for (_, button), value in visible.items() if value)
            request = state[:10] + on.to_bytes(len(state) - 10, "little")
            ack = await self.command(
                panel, "core/switch-sync/set", request, "core/switch-sync/ack",
                lambda data: len(data) == len(request) + 1 and data[:-1] == request,
            )
            if ack[-1]:
                raise ValueError("The panel rejected startup switch synchronization.")
            self.update_buttons(panel, visible)
            states.update(visible)
        for (page, button), on in desired.items():
            if states[page, button] != on:
                await self.write_button(panel, page, button, on)

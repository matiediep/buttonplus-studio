import asyncio
import json
import struct
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock
from urllib.parse import quote

from custom_components.buttonplus_studio.studio import Studio
from custom_components.buttonplus_studio.transport import (
    OVERVIEW_CLOSE,
    OVERVIEW_LOWER,
    OVERVIEW_PRIMARY,
    OVERVIEW_RAISE,
    WIDE_DEVICE_CONTEXT,
)


class OverviewShortcutsTest(unittest.IsolatedAsyncioTestCase):
    async def test_repeated_input_reaches_the_action_and_events_once(self):
        studio = object.__new__(Studio)
        panel = "123456"
        layout = {"token": "deadbeef"}
        studio.data = {"applied": {panel: layout}}
        studio.hass = SimpleNamespace(bus=SimpleNamespace(async_fire=Mock()))
        studio.automation = SimpleNamespace(button_input=Mock())
        tasks = []
        studio.spawn = lambda coroutine: tasks.append(asyncio.create_task(coroutine))
        studio.button_actions.run_gesture = AsyncMock()
        frame = struct.pack("<BBBII", 1, 3, 2, 1, 1)

        studio.receive(panel, "core/button/input", frame)
        studio.receive(panel, "core/button/input", frame)
        await asyncio.gather(*tasks)

        studio.automation.button_input.assert_called_once_with(panel, 1, 3, 2, 0, 1)
        studio.hass.bus.async_fire.assert_called_once_with(
            "buttonplus_studio_click", {"panel_id": panel, "page": 1, "button": 3, "gesture": "click"}
        )
        studio.button_actions.run_gesture.assert_awaited_once_with(panel, layout, 1, 3, "click", 0, 2)

    async def test_shortcuts_dispatch_to_selected_device_only(self):
        studio = object.__new__(Studio)
        light = "ha-device:room|dim.light.desk"
        data = {"broker": "ha-api", "topic": "light.desk", "payload": "toggle", "event": "click"}
        lamp = {"id": "ha-device:room|onoff.light.desk", "power": "mqtt|" + quote(json.dumps(data), safe=""),
                "level": light, "actions": [None] * 5}
        playback = "media-toggle|ha-device:room|speaker_playing.media_player.stereo"
        lower = "adjust|ha-device:room|volume_set.media_player.stereo|-5"
        media = {"id": "ha-device:room|state.media_player.stereo", "playback": True,
                 "actions": [playback, None, None, None, None, lower, None]}
        close = "cover|ha-device:room|state.cover.shade|close"
        cover = {"id": "ha-device:room|state.cover.shade", "coverType": "blind",
                 "actions": [None, close, None, None]}
        panel = "123456"
        applied = {"token": "deadbeef", "state": {"panels": [{"id": panel, "count": 2, "pages": [
            {"enabled": True, "devices": [lamp, media, cover]},
        ]}]}}
        studio.data = {"applied": {panel: applied}}
        studio.button_actions.device_repeat_inflight = set()
        studio.source_actions.volume_actions = asyncio.Lock()
        studio.source_actions.temperature_actions = asyncio.Lock()
        calls = []

        async def panel_status(_):
            return bytes.fromhex("deadbeef")

        async def dispatch(action):
            calls.append(action)

        studio.transport = SimpleNamespace(status=panel_status, lock=lambda _: asyncio.Lock())
        studio.queue_values = lambda _: None
        studio.source_actions.action = studio.source_actions.numeric_action = studio.source_actions.media_action = studio.source_actions.cover_action = dispatch
        for device, button, code in (
            (0, 3, OVERVIEW_PRIMARY), (0, 3, OVERVIEW_RAISE), (1, 4, OVERVIEW_PRIMARY),
            (1, 4, OVERVIEW_LOWER), (2, 3, OVERVIEW_CLOSE), (2, 6, OVERVIEW_CLOSE),
        ):
            await studio.button_actions.run_gesture(panel, applied, 1, button, "click", WIDE_DEVICE_CONTEXT + device, code)

        self.assertEqual(calls, [data, f"adjust|{light}|5", playback, lower, close])

    async def test_mixed_group_dispatches_one_direction_to_homey_and_home_assistant(self):
        studio = object.__new__(Studio)
        panel = "123456"
        homey = "12345678-0000-0000-0000-000000000000|onoff"
        native = "ha-device:room|onoff.light.desk"
        config = {"broker": "ha-api", "topic": "light.desk", "payload": "toggle", "event": "click"}
        devices = [{"id": homey, "status": homey, "power": "toggle|" + homey, "actions": [None] * 5},
                   {"id": native, "status": native, "power": "mqtt|" + quote(json.dumps(config), safe=""),
                    "actions": [None] * 5}]
        page = {"enabled": True, "devices": devices,
                "deviceGroups": [{"id": "garden", "name": "Tuin", "members": [homey, native]}]}
        applied = {"token": "deadbeef", "state": {"panels": [{"id": panel, "count": 3, "pages": [page]}]}}
        studio.data = {"applied": {panel: applied}}
        studio.transport = SimpleNamespace(status=AsyncMock(return_value=bytes.fromhex("deadbeef")),
                                           lock=lambda _: asyncio.Lock())
        studio.source_actions.action = AsyncMock()
        studio.peers = SimpleNamespace(template_action=AsyncMock(),
                                       template_read=AsyncMock(return_value={homey: {"value": True}}))
        studio.reading = lambda *_: {"value": False}
        studio.queue_values = Mock()

        for button, code, verb in ((2, 10, "on"), (3, 19, "off")):
            await studio.button_actions.run_gesture(panel, applied, 1, button, "click", WIDE_DEVICE_CONTEXT, code)
            studio.peers.template_action.assert_awaited_with(panel, verb + "|" + homey)
            studio.source_actions.action.assert_awaited_with({**config, "payload": "turn_" + verb})
        studio.peers.template_read.assert_awaited_once_with(panel, {homey})

import asyncio
import struct
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch
from urllib.parse import quote

from homeassistant.components.media_player.const import MediaPlayerEntityFeature
from homeassistant.core import State

from custom_components.buttonplus_studio.media_groups import MediaGroups, group_numbers
from custom_components.buttonplus_studio.studio import Studio
from custom_components.buttonplus_studio.transport import WIDE_DEVICE_CONTEXT


class TestMediaGroups(IsolatedAsyncioTestCase):
    def test_directed_media_buttons(self):
        """Check directed playback and reject legacy or unsupported targets."""
        from custom_components.buttonplus_studio.button_actions import media_overview_action
        from custom_components.buttonplus_studio.transport import device_input
        target = "ha|media_playing.media_player.test"
        device = {"playback": True, "actions": ["media-toggle|" + target] + [None] * 6}
        self.assertTrue(device_input(128, 3, 242))
        self.assertFalse(device_input(101, 3, 242))
        self.assertEqual(media_overview_action(device, 242), "media-play|" + target)
        self.assertEqual(media_overview_action(device, 243), "media-pause|" + target)
        self.assertIsNone(media_overview_action(device, 246))
        self.assertIsNone(media_overview_action({**device, "playback": False}, 242))

    def test_group_numbers_include_off_page_peers_and_skip_single_players(self):
        self.assertEqual(group_numbers({
            "living": ["coordinator"], "office": ["kitchen"], "solo": [],
            "garden": ["coordinator"], "kitchen": ["office"], "bedroom": ["garden"],
        }), {"living": 1, "office": 2, "garden": 1, "kitchen": 2, "bedroom": 1})

    async def test_volume_taps_accumulate_while_the_speaker_reports_the_old_level(self):
        studio = Studio.__new__(Studio)
        studio.source_actions.volume_actions = asyncio.Lock()
        studio.source_actions.volume_targets = {}
        reported = {"value": .4, "setable": True}
        studio.devices = SimpleNamespace(reading=lambda _: (True, reported))
        writes = []

        async def service(domain, command, data, *, blocking):
            self.assertEqual((domain, command, blocking), ("media_player", "volume_set", True))
            writes.append(data["volume_level"])

        studio.hass = SimpleNamespace(services=SimpleNamespace(async_call=service))
        source = "ha-entity:media_player.jasper|volume_set.media_player.jasper"
        await studio.source_actions.numeric_action(f"adjust|{source}|5")
        await studio.source_actions.numeric_action(f"adjust|{source}|5")
        await studio.source_actions.numeric_action(f"adjust|{source}|-5")
        self.assertEqual(writes, [.45, .5, .45])

    async def test_play_waits_for_panel_refresh_and_leaves_lock_free_for_media_action(self):
        panel, token = "abcdef", "11223344"
        play = "media-toggle|ha-entity:media_player.jasper|media_playing.media_player.jasper"
        applied = {"token": token, "state": {"panels": [{
            "id": panel, "count": 3, "pages": [{"enabled": True, "devices": [{
                "id": "ha-entity:media_player.jasper|state.media_player.jasper",
                "actions": [play, None, None, None, None, None, None],
            }]}],
        }]}}
        studio = Studio.__new__(Studio)
        studio.data = {"applied": {panel: applied}}
        lock = asyncio.Lock()
        calls = []

        async def status(_):
            self.assertTrue(lock.locked())
            return bytes.fromhex(token)

        async def media_action(action):
            self.assertFalse(lock.locked())
            calls.append(action)

        studio.transport = SimpleNamespace(status=status, lock=lambda _: lock)
        studio.source_actions.media_action = media_action
        studio.queue_values = lambda _: calls.append("refresh")
        async with lock:
            press = asyncio.create_task(studio.button_actions.run_gesture(
                panel, applied, 1, 3, "click", WIDE_DEVICE_CONTEXT, 2,
            ))
            await asyncio.sleep(0)
            self.assertFalse(press.done())
            self.assertEqual(calls, [])
        await press
        self.assertEqual(calls, [play, "refresh"])

    async def test_group_status_and_actions_use_native_entity_ids(self):
        states = {
            name: State(name, "playing", {"supported_features": int(MediaPlayerEntityFeature.GROUPING),
                                        "group_members": members})
            for name, members in {
                "media_player.living": ["media_player.living", "media_player.kitchen"],
                "media_player.kitchen": ["media_player.living", "media_player.kitchen"],
                "media_player.bedroom": [],
                "media_player.other": [],
            }.items()
        }
        calls = []

        async def service(domain, name, data, *, blocking):
            calls.append((domain, name, data, blocking))

        hass = SimpleNamespace(states=SimpleNamespace(get=states.get, async_all=lambda _: states.values()),
                               services=SimpleNamespace(async_call=service))
        registry = SimpleNamespace(async_get=lambda entity: SimpleNamespace(
            platform="sonos" if entity == "media_player.other" else "bluesound", disabled_by=None))
        groups = MediaGroups(hass, registry)
        snapshot = groups.snapshot("media_player.kitchen")
        self.assertEqual({row["id"]: row["linked"] for row in snapshot},
                         {"media_player.living": True, "media_player.bedroom": False})
        encoded = quote("ha-entity:media_player.kitchen|state.media_player.kitchen", safe="")
        self.assertEqual(groups.preview_values(["studio-media-group|" + encoded]),
                         [{"id": encoded, "value": ["media_player.living"]}])
        await groups.change("media_player.kitchen", "media_player.living", False)
        await groups.change("media_player.kitchen", "media_player.bedroom", True)
        self.assertEqual(calls, [
            ("media_player", "unjoin", {"entity_id": "media_player.kitchen"}, True),
            ("media_player", "join", {"entity_id": "media_player.living", "group_members": ["media_player.bedroom"]}, True),
        ])
        with self.assertRaisesRegex(ValueError, "compatibele"):
            await groups.change("media_player.kitchen", "media_player.other", True)

    async def test_individual_bluos_volume_explicitly_excludes_the_group(self):
        studio = Studio.__new__(Studio)
        entity = "media_player.kitchen"
        source = f"ha-entity:{entity}|volume_set.{entity}"
        entry = SimpleNamespace(platform="bluesound")
        studio.devices = SimpleNamespace(entities=SimpleNamespace(async_get=lambda _: entry),
                                         reading=lambda _: (True, {"value": .3, "setable": True}))
        studio.hass = SimpleNamespace()
        player = SimpleNamespace(coordinator=SimpleNamespace(player=SimpleNamespace(base_url="http://10.0.0.5:11000")))
        with (patch("custom_components.buttonplus_studio.media_favorites.registered_player", return_value=(entry, player)),
              patch("custom_components.buttonplus_studio.bluos_favorites.set_volume", new_callable=AsyncMock) as setter):
            await studio.source_actions.numeric_action(f"adjust|{source}|5")
            setter.assert_awaited_once_with(studio.hass, "http://10.0.0.5:11000", 35, grouped=False)

    async def test_group_volume_uses_all_current_members_and_checks_the_peer_grant(self):
        members = ["media_player.living", "media_player.kitchen"]
        supported = MediaPlayerEntityFeature.GROUPING | MediaPlayerEntityFeature.VOLUME_SET
        states = {entity: State(entity, "playing", {"supported_features": int(supported),
                  "group_members": members, "volume_level": .25}) for entity in members}
        calls = []

        async def service(domain, operation, data, *, blocking):
            calls.append((domain, operation, data, blocking))

        async def adjust(action):
            calls.append(action)

        hass = SimpleNamespace(data={}, states=SimpleNamespace(get=states.get),
                               services=SimpleNamespace(async_call=service))
        registry = SimpleNamespace(async_get=lambda _: SimpleNamespace(platform="heos", disabled_by=None))
        groups = MediaGroups(hass, registry)

        with self.assertRaisesRegex(ValueError, "niet beschikbaar"):
            await groups.control(members[1], "volume", "5", {members[1]}, adjust)
        self.assertEqual(calls, [])
        await groups.control(members[1], "volume", "5", set(members), adjust)
        self.assertEqual(calls, [
            f"adjust|ha-entity:{member}|volume_set.{member}|5" for member in members
        ])
        await groups.control(members[1], "playback", "")
        self.assertEqual(calls[-1], ("media_player", "media_play_pause", {"entity_id": members[0]}, True))

        for command in ("play", "pause"):
            await groups.control(members[1], command, "")
            self.assertEqual(calls[-1], ("media_player", "media_" + command, {"entity_id": members[0]}, True))

    async def test_group_peer_changes_refresh_the_panel_without_a_direct_binding(self):

        entity = "media_player.kitchen"
        payload = {"entity_id": entity, "old_state": State(entity, "playing", {}),
                   "new_state": State(entity, "playing", {"group_members": ["media_player.living", entity]})}
        studio = Studio.__new__(Studio)
        studio.data = {"applied": {"panel": {"state": {"panels": [{"id": "panel", "pages": [{}]}]}}}, "placements": {}}
        studio.source_actions.volume_targets = {}
        studio.energy_manager = SimpleNamespace(data={})
        studio.media_devices = lambda target: [("media_player.living", {"groups": [{"id": entity}]})] if target else []
        queued = []
        studio.queue_values = lambda panel, **options: queued.append(panel)
        studio.entity_changed(SimpleNamespace(data=payload))
        self.assertEqual(queued, ["panel"])

        payload["old_state"] = payload["new_state"]
        studio.entity_changed(SimpleNamespace(data=payload))
        self.assertEqual(queued, ["panel"])


    async def test_held_volume_matches_click_and_does_not_enqueue_while_busy(self):
        from custom_components.buttonplus_studio.transport import MEDIA_VOLUME_REPEAT, decode_input

        panel, token = "panel", "11223344"
        minus = "adjust|studio-home-assistant|volume_set.media_player.living|-5"
        plus = "adjust|studio-home-assistant|volume_set.media_player.living|5"
        devices = [{"actions": [None] * 5 + [minus, plus]}]
        applied = {"token": token, "state": {"panels": [{
            "id": panel, "count": 1, "pages": [{"enabled": True, "devices": devices}],
        }]}}
        studio = Studio.__new__(Studio)
        studio.data = {"applied": {panel: applied}}
        studio.source_actions.temperature_actions = asyncio.Lock()
        studio.source_actions.volume_actions = asyncio.Lock()
        studio.button_actions.device_repeat_inflight = set()
        studio.queue_values = lambda _: None
        started, complete = asyncio.Event(), asyncio.Event()
        writes = []

        async def status(_):
            return bytes.fromhex(token)

        async def write(action):
            writes.append(action)
            started.set()
            await complete.wait()

        async def gesture(button, kind):
            packet = struct.pack("<BBBIIH", 1, button, kind, 1, 2, 0)
            page, button, kind, context, _, _ = decode_input(packet)
            await studio.button_actions.run_gesture(panel, applied, page, button, "click", context, kind)

        studio.transport = SimpleNamespace(status=status, lock=lambda _: asyncio.Lock())
        studio.source_actions.numeric_action = write
        first = asyncio.create_task(gesture(2, MEDIA_VOLUME_REPEAT))
        await asyncio.wait_for(started.wait(), timeout=1)
        await gesture(1, MEDIA_VOLUME_REPEAT)
        self.assertEqual(writes, [plus])
        complete.set()
        await first
        await gesture(1, MEDIA_VOLUME_REPEAT)
        await gesture(2, 28)
        self.assertEqual(writes, [plus, minus, plus])


class TestSonosMute(IsolatedAsyncioTestCase):
    async def test_group_and_solo_mute(self):
        """Use every group member, then follow a player that leaves the group."""
        from custom_components.buttonplus_studio.sonos_group_mute import snapshot, anchors
        from custom_components.buttonplus_studio.panel_automation import switch_entity
        a, b = "media_player.one", "media_player.two"
        def player(entity, muted, members):
            """Model a mute-capable Sonos speaker."""
            return State(entity, "playing", {"is_volume_muted": muted, "group_members": members,
                         "supported_features": MediaPlayerEntityFeature.VOLUME_MUTE})
        states = {a: player(a, False, [a, b]), b: player(b, True, [a, b])}
        hass = SimpleNamespace(states=SimpleNamespace(get=states.get), services=SimpleNamespace(async_call=AsyncMock()))
        registry = SimpleNamespace(async_get=lambda _: SimpleNamespace(platform="sonos", disabled_by=None, hidden_by=None))
        groups = MediaGroups(hass, registry)
        self.assertEqual(switch_entity(f"ha-entity:{b}|sonos_group_mute.{b}"), b)
        self.assertEqual(snapshot(hass, registry, states[b]), ([a, b], False))
        await groups.mute(b, "toggle")
        hass.services.async_call.assert_awaited_with("media_player", "volume_mute",
            {"entity_id": [a, b], "is_volume_muted": True}, blocking=True)
        old = states[b]
        states[b] = player(b, True, [])
        self.assertEqual(anchors(b, old, states[b]), {a, b})
        await groups.mute(b, "toggle")
        hass.services.async_call.assert_awaited_with("media_player", "volume_mute",
            {"entity_id": [b], "is_volume_muted": False}, blocking=True)
        with self.assertRaises(ValueError):
            await groups.mute(a, "toggle")

"""Regression tests for scene identity, target matching and stale panel choices."""
import asyncio
from types import SimpleNamespace as Row
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock
from uuid import uuid4

from custom_components.buttonplus_studio import light_scenes as scenes
from custom_components.buttonplus_studio.transport import decode_input


class SceneTest(IsolatedAsyncioTestCase):
    def setUp(self):
        """Create a registry with a real room relation and a local lighting scene."""
        self.entries, self.states = {}, {}
        self.ids = [str(uuid4()) for _ in range(3)]
        bulb, group, scene = self.ids
        for entity, device, key, attributes in (
            ("light.one", "one", bulb, {}),
            ("light.room", "group", group, {"entity_id": ["light.one"], "is_hue_group": True, "hue_type": "room"}),
            ("scene.relax", "group", scene, {}),
            ("scene.read", None, "two", {"entity_id": ["light.one"]}),
        ):
            self.entries[entity] = Row(id=key, unique_id=key, device_id=device, area_id="living",
                                       disabled_by=None, hidden_by=None, platform="hue" if device else "homeassistant")
            self.states[entity] = Row(entity_id=entity, name=entity, attributes=attributes, state="unknown")
        hass = Row(states=Row(async_all=lambda domain: [v for k, v in self.states.items() if k.startswith(domain+".")],
                              get=self.states.get), services=Row(async_call=AsyncMock()))
        self.catalogue = Row(hass=hass, entities=Row(async_get=self.entries.get),
                             devices=Row(async_get=lambda key: Row(identifiers={("hue", group if key=="group" else bulb)})),
                             light_area=lambda entity: self.entries[entity].area_id)
        self.room = "studio-light-room:living|onoff"

    def test_exact_matching(self):
        """Reject unknown group membership, mixed scenes and cross-area targets."""
        bulb, group, scene = self.ids
        request = {"scenes": [scene], "groups": [group], "lights": [bulb]}
        self.assertEqual(scenes.hue_links(self.catalogue, request), {scene: {"group": group, "lights": [bulb]}})
        self.assertFalse(scenes.hue_links(self.catalogue, {**request, "lights": []}))
        self.assertEqual(len(scenes.choices(self.catalogue)[self.room]), 2)
        self.states["scene.read"].attributes["entity_id"].append("switch.door")
        self.assertEqual(len(scenes.choices(self.catalogue)[self.room]), 1)
        self.entries["light.one"].area_id = "kitchen"
        self.assertNotIn(self.room, scenes.choices(self.catalogue))

    async def test_stale(self):
        """A renamed scene never changes another light on a stale button press."""
        applied = {"token": "deadbeef"}
        transport = Row(lock=lambda panel: asyncio.Lock(), record=lambda panel: {}, value_batch_locked=AsyncMock())
        studio = Row(devices=self.catalogue, hass=self.catalogue.hass, transport=transport,
                     confirmed_design=lambda panel: applied)
        self.assertIsNotNone(decode_input(bytes([1, 3, 228, 1])+bytes(21)))
        self.assertIsNone(decode_input(bytes([1, 3, 228, 1])+bytes(9)))
        args = (studio, "panel", applied, 1, 0, self.room)
        await scenes.handle(*args, 228, b"")
        version = transport.value_batch_locked.call_args.args[2][4:12]
        self.states["scene.read"].name = "New"
        await scenes.handle(*args, 64, version)
        studio.hass.services.async_call.assert_not_called()
        await scenes.handle(*args, 64, transport.value_batch_locked.call_args.args[2][4:12])
        studio.hass.services.async_call.assert_awaited_once_with("scene", "turn_on", {"entity_id":"scene.read"}, blocking=True)

    def test_single_zigbee_endpoint(self):
        """Device-level proof is valid only for a single endpoint."""
        from hashlib import sha256
        bulb, group, scene = self.ids
        address = "00:11:22:33:44:55:66:77"
        key = "z:" + sha256(address.encode()).hexdigest()[:32]
        for entity, entry in self.entries.items():
            entry.entity_id = entity
        self.catalogue.entities.entities = self.entries
        self.catalogue.devices.async_get = lambda item: Row(
            identifiers={("hue", group if item == "group" else bulb)}, connections={("zigbee", address)})
        request = {"scenes":[scene], "groups":[group], "lights":[key]}
        self.assertEqual(scenes.hue_links(self.catalogue, request)[scene]["lights"], [key])
        self.entries["light.extra"] = self.entries["light.one"]
        self.assertFalse(scenes.hue_links(self.catalogue, request))

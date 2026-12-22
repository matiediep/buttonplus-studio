"""Prove the HA workspace scope and the authenticated Studio peer transport."""

from asyncio import Lock
from copy import deepcopy
import json
from time import time
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import AsyncMock, patch

from aiohttp import web
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from custom_components.buttonplus_studio import panel_workspace
from custom_components.buttonplus_studio.controller_links import ControllerLinks
from custom_components.buttonplus_studio.design_snapshot import panel_archive_state
from custom_components.buttonplus_studio.button_actions import lamp_mode_action
from custom_components.buttonplus_studio.studio import Studio
from custom_components.buttonplus_studio.studio_peers import StudioPeers
from custom_components.buttonplus_studio.homey_status import HomeyPanelStatus
from custom_components.buttonplus_studio.transport import WIDE_DEVICE_CONTEXT


class TestPanelWorkspace(TestCase):
    def test_saved_pin_template_is_available_and_archives_follow_references(self):
        """Keep saved PIN templates usable after reopening a panel workspace."""
        panel = {"id": "000001", "name": "Panel", "pages": [{"id": "p1", "modules": []}]}
        source = {"version": 1, "panels": [panel], "screens": [], "modules": []}
        owner = {"kind": "home-assistant", "id": "ha-a"}
        previous = panel_workspace.read(source, "000001", owner, panel_archive_state)
        pin = {"id": "pin", "kind": "pin", "name": "PIN-proef"}
        draft = deepcopy(previous["state"])
        draft["pageTemplates"].append(pin)
        saved = panel_workspace.merge(source, "000001", draft, previous["revision"], panel_archive_state)
        reopened = panel_workspace.read(saved, "000001", owner, panel_archive_state)
        self.assertEqual(reopened["state"]["pageTemplates"], [pin])
        self.assertEqual(panel_archive_state(saved, saved["panels"][0])["pageTemplates"], [])
        linked = deepcopy(reopened["state"])
        linked["panels"][0]["pages"][0]["navigation"] = {
            "1": {"page": "p2", "gesture": "click", "pin": {"templateId": "pin", "codes": ["0123"]}}
        }
        linked["panels"][0]["pages"].append({"id": "p2", "modules": []})
        placed = panel_workspace.merge(saved, "000001", linked, reopened["revision"], panel_archive_state)
        self.assertEqual(panel_archive_state(placed, placed["panels"][0])["pageTemplates"], [pin])

    def test_scoped_version_and_changes(self):
        def panel(key, screen):
            return {"id": key, "name": screen, "pages": [{"id": "p1", "name": "Start",
                                                        "screen": screen, "modules": []}]}

        source = {"version": 1, "panels": [panel("000001", "a"), panel("000002", "b")],
                  "screens": [{"id": "a", "name": "Kitchen"}, {"id": "b", "name": "Hall"}],
                  "modules": [], "palette": []}
        owner = {"kind": "home-assistant", "id": "ha-a"}
        current = panel_workspace.read(source, "000001", owner, panel_archive_state)
        self.assertEqual([screen["id"] for screen in current["state"]["screens"]], ["a"])
        source["panels"][1]["pages"][0]["name"] = "Unrelated"
        unchanged = panel_workspace.read(source, "000001", owner, panel_archive_state, current["revision"])
        self.assertTrue(unchanged["unchanged"])
        edit = deepcopy(current["state"])
        edit["panels"][0]["pages"][0]["name"] = "Changed"
        result = panel_workspace.merge(source, "000001", edit, current["revision"], panel_archive_state)
        self.assertEqual(result["panels"][0]["pages"][0]["name"], "Changed")
        self.assertEqual(result["panels"][1], source["panels"][1])
        with self.assertRaisesRegex(ValueError, "elders gewijzigd"):
            panel_workspace.merge(result, "000001", edit, current["revision"], panel_archive_state)
        edit["screens"].append({"id": "b", "name": "Wrong panel"})
        with self.assertRaisesRegex(ValueError, "gedeeld"):
            panel_workspace.merge(source, "000001", edit, current["revision"], panel_archive_state)


class TestNativeDesignSave(IsolatedAsyncioTestCase):
    async def test_workspace_and_editor_keep_their_own_revision_preconditions(self):
        studio = object.__new__(Studio)
        studio.entry = SimpleNamespace(entry_id="ha-a")
        studio.edit, studio.compiler_slot = Lock(), Lock()
        studio.placement = SimpleNamespace(resetting_panel=lambda: False)
        studio.save = AsyncMock()
        studio.public_panels = lambda: [{"id": "000001"}]
        studio.data = {"revision": 4, "icons": [], "applied": {}, "placements": {}, "state": {
            "version": 1, "panels": [{"id": "000001", "name": "Kitchen", "pages": [
                {"id": "p1", "name": "Start", "screen": "a", "modules": []},
            ]}], "screens": [{"id": "a", "name": "Kitchen"}], "modules": [], "palette": [],
        }}
        route = "/studio/controller/panel-workspace"
        current = await studio.dispatch("GET", route, {"panelId": "000001"})
        edit = deepcopy(current["state"])
        edit["panels"][0]["pages"][0]["name"] = "Restored name"
        request = {"panelId": "000001", "expectedOwner": current["owner"],
                   "expectedRevision": current["revision"], "state": edit}
        with patch("custom_components.buttonplus_studio.designs.validate_draft", side_effect=lambda state, _: state):
            result = await studio.dispatch("POST", route, request)
            self.assertEqual(result["state"]["panels"][0]["pages"][0]["name"], "Restored name")
            self.assertNotEqual(result["revision"], current["revision"])
            with self.assertRaisesRegex(ValueError, "elders gewijzigd"):
                await studio.dispatch("POST", route, request)
            with self.assertRaisesRegex(ValueError, "elders gewijzigd"):
                await studio.dispatch("POST", "/studio/state", {"expectedRevision": "4", "state": studio.data["state"]})
        studio.save.assert_awaited_once()
        self.assertEqual(studio.data["revision"], 5)


class TestStudioPeers(IsolatedAsyncioTestCase):
    async def test_template_action_requires_current_panel_token_peer_and_active_target(self):
        studio = object.__new__(Studio)
        panel, peer = "123456", "homey-a"
        live = "ha-device:abc|onoff.light.desk"
        studio.data = {
            "studioPeers": {peer: {}},
            "directTemplateDevices": {panel: {peer: ["light.desk", "light.garden"]}},
            "directLiveInputs": {panel: {"peer": peer, "token": "deadbeef", "rows": [
                {"id": 256, "source": live, "devicePage": True, "raw": True},
            ]}},
        }
        seen = []

        async def change(action):
            seen.append(action)
            return {"ok": True}

        studio.source_actions.numeric_action = change
        action = "adjust|ha-device:abc|dim.light.desk|5"
        request = {"panelId": panel, "token": "deadbeef", "action": action}
        with self.assertRaisesRegex(ValueError, "niet gedeeld"):
            await studio.controller_links.run_peer_template_action("other-peer", request)
        with self.assertRaisesRegex(ValueError, "niet gedeeld"):
            await studio.controller_links.run_peer_template_action(peer, {**request, "token": "00000000"})
        with self.assertRaisesRegex(ValueError, "actieve ontwerp"):
            await studio.controller_links.run_peer_template_action(peer, {**request, "action": action.replace("desk", "garden")})
        self.assertEqual(await studio.controller_links.run_peer_template_action(peer, request), {"ok": True})
        self.assertEqual(seen, [action])

    def test_remote_homey_lamp_power_keeps_its_device_action(self):
        source = "01234567-1234-1234-1234-123456789abc|onoff"
        item = {"power": "toggle|" + source, "actions": []}
        self.assertEqual(lamp_mode_action(item, [3, 5], 3, 19), ("toggle|" + source, None))
        self.assertEqual(lamp_mode_action(item, [3, 5], 2, 9), ("on|" + source, None))


    async def test_verified_panel_press_reaches_homey_only_for_the_homey_entry(self):
        studio = object.__new__(Studio)
        panel = "123456"
        lamps = [
            {"id": "ha-device:abc|onoff.light.desk", "actions": [None] * 5},
            {"id": "01234567-1234-1234-1234-123456789abc|onoff", "actions": [None] * 5},
        ]
        for lamp in lamps:
            lamp["power"] = "toggle|" + lamp["id"]
        applied = {"token": "deadbeef", "state": {"panels": [
            {"id": panel, "count": 2, "pages": [{"enabled": True, "devices": lamps}]},
        ]}}
        studio.data = {"applied": {panel: applied}}
        calls = []

        async def panel_status(_):
            return bytes.fromhex("deadbeef")

        async def send(target, action):
            calls.append((target, action))

        studio.transport = SimpleNamespace(status=panel_status, lock=lambda _: Lock())
        studio.peers = SimpleNamespace(template_action=send)
        studio.queue_values = lambda _: None
        await studio.button_actions.run_gesture(panel, applied, 1, 3, "click", WIDE_DEVICE_CONTEXT + 1, 19)
        self.assertEqual(calls, [(panel, lamps[1]["power"])])
        await studio.button_actions.run_gesture(panel, {**applied, "token": "ffffffff"}, 1, 3, "click", WIDE_DEVICE_CONTEXT + 1, 19)
        self.assertEqual(len(calls), 1)

        # A custom template moves power to the third position on a two-module panel.
        applied["state"]["pageTemplates"] = [{"id": "lights", "lampLayout": {
            "slots": ["dim", None, "on", "tint", None], "start": "dim"}}]
        applied["state"]["panels"][0]["pages"][0]["templateId"] = "lights"
        await studio.button_actions.run_gesture(panel, applied, 1, 3, "click", WIDE_DEVICE_CONTEXT + 1, 19)
        self.assertEqual(len(calls), 1)
        await studio.button_actions.run_gesture(panel, applied, 1, 5, "click", WIDE_DEVICE_CONTEXT + 1, 19)
        self.assertEqual(calls, [(panel, lamps[1]["power"])] * 2)

        # Only the second group member supports this assigned color direction.
        model = applied["state"]["pageTemplates"][0]
        model.update(kind="lamp", lampGestures=["detail", "toggle", "hueUp", "dim"])
        target = applied["state"]["panels"][0]["pages"][0]
        target["deviceGroups"] = [{"id": "pair", "members": [lamp["id"] for lamp in lamps]}]
        lamps[1]["hue"] = lamps[1]["id"].split("|")[0] + "|light_hue"
        studio.source_actions = SimpleNamespace(repeat_busy=lambda _: False)
        calls.clear()
        for code in (234, 235):
            await studio.button_actions.run_gesture(panel, applied, 1, 3, "click", WIDE_DEVICE_CONTEXT, code)
        self.assertEqual(calls, [(panel, "adjust|" + lamps[1]["hue"] + "|" + str(15 / 360))])
        model["lampGestures"][2] = "tintUp"
        lamps[1]["temperature"] = lamps[1]["id"].split("|")[0] + "|light_temperature"
        await studio.button_actions.run_gesture(panel, applied, 1, 3, "click", WIDE_DEVICE_CONTEXT, 237)
        self.assertEqual(calls[-1], (panel, "adjust|" + lamps[1]["temperature"] + "|" + str(100 / 4300)))

    async def test_shared_placement_requires_the_grant_and_both_open_revisions(self):
        studio = object.__new__(Studio)
        studio.data = {"studioPeers": {"homey-a": {"address": "192.168.1.20"},
                                      "homey-b": {"address": "192.168.1.21"}}}
        grant = studio.homey_status = HomeyPanelStatus(None)
        grant.address, grant.panel_id = "192.168.1.20", "btn_000001"
        grant.panel, grant.placement_token = {"id": "000001"}, "scoped-token"
        draft, placement = "a" * 64, "b" * 64
        current_draft, current_placement = draft, placement
        calls = []

        async def homey_placement(method, payload):
            calls.append((method, payload))
            return {"expectedRevision": current_placement} if "operationId" not in payload else {"status": "running"}

        async def workspace(method, payload):
            self.assertEqual(method, "GET")
            return {"unchanged": payload["knownRevision"] == current_draft, "revision": current_draft,
                    "owner": {"kind": "homey", "id": "homey-a"}, "panelId": "btn_000001"}

        grant.placement = homey_placement
        studio.peers = StudioPeers(studio)
        studio.peers.request_homey = workspace
        body = {"peerId": "homey-a", "panelId": "btn_000001", "workspaceRevision": draft}
        with self.assertRaisesRegex(ValueError, "niet gedeeld"):
            await studio.controller_links.place_peer_workspace("GET", {**body, "peerId": "homey-b"})
        with self.assertRaisesRegex(ValueError, "niet gedeeld"):
            await studio.controller_links.place_peer_workspace("GET", {**body, "panelId": "btn_000002"})
        self.assertEqual(calls, [])
        self.assertEqual((await studio.controller_links.place_peer_workspace("GET", body))["expectedRevision"], placement)
        request = {**body, "operationId": "1" * 32, "expectedRevision": placement}
        current_draft = "c" * 64
        with self.assertRaisesRegex(ValueError, "elders gewijzigd"):
            await studio.controller_links.place_peer_workspace("POST", request)
        current_draft, current_placement = draft, "d" * 64
        with self.assertRaisesRegex(ValueError, "elders gewijzigd"):
            await studio.controller_links.place_peer_workspace("POST", request)
        self.assertTrue(all(method == "GET" for method, _ in calls))
        current_placement = placement
        self.assertEqual(await studio.controller_links.place_peer_workspace("POST", request), {"status": "running"})
        self.assertEqual(calls[-1], ("POST", {"panelId": "000001", "operationId": "1" * 32,
                                             "expectedRevision": placement}))

    async def test_known_homey_panel_is_protected_before_pairing_and_when_homey_is_offline(self):
        stored = []

        async def save():
            stored.append(deepcopy(studio.data))

        studio = SimpleNamespace(data={"studioPeers": {"homey-a": {"id": "homey-a"}}}, edit=Lock(), save=save)
        studio.controller_links = ControllerLinks(studio)
        peers = StudioPeers(studio)

        async def connected(method, body):
            self.assertEqual((method, body), ("GET", {"peerId": "homey-a"}))
            return {"ownedPanelIds": ["000001", "000003"], "panels": [{"controller": "homey", "id": "btn_000001", "name": "Kitchen"}]}

        peers.request_homey = connected
        with self.assertRaisesRegex(ValueError, "beheerd door Homey"):
            await peers.check_pairing_owner("000001")
        with self.assertRaisesRegex(ValueError, "beheerd door Homey"):
            await peers.check_pairing_owner("000003")
        await peers.index()
        self.assertEqual(len(stored), 1)

        async def offline(*args):
            raise TimeoutError

        offline_studio = SimpleNamespace(data=stored[-1], edit=Lock(), save=save)
        offline_studio.controller_links = ControllerLinks(offline_studio)
        peers = StudioPeers(offline_studio)
        peers.request_homey = offline
        self.assertEqual(await peers.index(), [])
        with self.assertRaisesRegex(ValueError, "beheerd door Homey"):
            await peers.check_pairing_owner("000001")
        with self.assertRaisesRegex(ValueError, "paneeleigenaar niet controleren"):
            await peers.check_pairing_owner("000002")
        await peers.check_pairing_owner("000002", verified_unpaired_usb=True)
        async def unpaired():
            return True

        async def already_paired():
            return False

        await peers.check_new_panel_owner("000002", unpaired)
        with self.assertRaisesRegex(ValueError, "op het paneel"):
            await peers.check_new_panel_owner("000002", already_paired)
        with self.assertRaisesRegex(ValueError, "beheerd door Homey"):
            await peers.check_new_panel_owner("000001", unpaired)
        with self.assertRaisesRegex(ValueError, "beheerd door Homey"):
            await peers.check_pairing_owner("000001", verified_unpaired_usb=True)

        async def unregistered(*args):
            return {"ownedPanelIds": [], "panels": [{"controller": "homey", "id": "btn_000001", "name": "Archived design"}]}

        peers.request_homey = unregistered
        peers.studio.data["linkedDesktopPanels"] = {"000001": {"controller": "homey"},
                                                     "000002": {"controller": "desktop"}}
        await peers.check_pairing_owner("000001")
        peers.request_homey = connected
        with self.assertRaisesRegex(ValueError, "beheerd door Homey"):
            await peers.check_pairing_owner("000001")
        peers.studio.data["studioPeers"]["homey-a"]["inboundGrant"] = "1" * 32
        self.assertEqual(await peers.revoke("homey-a", "2" * 32), {"revoked": True})
        self.assertIn("homey-a", peers.studio.data["studioPeers"])
        self.assertEqual(await peers.revoke("homey-a", "1" * 32), {"revoked": True})
        self.assertEqual(peers.studio.data["linkedDesktopPanels"], {"000002": {"controller": "desktop"}})
        self.assertEqual(peers.studio.data["studioPeerPanelInventory"], {})
        await peers.check_pairing_owner("000001")

    async def test_only_authenticated_nonreplayed_workspace_requests_reach_the_owner(self):
        grant = "1" * 32
        key = bytes.fromhex("2" * 64)
        calls = []

        async def dispatch(method, route, body):
            calls.append((method, route, body))
            return {"revision": "new"}

        studio = SimpleNamespace(data={"studioPeers": {"homey-a": {"inboundGrant": grant, "inboundKey": key.hex()}}},
                                 dispatch=dispatch)
        peers = StudioPeers(studio)
        aad = b"buttonplus-studio-peer/v1/" + grant.encode()
        cipher = AESGCM(key)

        def packet(operation, nonce):
            request = json.dumps({"method": "POST", "route": operation, "time": int(time() * 1000),
                                  "body": {"panelId": "000001"}}).encode()
            return nonce + cipher.encrypt(nonce, request, aad + b"/request")

        nonce = b"0" * 12
        wire = packet("/studio/controller/panel-workspace", nonce)
        with self.assertRaises(web.HTTPBadRequest):
            await peers.receive(grant, packet("/studio/panel/remove", b"1" * 12))
        with self.assertRaises(web.HTTPNotFound):
            await peers.receive(grant, wire[:-1] + bytes([wire[-1] ^ 1]))
        answer = await peers.receive(grant, wire)
        result = json.loads(cipher.decrypt(answer[:12], answer[12:], aad + b"/response/" + nonce))
        self.assertEqual(result, {"result": {"revision": "new"}})
        with self.assertRaises(web.HTTPConflict):
            await peers.receive(grant, wire)
        self.assertEqual(len(calls), 1)

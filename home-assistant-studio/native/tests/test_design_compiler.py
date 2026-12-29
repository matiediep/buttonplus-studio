"""Regression tests for the saved-design compiler and the editor placement route."""
import asyncio
import base64
from contextlib import asynccontextmanager
from copy import deepcopy
import hashlib
import json
import re
from pathlib import Path
import struct
import subprocess
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock

from custom_components.buttonplus_studio.design_compiler import compile_saved_design, node_binary, validate_draft
from custom_components.buttonplus_studio.designs import Designs
from custom_components.buttonplus_studio.placement import Placement
from custom_components.buttonplus_studio.studio import Studio


class TestDesignCompiler(IsolatedAsyncioTestCase):
    async def test_upgrade_pages_retries_after_a_failed_save_and_keeps_original_backup(self):
        """A storage failure must not activate a half-migrated draft or consume the upgrade."""
        try:
            node_binary()
        except ValueError as error:
            self.skipTest(str(error))
        web = Path(__file__).parents[1] / "custom_components/buttonplus_studio/www"
        state = json.loads((web / "seed.json").read_text())
        state["panels"] = [{"id": "p", "name": "Panel", "count": 1, "demo": True, "pages": [
            {"id": key, "name": key, "enabled": True, "screen": "welcome", "modules": ["demo-light"]}
            for key in ("first", "second")
        ]}]
        prior = {"state": state, "panels": {}, "applied": {}, "icons": [], "revision": 7, "settings": {}}
        studio = Studio.__new__(Studio)
        studio.data = {}
        studio.storage = SimpleNamespace(load=AsyncMock(return_value=deepcopy(prior)), save=AsyncMock(side_effect=OSError()))
        with self.assertLogs(level="WARNING"):
            await studio.load()
        self.assertEqual(studio.data["state"], state)
        self.assertNotIn("independentPagesV1", studio.data)
        studio.storage.save.side_effect = None
        await studio.load()
        pages = studio.data["state"]["panels"][0]["pages"]
        self.assertNotEqual(pages[0]["screen"], pages[1]["screen"])
        self.assertNotEqual(pages[0]["modules"], pages[1]["modules"])
        self.assertEqual(studio.data["revision"], 8)
        self.assertEqual(studio.backups.export(previous=True)["state"], state)
        studio.storage.load.return_value = deepcopy(studio.data)
        studio.storage.save.reset_mock()
        await studio.load()
        studio.storage.save.assert_not_awaited()

    def test_controller_features(self):
        """Keep the Home Assistant declaration aligned with its bundled editor."""
        support = Studio.design_support(None)
        self.assertEqual(support["schema"], 1)
        self.assertEqual(support["platform"], "home-assistant")
        self.assertIn("mainSheets", support["features"])
        self.assertIn("pageBrightness", support["features"])
        self.assertIn("statusValues", support["features"])
        self.assertIn("dynamicStyle", support["features"])
        self.assertIn("statusLight", support["features"])
        self.assertIn("sheetLight", support["features"])
        self.assertIn("pinAttention", support["features"])
        self.assertIn("verticalAlign", support["features"])
        self.assertIn("incidentBannerOff", support["features"])

    def test_feature_parity(self):
        """Compare every advertised identifier with the actual staged editor."""
        try:
            node = node_binary()
        except ValueError as error:
            self.skipTest(str(error))
        web = Path(__file__).parents[1] / "custom_components/buttonplus_studio/www"
        ids = subprocess.check_output(
            [node, "-p", "JSON.stringify(require('./design-support.js').ids)"], cwd=web, timeout=10)
        self.assertCountEqual(Studio.design_support(None)["features"], json.loads(ids))

    async def test_front_status_values(self):
        """Pass colour rules through the real staged compiler and check the raw binding."""
        web = Path(__file__).parents[1] / "custom_components/buttonplus_studio/www"
        state = json.loads((web / "seed.json").read_text())
        panel = "aabbcc"
        state["panels"] = [{"id": panel, "name": "Test", "count": 1, "barSlots": [1], "pages": [
            {"id": "p", "name": "Home", "enabled": True, "screen": "welcome", "modules": ["demo-light"]}]}]
        bar = next(item for item in state["modules"] if item["id"] == "demo-light")
        bar["ledColors"] = [{"status": {"source": "ha-entity:sensor.washer|state.sensor.washer", "matches": [
            {"value": "Run", "colorId": "soft-blue", "brightness": 25}, {"value": "Off"}]}}, None]
        snapshot = {"state": await validate_draft(state, []), "validated": True, "syncRevision": "17",
                    "customIcons": [], "configuration": {"dateTime": {}}}
        inventory = {"info": {"firmware": "0.3.396", "connectors": [{"id": 0, "type": 2}, {"id": 1, "type": 1}]},
                     "designToken": "01234567", "previousValues": []}
        result = await compile_saved_design(panel, snapshot, inventory, AsyncMock(return_value={}))
        wire = base64.b64decode(result["wire"], validate=True)
        self.assertIn(bytes([30, 1, 0, 40, 0, 0, 0]), wire)
        self.assertIn(bytes([2, 3]) + b"Run" + bytes([28, 36, 43, 3]) + b"Off" + bytes(3), wire)

    async def test_large_panel_compilation(self):
        """Pass all 64 pages through the native compiler and reject an incompatible panel."""
        web = Path(__file__).parents[1] / "custom_components/buttonplus_studio/www"
        state = json.loads((web / "seed.json").read_text())
        panel = "aabbcc"
        pages = [{"id": f"p{i}", "name": f"P{i}", "enabled": True, "screen": "welcome",
                  "modules": ["demo-light"]} for i in range(1, 65)]
        state["panels"] = [{"id": panel, "name": "Test", "count": 1, "barSlots": [1], "pages": pages}]
        snapshot = {"state": await validate_draft(state, []), "validated": True, "syncRevision": "17",
                    "customIcons": [], "configuration": {"dateTime": {}}}
        inventory = {"info": {"firmware": "0.3.383", "connectors": [{"id": 0, "type": 2}, {"id": 1, "type": 1}]},
                     "designToken": "01234567", "previousValues": []}
        with self.assertRaisesRegex(ValueError, "0[.]3[.]384"):
            await compile_saved_design(panel, snapshot, inventory, AsyncMock(return_value={}))
        inventory["info"]["firmware"] = "0.3.384"
        result = await compile_saved_design(panel, snapshot, inventory, AsyncMock(return_value={}))
        wire = base64.b64decode(result["wire"], validate=True)
        offset, screens = 1, []
        while offset < len(wire):
            kind, page, _, size = struct.unpack_from("<BBBI", wire, offset)
            if kind == 2 and page:
                screens.append(page)
            offset += size + 7
        self.assertEqual(screens, list(range(1, 65)))

    async def test_saved_design_uses_shared_svg_rasterizer_without_browser(self):
        try:
            executable = node_binary()
        except ValueError as error:
            self.skipTest(str(error))
        self.assertTrue(executable.is_file())
        web = Path(__file__).parents[1] / "custom_components/buttonplus_studio/www"
        state = json.loads((web / "seed.json").read_text())
        panel = "aabbcc"
        state["panels"] = [{
            "id": panel, "name": "Test panel", "count": 1, "barSlots": [1],
            "pages": [{"id": "home", "name": "Home", "enabled": True, "screen": "welcome", "modules": ["demo-light"]}],
        }]
        state["screens"][0]["elements"] = [{
            "type": "image", "x": 1, "y": 2, "width": 24, "height": 24,
            "svg": '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
        }]
        state["modules"][0]["actions"][0] = "toggle|ha-entity:light.desk|onoff.light.desk"
        with self.assertRaises(ValueError):
            await validate_draft({**state, "version": 999}, [])
        validated = await validate_draft(state, [])
        snapshot = {"state": validated, "validated": True, "syncRevision": "17",
                    "customIcons": [], "configuration": {"dateTime": {}}}
        inventory = {
            "info": {"firmware": "0.3.235", "connectors": [{"id": 0, "type": 2}, {"id": 1, "type": 1}]},
            "designToken": "01234567", "previousValues": [],
        }

        async def read(method, route, body):
            self.assertEqual(method, "POST")
            self.assertIn(route, ("/ha/media/favorites", "/ha/media/groups"))
            self.assertEqual(body["panelId"], panel)
            if route == "/ha/media/favorites":
                raise ValueError("The media source is unavailable.")
            return {}

        result = await compile_saved_design(panel, snapshot, inventory, read)
        self.assertEqual(result["expectedRevision"], "17")
        self.assertEqual(result["designToken"], "01234567")
        self.assertEqual(result["switches"], [
            {"page": 1, "index": 2, "source": "ha-entity:light.desk|onoff.light.desk"},
        ])
        wire = base64.b64decode(result["wire"], validate=True)
        record_types = []
        offset = 1
        while offset < len(wire):
            kind, _, _, size = struct.unpack_from("<BBBI", wire, offset)
            record_types.append(kind)
            offset += 7 + size
        self.assertEqual(offset, len(wire))
        self.assertIn(4, record_types)

    async def test_saved_waste_template_preserves_large_text_and_palette(self):
        """Pass the persisted waste appearance through the actual controller compiler."""
        try:
            node_binary()
        except ValueError as error:
            self.skipTest(str(error))
        panel = "aabbcc"
        source = "studio-waste-ha:calendar.collections"
        template = {"id": "waste", "name": "Afvalbeheer", "kind": "waste", "device": source,
                    "largeText": True, "appearance": {"backgroundId": "night"}}
        state = {"version": 1, "screens": [], "modules": [], "pageTemplates": [template],
                 "palette": [{"id": "night", "name": "Night", "color": "#104050"}],
                 "panels": [{"id": panel, "name": "Panel", "count": 1, "barSlots": [1],
                             "pages": [{"id": "waste-page", "name": "Afvalbeheer", "enabled": True,
                                        "screen": None, "modules": [], "templateId": template["id"]}]}]}
        validated = await validate_draft(state, [])
        self.assertEqual(validated["pageTemplates"], [template])
        snapshot = {"state": validated, "validated": True, "syncRevision": "17", "customIcons": [],
                    "configuration": {"dateTime": {"langCode": "nl"}}}
        inventory = {"info": {"firmware": "0.3.329", "connectors": [{"id": 0, "type": 2}, {"id": 1, "type": 1}]},
                     "designToken": "01234567"}

        async def read(_method, _route, _body):
            """No media features are connected on the test panel."""
            return {}

        result = await compile_saved_design(panel, snapshot, inventory, read)
        sources = {binding["source"] for binding in result["values"]}
        self.assertIn(f"{source}|waste-label-7", sources)
        self.assertNotIn(f"{source}|waste-label-8", sources)
        self.assertIn(bytes((0x10, 0x40, 0x50)), base64.b64decode(result["wire"], validate=True))

    async def test_shared_design_compiles_and_confirms_through_the_editor_route(self):
        """Check firmware, exact wire bytes and activation of the uploaded revision."""
        fixture_path = Path(__file__).parents[3] / "Docs/examples/studio-verification/placement.json"
        fixture = json.loads(fixture_path.read_text(encoding="utf-8"))
        state = fixture["state"]
        hardware = fixture["hardware"]
        panel = state["panels"][0]["id"]
        with self.assertRaises(ValueError):
            await validate_draft({**state, "version": 999}, [])
        state = await validate_draft(state, [])
        snapshot = {"state": state, "validated": True, "syncRevision": "2",
                    "customIcons": [], "configuration": {"dateTime": {}}}

        async def read(method, route, body):
            """Supply the optional empty source catalogue to the compiler."""
            self.assertEqual(method, "POST")
            self.assertIn(route, ("/ha/media/favorites", "/ha/media/groups"))
            self.assertEqual(body["panelId"], panel)
            return {}

        unsupported = deepcopy(hardware)
        unsupported["info"]["firmware"] = fixture["unsupportedFirmware"]
        with self.assertRaisesRegex(ValueError, re.escape(fixture["requiredFirmware"])):
            await compile_saved_design(panel, snapshot, unsupported, read)

        minimum = deepcopy(hardware)
        minimum["info"]["firmware"] = fixture["requiredFirmware"]
        self.assertTrue((await compile_saved_design(panel, snapshot, minimum, read))["wire"])
        body = await compile_saved_design(panel, snapshot, hardware, read)
        wire = base64.b64decode(body["wire"], validate=True)
        self.assertEqual(hashlib.sha256(wire).hexdigest(), fixture["wireSha256"])
        sent_text = state["screens"][0]["elements"][0]["text"]
        previous_token = hardware["designToken"]

        studio = object.__new__(Studio)
        studio.entry = SimpleNamespace(entry_id="verification-fixture")
        studio.edit = asyncio.Lock()
        studio.compiler_slot = asyncio.Semaphore(1)
        studio.data = {"revision": 2, "state": state, "icons": [], "placements": {},
                       "panels": {panel: {"firmware": hardware["info"]["firmware"]}},
                       "applied": {panel: {"token": previous_token}}}
        studio.placement = Placement(studio)
        studio.hass = SimpleNamespace(async_add_executor_job=asyncio.to_thread)
        studio.firmware = SimpleNamespace(installing=False)
        studio.controller_links = SimpleNamespace(transfer_for_placement=lambda _: {})
        studio.save = AsyncMock()
        studio.queue_values = Mock()
        studio.placement_confirmed = Mock()
        studio.designs = Designs(studio)
        tasks = []

        def spawn(awaitable):
            """Capture the normal placement task to await its observable result."""
            task = asyncio.create_task(awaitable)
            tasks.append(task)
            return task

        studio.spawn = spawn

        @asynccontextmanager
        async def lock(panel_id):
            """Simulate the transport lock for the one registered test panel."""
            self.assertEqual(panel_id, panel)
            yield

        async def upload(panel_id, transferred, remember):
            """Stage a token, report a wrong size, then return the confirmed token."""
            self.assertEqual(panel_id, panel)
            self.assertTrue(transferred.startswith(wire))
            token = "aabbccdd"
            await remember(token)
            self.assertEqual(studio.data["applied"][panel]["token"], previous_token)
            await studio.placement.reconcile_placement(
                panel, bytes.fromhex(token) + struct.pack("<I", len(transferred) - 1),
            )
            self.assertEqual(studio.data["applied"][panel]["token"], previous_token)
            self.assertIsNone(studio.public_panels()[0]["configurationRevision"])
            self.assertEqual(studio.data["placements"][panel]["configurationRevision"], 18)
            later = deepcopy(studio.data["state"])
            later["screens"][0]["elements"][0]["text"] = fixture["laterText"]
            saved = await studio.dispatch("POST", "/studio/state", {"expectedRevision": "2", "state": later})
            self.assertEqual(saved["syncRevision"], "3")
            return token

        studio.transport = SimpleNamespace(
            lock=lock, status=AsyncMock(return_value=bytes.fromhex(previous_token) + struct.pack("<I", 120)),
            archive=AsyncMock(return_value=b"\x01" + struct.pack("<I", 17) + bytes(41)), deploy_locked=upload,
            available=lambda _: True,
        )

        operation = "shared-design"
        request = {**body, "operationId": operation}
        reply = await studio.dispatch("POST", "/studio/deploy/start", request)
        self.assertEqual(reply, {"operationId": operation})
        self.assertIsNone(await tasks[0])
        status = await studio.dispatch("GET", f"/studio/deploy/status/{operation}", {})
        self.assertEqual(status["status"], "succeeded", status)
        self.assertEqual(studio.data["applied"][panel]["state"]["screens"][0]["elements"][0]["text"], sent_text)
        self.assertEqual(status["result"]["state"]["screens"][0]["elements"][0]["text"], fixture["laterText"])
        self.assertTrue(status["result"]["state"]["panels"][0]["dirty"])
        self.assertNotIn(panel, studio.data["placements"])
        studio.placement_confirmed.assert_called_once_with(panel)
        card = studio.designs.read_workspace(panel)["panelStatus"]
        self.assertEqual(card["configurationRevision"], 18)
        self.assertEqual(card["savedRevision"], "3")
        self.assertEqual(card["activeRevision"], "2")
        self.assertTrue(card["needsDeploy"])
        studio.data["panels"][panel]["foreignDesign"] = True
        self.assertIsNone(studio.public_panels()[0]["configurationRevision"])
        studio.data["panels"][panel].pop("foreignDesign")
        self.assertEqual(await studio.dispatch("POST", "/studio/deploy/start", request), reply)
        self.assertEqual(len(tasks), 1)

    async def test_mqtt_image_compilation(self):
        """Keep both display destinations on one MQTT image binding through the HA compiler."""
        from urllib.parse import quote

        topic = dict(broker="home-assistant-mqtt", topic="forecast/today", type="text", format="plain", path="")
        source = "mqtt|" + quote(json.dumps(topic, separators=(",", ":")), safe="")
        image = dict(source=source, button=0, x=0, y=0, width=320, height=240, radius=0,
                     fit="fit", preference="mqtt", pause=False, fallback="hide")
        page = dict(id="day", name="Day", enabled=True, screen=None, modules=[],
                    mediaImages=[image, dict(image, button=1, width=160, height=80)])
        state = dict(version=1, screens=[], modules=[], panels=[dict(id="aabbcc", name="Panel", count=1, pages=[page])])
        snapshot = dict(state=await validate_draft(state, []), validated=True, syncRevision="1",
                        customIcons=[], configuration={"dateTime": {}})
        inventory = {"info": {"firmware": "0.3.355", "connectors": [{"id": 0, "type": 2}, {"id": 1, "type": 1}]},
                     "designToken": "01234567", "previousValues": []}
        result = await compile_saved_design("aabbcc", snapshot, inventory, AsyncMock(return_value={}))
        self.assertEqual(len(result["values"]), 1)
        self.assertEqual(result["values"][0]["source"], source)
        self.assertEqual(result["values"][0]["mediaArt"]["boxes"], [[320, 240, "fit"], [160, 80, "fit"]])

        # The library representation must produce the same two image destinations.
        binding = {key: value for key, value in image.items() if key not in ("button", "width", "height")}
        screen = dict(id="main", name="Main", elements=[dict(binding, type="artwork", width=100, boxHeight=240)])
        layout = dict(type=5, size="auto", objects=[dict(binding, type="artwork", width=160, height=80)])
        module = dict(id="buttons", name="Buttons", actions=["none", "none"], left="", right="",
                      buttonLayouts=[layout, None])
        state.update(screens=[screen], modules=[module])
        page.pop("mediaImages")
        page.update(screen="main", modules=["buttons"])
        snapshot.update(state=await validate_draft(state, []), syncRevision="2")
        library = await compile_saved_design("aabbcc", snapshot, inventory, AsyncMock(return_value={}))
        self.assertEqual(library["values"], result["values"])

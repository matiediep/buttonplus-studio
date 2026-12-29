"""Test camera metadata, current-page selection and bounded JPEG delivery."""
import asyncio
from io import BytesIO
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from PIL import Image
from custom_components.buttonplus_studio import camera_images as camera


class TestCameras(IsolatedAsyncioTestCase):
    """Exercise native camera collection without accessing an actual camera."""

    def setUp(self):
        """One device with a visible and a hidden lens."""
        state = SimpleNamespace(domain="camera", name="Gate", entity_id="camera.gate")
        hidden = SimpleNamespace(domain="camera", name="Hidden", entity_id="camera.hidden")
        states = SimpleNamespace(async_all=lambda domain: [state, hidden], get=lambda entity: state)
        self.hass = SimpleNamespace(states=states, async_add_executor_job=asyncio.to_thread)
        self.devices = SimpleNamespace(hass=self.hass, describe=lambda s: None if s is hidden else
                                       {"id": "ha-device:one", "name": "Gate"})
        self.source = "ha-device:one|camera.camera.gate"
        self.row = {"source": self.source, "mediaArt": {"slot": 1, "preference": "camera"}, "id": 8}
        pages = [{"enabled": True, "id": "a", "screen": "s"}, {"enabled": True, "id": "b"}]
        self.design = {"token": "01020304", "values": [self.row], "state": {
            "panels": [{"id": "p", "pages": pages}],
            "screens": [{"id": "s", "elements": [{"source": self.source}]}]}}
        self.upload = AsyncMock()
        self.studio = SimpleNamespace(hass=self.hass, devices=self.devices,
            automation=SimpleNamespace(pages={"p": (1, 2)}, sleep={"p": (False,)}),
            data={"applied": {"p": self.design}, "placements": {}},
            transport=SimpleNamespace(available=lambda _: True, lock=lambda _: asyncio.Lock(),
                upload_bulk=self.upload, record=lambda _: {"firmware": "0.3.398"}))

    def test_metadata(self):
        """Only available metadata is returned and no URLs are required."""
        self.assertEqual(camera.camera_devices(self.devices)[0]["cameras"],
                         [{"name": "Gate", "source": self.source}])
        self.assertTrue(camera.visible(self.studio, "p", self.design, self.source))
        self.studio.automation.pages["p"] = (2, 2)
        self.assertFalse(camera.visible(self.studio, "p", self.design, self.source))
        self.studio.automation.pages["p"] = (1, 2)
        self.studio.automation.sleep["p"] = (True,)
        self.assertFalse(camera.visible(self.studio, "p", self.design, self.source))

    async def test_native_image(self):
        """Normalize an oversized provider response, deduplicate and reject a foreign binding."""
        data = BytesIO()
        Image.new("RGB", (640, 360), "green").save(data, "PNG")
        image = SimpleNamespace(content=data.getvalue())
        leases = {}
        targets = [("p", self.design, self.row)]
        with patch("homeassistant.components.camera.async_get_image", AsyncMock(return_value=image)) as get:
            await camera.deliver(self.studio, self.source.replace("one", "other"), targets, leases)
            get.assert_not_called()
            for _ in range(2):
                await camera.deliver(self.studio, self.source, targets, leases)
            get.assert_called_with(self.hass, "camera.gate", timeout=4, width=320, height=240)
            self.upload.assert_awaited_once()
            wire = self.upload.await_args.args[2]
            self.assertEqual(wire[12:21], bytes([1, 8, 64, 1, 180, 0, 0, 0, 0]))
            self.assertEqual(wire[21:23], b"\xff\xd8")
            self.assertEqual(len(next(iter(leases.values()))[0]), 32)

    async def test_observer(self):
        """Use the applied index and stop requesting images when the screen goes to sleep."""
        index = SimpleNamespace(cameras=[self.row])
        self.studio.live_values = SimpleNamespace(index=lambda *_: index)

        async def pause(delay):
            """Interrupt the second loop after changing the confirmed sleep state."""
            self.assertEqual(delay, 1.0 if self.studio.automation.sleep["p"][0] else 0.5)
            if self.studio.automation.sleep["p"][0]:
                raise asyncio.CancelledError
            self.studio.automation.sleep["p"] = (True,)

        with (patch.object(camera, "deliver", AsyncMock()) as deliver, patch.object(asyncio, "sleep", pause),
              patch.object(camera, "monotonic", return_value=10.0)):
            with self.assertRaises(asyncio.CancelledError):
                await camera.observe(self.studio)
            self.assertEqual(deliver.await_count, 1)

    async def test_native_compilation(self):
        """Keep a camera destination in the staged native compiler with no editor or player URL."""
        from custom_components.buttonplus_studio.design_compiler import compile_saved_design, validate_draft

        obj = dict(type="artwork", preference="camera", source=self.source, x=0, y=0, width=100,
                   boxHeight=240, fit="fit", fallback="hide", radius=0, pause=False)
        page = dict(id="a", name="Gate", enabled=True, screen="s", modules=[None])
        state = dict(version=1, screens=[dict(id="s", name="Camera", elements=[obj])], modules=[],
                     panels=[dict(id="aabbcc", name="Panel", count=1, pages=[page])])
        snapshot = dict(state=await validate_draft(state, []), validated=True, syncRevision="1",
                        customIcons=[], configuration={"dateTime": {}})
        inventory = {"info": {"firmware": "0.3.398", "connectors": [{"id": 0, "type": 2}, {"id": 1, "type": 1}]},
                     "designToken": "01234567", "previousValues": []}
        result = await compile_saved_design("aabbcc", snapshot, inventory, AsyncMock(return_value={}))
        self.assertEqual(result["values"][0]["source"], self.source)
        self.assertEqual(result["values"][0]["mediaArt"]["preference"], "camera")

    async def test_editor_snapshot(self):
        """A bound camera can preview without uploading or resending unchanged data."""
        from custom_components.buttonplus_studio.media_artwork import preview
        data = BytesIO()
        Image.new("RGB", (32, 24), "green").save(data, "JPEG")
        image = SimpleNamespace(content=data.getvalue())
        body = {"source": self.source, "preference": "camera"}
        with patch("homeassistant.components.camera.async_get_image", AsyncMock(return_value=image)) as get:
            self.assertEqual(await preview(self.studio, dict(body, source="https://invalid")), {})
            get.assert_not_called()
            frame = await preview(self.studio, body)
            self.assertTrue(frame["jpeg"].startswith("/9j/"))
            self.assertEqual(await preview(self.studio, dict(body, key=frame["key"])), {"key": frame["key"]})
            self.upload.assert_not_awaited()

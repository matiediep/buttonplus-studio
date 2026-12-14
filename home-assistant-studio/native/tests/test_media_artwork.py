"""Verify transient scaling, delivery, renewal and stop without storing images."""
import asyncio
from io import BytesIO
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from PIL import Image
from custom_components.buttonplus_studio import media_artwork as art


class TestArt(IsolatedAsyncioTestCase):
    """Cover both screen sizes using the same player."""

    async def test_fit_and_fill(self):
        """Keep the original aspect ratio and use native pixel order."""
        stream = BytesIO()
        Image.new("RGB", (600, 400), "red").save(stream, "PNG")
        w, h, wire = art.raster(stream.getvalue(), [[117, 117, "fit"], [62, 62, "fill"]])
        self.assertEqual((w, h, len(wire), wire[:2]), (117, 78, 18252, b"\xf8\x00"))
        self.assertEqual(art.raster(stream.getvalue(), [[120, 120, "fill"]])[:2], (180, 120))

    async def test_delivery(self):
        """Assert the lease only contains scalar metadata and expired covers are cleared."""
        design = {"token": "01020304"}
        send = AsyncMock()
        studio = SimpleNamespace(hass=None, data={"applied": {"p": design}, "placements": {}},
                                 transport=SimpleNamespace(lock=lambda _: asyncio.Lock(), record=lambda _: {},
                                                           value_batch_locked=send))
        row = {"id": 5, "source": "dev|state.media_player.test",
               "mediaArt": {"slot": 1, "boxes": [], "preference": "auto", "pause": True}}
        with patch.object(art, "current", return_value=("https://example.org/a", False)) as status, \
                patch.object(art, "download", return_value=(80, 80, bytes(12800))) as read:
            lease = await art.update(studio, "p", design, row, None)
            self.assertEqual(send.await_count, 4)
            self.assertEqual(send.await_args.kwargs["route"], "core/media/frame")
            self.assertEqual(len(lease[0]), 32)
            await art.update(studio, "p", design, row, lease)
            read.assert_awaited_once()
            status.return_value = None, False
            await art.update(studio, "p", design, row, lease)
            self.assertEqual(send.await_args.args[2][14:], bytes(7))

    async def test_mqtt_images(self):
        """Decode six payload forms, preserve alpha and retire subscriptions."""
        import base64
        import json
        from urllib.parse import quote
        from unittest.mock import Mock

        boxes = [[160, 80, "fit"]]
        for fmt in ("PNG", "JPEG"):
            stream = BytesIO()
            rgba = Image.new("RGBA", (8, 8), (255, 0, 0, 128))
            (rgba if fmt == "PNG" else rgba.convert("RGB")).save(stream, fmt)
            raw = stream.getvalue()
            encoded = base64.b64encode(raw)
            for data in (raw, encoded, b"data:image/" + fmt.lower().encode() + b";base64," + encoded):
                w, h, wire = art.image_raster(data, boxes)
                self.assertEqual((w, h, wire[:3]), (8, 8, bytes([248, 0, 128 if fmt == "PNG" else 255])))
            with self.assertRaises(ValueError):
                art.image_raster(raw[:-4], boxes)
        source = "mqtt|" + quote(json.dumps(dict(broker="home-assistant-mqtt", topic="demo/image",
                                                  type="text", path="", format="plain")))
        row = dict(id=1, source=source, mediaArt=dict(slot=1, boxes=boxes, preference="mqtt"))
        design = {"token": "01020304"}
        send = AsyncMock()
        studio = SimpleNamespace(hass=SimpleNamespace(async_add_executor_job=asyncio.to_thread),
                                 spawn_background=asyncio.create_task,
                                 data={"applied": {"p": design}, "placements": {}},
                                 transport=SimpleNamespace(lock=lambda _: asyncio.Lock(), record=lambda _: {},
                                                           value_batch_locked=send))
        images = art.ImageSubscriptions(studio)
        stop = Mock()
        with patch("homeassistant.components.mqtt.async_subscribe", new=AsyncMock(return_value=stop)) as subscribe:
            await images.sync({1: ("p", design, row)})
            self.assertIsNone(subscribe.await_args.kwargs["encoding"])
            receive = subscribe.await_args.args[2]
            receive(SimpleNamespace(payload=raw))
            await images.worker
            send.assert_awaited_once()
            self.assertEqual(len(send.await_args.args[2]), 21 + 8 * 8 * 3)
            receive(SimpleNamespace(payload=b"bad"))
            await images.worker
            send.assert_awaited_once()
            await images.sync({})
            stop.assert_called_once()
            images.close()

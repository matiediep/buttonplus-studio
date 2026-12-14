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

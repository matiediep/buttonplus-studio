"""Verify the native icon routes and their shared library writes."""
import asyncio
import hashlib
import struct
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock

from custom_components.buttonplus_studio.studio import Studio

SVG = '<svg viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg>'
ICON_ID = "custom-" + hashlib.sha256(SVG.encode()).hexdigest()


class TestCustomIcons(IsolatedAsyncioTestCase):
    """Test local and Homey icon requests through the Studio dispatcher."""

    def setUp(self):
        """Create a Studio with separate panel transport and Homey peers."""
        studio = Studio.__new__(Studio)
        studio.data = {"icons": [], "panels": {"abcdef": {"firmware": "0.3.223"}}}
        studio.edit = asyncio.Lock()
        studio.save = AsyncMock()
        studio.transport = SimpleNamespace(available=lambda _: True, lock=lambda _: asyncio.Lock(), archive=AsyncMock())
        studio.peers = SimpleNamespace(read_homey_icons=AsyncMock())
        self.studio = studio

    async def test_local_archive_and_homey_restore_share_validation_and_deduplication(self):
        """An archive and a Homey result for the same SVG introduce one icon."""
        record = bytes.fromhex(ICON_ID.removeprefix("custom-")) + b"\x04Test" + SVG.encode() + b"\0"
        self.studio.transport.archive.return_value = struct.pack("<I", len(record)) + record
        icon = {"id": ICON_ID, "name": "Test", "svg": SVG}
        self.studio.peers.read_homey_icons.return_value = {"icons": [icon]}
        local = await self.studio.dispatch("POST", "/studio/icons/sync", {"panelId": "abcdef"})
        homey = await self.studio.dispatch("POST", "/studio/icons/sync", {"panelId": "btn_abcdef", "peerId": "homey"})
        self.assertEqual(local, {"icons": [icon], "added": 1, "read": 1})
        self.assertEqual(homey, {"icons": [icon], "added": 0, "read": 1})
        self.studio.peers.read_homey_icons.assert_awaited_once_with("homey", "btn_abcdef")
        self.studio.transport.archive.assert_awaited_once()
        self.studio.save.assert_awaited_once()

    async def test_bad_archive_and_homey_id_do_not_write_icons(self):
        """Reject truncated local records and a remote icon with a mismatched ID."""
        self.studio.transport.archive.return_value = b"\x01"
        with self.assertRaisesRegex(ValueError, "ongeldige iconen"):
            await self.studio.dispatch("POST", "/studio/icons/sync", {"panelId": "abcdef"})
        self.studio.peers.read_homey_icons.return_value = {"icons": [{"id": "wrong", "name": "Test", "svg": SVG}]}
        with self.assertRaisesRegex(ValueError, "komt niet overeen"):
            await self.studio.dispatch("POST", "/studio/icons/sync", {"panelId": "abcdef", "peerId": "homey"})
        self.assertEqual(self.studio.data["icons"], [])
        self.studio.save.assert_not_awaited()

    async def test_failed_upload_and_removal_leave_the_last_saved_library(self):
        """A storage failure restores the previous library for both mutations."""
        studio = self.studio
        studio.save.side_effect = OSError("Storage unavailable")
        with self.assertRaises(OSError):
            await studio.dispatch("POST", "/studio/icons/upload", {"name": "Test", "svg": SVG})
        self.assertEqual(studio.data["icons"], [])
        studio.save.side_effect = None
        uploaded = await studio.dispatch("POST", "/studio/icons/upload", {"name": "Test", "svg": SVG})
        self.assertEqual(uploaded["id"], ICON_ID)
        studio.save.side_effect = OSError("Storage unavailable")
        with self.assertRaises(OSError):
            await studio.dispatch("POST", "/studio/icons/remove", {"id": ICON_ID})
        self.assertEqual(studio.data["icons"], uploaded["icons"])

"""Authenticated panel emoji requests in the native integration."""
import asyncio
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock

from custom_components.buttonplus_studio.emoji_tile import emoji_reply
from custom_components.buttonplus_studio.transport import PanelTransport, encode_command


class EmojiTest(IsolatedAsyncioTestCase):
    """Check bounds, event authentication and response correlation."""

    async def test_event(self):
        """Duplicate requests share one disk read and one command."""
        tasks = []
        hass = SimpleNamespace(async_add_executor_job=asyncio.to_thread,
                               async_create_task=lambda job: tasks.append(asyncio.create_task(job)))
        panel = "abcdef"
        record = {"transport": "http", "key": "12"*32}
        link = PanelTransport(hass, {"panels": {panel: record}}, lambda *_: None)
        link._post_command = AsyncMock()
        header = bytes([99]) + bytes(11) + bytes([1, 123, 15])
        for _ in range(2):
            message = encode_command(bytes.fromhex(record["key"]), panel, link.challenge_for(panel),
                                     "core/emoji/get", header, "event")
            request = SimpleNamespace(match_info={"panel": panel}, json=AsyncMock(return_value={"message": message}))
            await link.event(request)
        await asyncio.gather(*tasks)
        self.assertEqual(len(tasks), 1)
        reply = emoji_reply(header)
        self.assertEqual(len(reply), 575)
        self.assertEqual(reply[:15], header)
        link._post_command.assert_awaited_once_with(panel, record, "core/emoji/set", reply)
        for invalid in [header[:-1], header[:12]+bytes([2, 1, 0]), header[:13]+bytes(2),
                        header[:13]+bytes([124, 15]), bytes(12)+header[12:]]:
            self.assertIsNone(emoji_reply(invalid))

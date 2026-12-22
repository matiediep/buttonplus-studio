"""Verify opt-in host changes, deferred verification and quiet steady state."""
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock

from custom_components.buttonplus_studio.studio_peers import StudioPeers


class TestHostAddress(unittest.IsolatedAsyncioTestCase):
    async def test_host_move(self):
        """Keep valid entry fields and retry only unconfirmed peers."""
        entry = SimpleNamespace(data={"address": "192.168.1.12", "other": 1})
        registry = Mock()
        registry.async_update_entry.side_effect = lambda entry, data: setattr(entry, "data", data)
        studio = SimpleNamespace(entry=entry, hass=SimpleNamespace(config_entries=registry),
                                 data={"studioPeers": {"homey": {"inboundGrant": "g", "address": "192.168.1.20"}}})
        peers = StudioPeers(studio)
        peers.request_homey = AsyncMock(side_effect=[TimeoutError(), {"verified": True}, {"verified": True}])
        confirmed = {}
        for address in ("127.0.0.1", "8.8.8.8", "invalid"):
            with self.assertRaises(ValueError):
                await peers.refresh_address(address, confirmed)
        for _ in range(3):
            await peers.refresh_address("192.168.1.23", confirmed)
        self.assertEqual(entry.data, {"address": "192.168.1.23", "other": 1})
        registry.async_update_entry.assert_called_once()
        self.assertEqual(peers.request_homey.await_count, 2)
        await peers.refresh_address("192.168.1.24", confirmed)
        self.assertEqual(peers.request_homey.await_count, 3)
        studio.data["studioPeers"].clear()
        await peers.refresh_address("192.168.1.24", confirmed)
        self.assertFalse(confirmed)

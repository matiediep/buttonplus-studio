"""Check fresh authenticated callbacks, diagnostics and the lifetime of a pairing."""
import asyncio
import time
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, MagicMock, patch

from custom_components.buttonplus_studio.transport import PanelTransport, encode_command, http_mac


class PairRecovery(IsolatedAsyncioTestCase):
    """Use disposable controller state without touching a registered device."""

    async def test_recover_after_missing_callbacks(self):
        """One confirmed offer survives a timeout and a lost boot announcement."""
        ip, host, panel = "192.168.1.69", "192.168.1.68", "abc123"
        hass = SimpleNamespace(async_add_executor_job=AsyncMock(return_value=(b"offer", "ok")),
                               http=SimpleNamespace(server_port=9443))
        tr = PanelTransport(hass, {"panels": {}}, MagicMock())
        tr.session = MagicMock()
        response = tr.session.post.return_value.__aenter__.return_value
        response.status = 202
        tr.pairing_identity = AsyncMock(return_value={"id": panel, "mac": "test", "firmware": "0.3.390"})
        tr.inventory_locked = AsyncMock(return_value={})
        register = AsyncMock()
        timeout = asyncio.timeout
        with patch("asyncio.timeout", lambda _: timeout(0)), patch.object(tr, "_link_report", return_value="123"), \
                patch("custom_components.buttonplus_studio.transport.read_limited", return_value=b'{"confirmation":"ok"}'):
            with self.assertRaisesRegex(ValueError, "BP-LINK 192.168.1.68 9443 49880 49881 123 00"):
                await tr.pair(ip, host, "ABCDE", "", register)
        self.assertEqual(hass.async_add_executor_job.await_args.args[-1]["webPort"], 9443)
        register.assert_not_awaited()
        self.assertFalse(tr.pending)
        with self.assertRaises(ValueError):
            await tr.pair(ip, host, "@retry", "", register, expected_id="other")
        job = asyncio.create_task(tr.pair(ip, host, "@retry", "", register))
        await asyncio.sleep(0)
        record = tr.pending[panel]
        nonce = tr.challenge_for(panel)
        key = bytes.fromhex(record["key"])
        message = encode_command(key, panel, nonce, "core/page/state", bytes([1, 1]), "event")
        request = SimpleNamespace(match_info={"panel": panel}, json=AsyncMock(return_value={"message": message}))
        await tr.event(request)
        self.assertTrue(tr.pair_events[panel][0].is_set())
        self.assertFalse(job.done())
        tr.peers[panel] = AsyncMock()
        tr.pair_events[panel][1].set()
        await asyncio.wait_for(job, 1)
        register.assert_awaited_once_with(record, {})
        tr.pairing_identity.assert_awaited_once()
        tr.session.post.assert_called_once()
        self.assertFalse(tr.retries)
        with self.assertRaisesRegex(ValueError, "CONFIG"):
            await tr.pair(ip, host, "@retry", "", register)

    async def test_container_restart(self):
        """Keep the original expiry across Docker restarts and drop it on removal."""
        ip, host = "192.168.1.69", "192.168.1.68"
        store = AsyncMock()
        store.async_load.return_value = None
        tr = PanelTransport(None, {"panels": {}}, None)
        await tr.restore_retries(store, host)
        record = dict(id="abc123", key="ab"*32, address=ip, firmware="0.3.390",
                      mac="12:34:56:ab:c1:23", name="Panel", transport="http")
        tr._remember_retry(record, host, 9443)
        tr.retry_saved.add(ip)
        await tr._sync_retries()
        items = store.async_save.await_args.args[0]
        self.assertNotIn("code", items[0]["record"])
        await tr.close()
        store.async_load.return_value = items
        fresh = PanelTransport(None, {"panels": {}}, None)
        await fresh.restore_retries(store, host)
        self.assertEqual(fresh.retries[ip][4], items[0]["expires"])
        self.assertEqual(set(fresh.resumable_panels(host)[0]), {"id", "mac", "address", "firmware", "resume"})
        await fresh.forget(record["id"])
        store.async_remove.assert_awaited_once()
        items[0]["expires"] = time.time() - 1
        await fresh.restore_retries(store, host)
        self.assertFalse(fresh.retries)

    async def test_report_and_expiry(self):
        """A forged or stale report cannot be displayed as a measured result."""
        tr = PanelTransport(None, {"panels": {}}, None)
        tr.session = MagicMock()
        tr.session.post.return_value.__aenter__.return_value.status = 200
        nonce = "ab" * 16
        tr.request_challenge = AsyncMock(return_value=nonce)
        record = dict(id="abc123", key="ab"*32, address="192.168.1.69", firmware="0.3.390")
        payload = nonce + ".123"
        reply = payload + "." + http_mac(bytes.fromhex(record["key"]), "link", record["id"], payload).hex()
        with patch("custom_components.buttonplus_studio.transport.read_limited",
                   side_effect=[reply.encode(), reply.replace(".123", ".111").encode()]):
            self.assertEqual(await tr._link_report(record), "123")
            self.assertEqual(await tr._link_report(record), "invalid")
        tr._remember_retry(record, "192.168.1.68", 8123)
        tr._discard_retry(record["address"])
        self.assertFalse(tr.retries)

"""Regression tests for the shared native Studio management workflows."""

import asyncio
import base64
import hashlib
import json
import struct
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock, call, patch
from urllib.parse import quote

from custom_components.buttonplus_studio.diagnostics import StudioDiagnostics
from custom_components.buttonplus_studio.firmware import FirmwareReleases
from custom_components.buttonplus_studio.mqtt_sources import BROKER, MqttSources
from custom_components.buttonplus_studio.placement import Placement
from custom_components.buttonplus_studio.studio import Studio


class SharedManagementTest(IsolatedAsyncioTestCase):
    async def test_restore_normal_settings_and_keep_later_panels_and_legacy_backups(self):
        studio = Studio.__new__(Studio)
        studio.edit = asyncio.Lock()
        studio.placement = Placement(studio)
        studio.firmware = SimpleNamespace(last=None)
        studio.save = AsyncMock()
        studio.queue_values = Mock()
        studio.bootstrap = lambda: {"state": studio.data["state"]}
        studio.transport = SimpleNamespace(firmware_version=AsyncMock(return_value="0.3.241"))
        original = {"id": "aabbcc", "name": "Woonkamer", "pages": []}
        studio.data = {
            "revision": 1, "state": {"version": 1, "panels": [original], "palette": [],
                                      "screens": [], "modules": []},
            "icons": [], "panels": {"aabbcc": {"firmware": "0.3.241", "temperatureOffset": 1.5}},
            "settings": {"timeZone": "Europe/Amsterdam"}, "logEnabled": True,
        }
        backup = await studio.dispatch("POST", "/studio/backup/export", {})
        studio.data["settings"] = {"timeZone": "UTC"}
        studio.data["panels"]["aabbcc"]["temperatureOffset"] = -2
        studio.data["logEnabled"] = False
        studio.data["state"]["panels"].append({
            "id": "ddeeff", "name": "Keuken", "pages": [{"screen": "keuken", "modules": []}],
        })
        studio.data["state"]["screens"].append({"id": "keuken"})
        studio.data["panels"]["ddeeff"] = {"temperatureOffset": 3}
        body = {"backup": backup, "expectedRevision": "1"}
        preview = await studio.dispatch("POST", "/studio/backup/preview", body)
        self.assertTrue(preview["includesAppSettings"])
        self.assertEqual(preview["preservedPanels"], ["Keuken"])
        studio.save.side_effect = OSError("write failed")
        with self.assertRaisesRegex(OSError, "write failed"):
            await studio.dispatch("POST", "/studio/backup/import", body)
        self.assertEqual(studio.data["settings"], {"timeZone": "UTC"})
        self.assertEqual(studio.data["panels"]["aabbcc"]["temperatureOffset"], -2)
        self.assertEqual(studio.data["revision"], 1)
        self.assertNotIn("beforeConfigurationImport", studio.data)
        studio.queue_values.assert_not_called()

        studio.save.side_effect = None
        await studio.dispatch("POST", "/studio/backup/import", body)
        self.assertEqual(studio.queue_values.call_args_list, [call("aabbcc"), call("ddeeff")])
        self.assertEqual(studio.data["settings"], {"timeZone": "Europe/Amsterdam"})
        self.assertEqual(studio.data["panels"]["aabbcc"]["temperatureOffset"], 1.5)
        self.assertEqual(studio.data["panels"]["ddeeff"]["temperatureOffset"], 3)
        self.assertEqual(studio.data["state"]["screens"], [{"id": "keuken"}])
        self.assertTrue(studio.data["logEnabled"])
        self.assertFalse((await studio.dispatch("POST", "/studio/backup/preview",
                         {"backup": {k: v for k, v in backup.items() if k != "settings"}}))["includesAppSettings"])
        previous = await studio.dispatch("POST", "/studio/backup/export", {"previous": True})
        self.assertEqual(previous["settings"]["dateTime"], {"timeZone": "UTC"})

    async def test_diagnostics_opt_in_bounded_export_and_clear(self):
        storage = SimpleNamespace(async_load=AsyncMock(return_value=[]), async_save=AsyncMock(),
                                  async_delay_save=Mock())
        enabled = False
        with patch("custom_components.buttonplus_studio.diagnostics.Store", return_value=storage):
            diagnostics = StudioDiagnostics(None, lambda: enabled, "0.1.1")
        await diagnostics.start()
        self.assertEqual((await diagnostics.request({"action": "summary"}))["count"], 0)
        enabled = True
        for index in range(205):
            diagnostics.record("placement-completed", durationMs=index)
        await diagnostics.request({"action": "menu", "group": "action", "choice": "untrusted"})
        report = await diagnostics.request({"action": "download"})
        self.assertEqual(report["count"], 200)
        self.assertEqual(report["latest"][0]["durationMs"], 204)
        await diagnostics.close()
        storage.async_load.return_value = storage.async_save.await_args.args[0]
        with patch("custom_components.buttonplus_studio.diagnostics.Store", return_value=storage):
            restarted = StudioDiagnostics(None, lambda: enabled, "0.1.1")
        await restarted.start()
        self.assertEqual((await restarted.request({"action": "summary"}))["latest"][1]["durationMs"], 204)
        await restarted.request({"action": "reset"})
        storage.async_save.assert_awaited_with([])

    async def test_mqtt_value_and_action_use_home_assistant_broker(self):
        studio = Studio.__new__(Studio)
        changed = Mock()
        studio.mqtt = MqttSources(object(), changed)
        source = "mqtt|" + quote(json.dumps({
            "broker": BROKER, "topic": "studio/weather", "path": "room.temperature", "format": "json", "type": "number",
        }))
        action = "mqtt|" + quote(json.dumps({
            "broker": BROKER, "topic": "studio/light", "payload": "ON", "event": "click",
        }))
        studio.data = {"applied": {"aabbcc": {"values": [{"source": source}]}}, "placements": {}}
        unsubscribe = Mock()
        with patch("custom_components.buttonplus_studio.mqtt_sources.mqtt.is_connected", return_value=True), \
             patch("custom_components.buttonplus_studio.mqtt_sources.mqtt.async_subscribe",
                   AsyncMock(return_value=unsubscribe)) as subscribe, \
             patch("custom_components.buttonplus_studio.mqtt_sources.mqtt.async_publish", AsyncMock()) as publish:
            await studio.sync_mqtt_sources()
            topic, receive = subscribe.await_args.args[1:]
            self.assertEqual(topic, "studio/weather")
            receive(SimpleNamespace(topic=topic, payload='{"room":{"temperature":21.5}}'))
            changed.assert_called_once_with("aabbcc")
            self.assertEqual(studio.reading(source, "aabbcc")["value"], 21.5)
            preview = await studio.dispatch("POST", "/studio/mqtt/preview", {"source": source})
            self.assertEqual(preview["value"], 21.5)
            await studio.dispatch("POST", "/studio/preview/action", {"action": action})
            publish.assert_awaited_once_with(studio.mqtt.hass, "studio/light", "ON")
            studio.data["applied"].clear()
            await studio.sync_mqtt_sources()
            unsubscribe.assert_called_once()

    async def test_manual_firmware_upload_retries_and_uses_existing_install_job(self):
        async def executor(function, *args):
            return function(*args)

        transport = SimpleNamespace(record=Mock(return_value={ "id": "aabbcc" }),
                                    firmware_version=AsyncMock(return_value="0.3.230"),
                                    available=Mock(return_value=True), lock=Mock(return_value=asyncio.Lock()))
        tasks = []
        studio = SimpleNamespace(hass=SimpleNamespace(async_add_executor_job=executor), transport=transport,
                                 spawn=lambda coroutine: tasks.append(asyncio.create_task(coroutine)))
        studio.placement = Placement(studio)
        firmware = FirmwareReleases(studio, "0.1.1")
        firmware.updates.run = AsyncMock()
        image = bytes(288)
        package = b"BPF1" + struct.pack("<II", len(image), 239) + hashlib.sha256(image).digest() + b"\x01s" + image

        def chunk(offset, data):
            return {"operationId": "upload-123", "panelId": "aabbcc", "size": len(package),
                    "offset": offset, "chunk": base64.b64encode(data).decode()}

        first = chunk(0, package[:100])
        self.assertEqual(firmware.receive_upload(first)["offset"], 100)
        self.assertEqual(firmware.receive_upload(first)["offset"], 100)
        with self.assertRaisesRegex(ValueError, "volledig"):
            await firmware.start_upload("upload-123")
        with self.assertRaisesRegex(ValueError, "positie"):
            firmware.receive_upload(chunk(103, package[103:]))
        firmware.receive_upload(chunk(100, package[100:]))
        started = await firmware.start_upload("upload-123")
        self.assertEqual(started["version"], "0.3.239")
        self.assertEqual((await firmware.start_upload("upload-123"))["operationId"], "upload-123")
        await asyncio.gather(*tasks)
        self.assertEqual(firmware.updates.run.await_args.args[1][2], image)
        self.assertEqual(firmware.updates.run.await_count, 1)

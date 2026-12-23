"""Exercise release selection and the encrypted firmware protocol without a physical panel."""

import asyncio
import hashlib
import struct
from pathlib import Path
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock, patch

from custom_components.buttonplus_studio.firmware import FirmwareReleases
from custom_components.buttonplus_studio.firmware_packages import BUNDLED_BUILD, read_package, upgrade_plan
from custom_components.buttonplus_studio.firmware_update import run_firmware_upgrade, send_firmware
from custom_components.buttonplus_studio.transport import PanelTransport, ReplyTimeout
from custom_components.buttonplus_studio.placement import Placement
from custom_components.buttonplus_studio.studio import Studio


class Panel:
    def __init__(self, rollback=False, late_commit=False):
        self._lock = asyncio.Lock()
        self.state = (1, 1, 152)
        self.commands = []
        self.rollback = rollback
        self.late_commit = late_commit

    def lock(self, _):
        return self._lock

    async def command(self, panel, route, payload, reply, predicate, timeout):
        assert self._lock.locked()
        assert (panel, route, reply) == ("aabbcc", "firmware/request", "firmware/reply")
        self.commands.append(payload)
        status = 0
        if payload[0] == 3:
            if not self.rollback:
                self.state = (3, 2, 155)
            if not self.late_commit:
                raise ReplyTimeout()
            status = 2
        if payload[0] == 4:
            assert payload[5:] == b"test"
            self.state = (1, 2, 155)
        state, slot, version = self.state
        result = payload[:5] + bytes([status, state, slot]) + struct.pack("<I", version) + b"test" + b"\0" * 8
        assert predicate(result)
        return result

    async def upload_bulk(self, panel, kind, wire):
        assert self._lock.locked()
        assert (panel, kind) == ("aabbcc", "firmware")
        self.wire = wire


class ProtocolTest(IsolatedAsyncioTestCase):
    async def test_package_and_matching_trial_confirmation(self):
        image = b"x" * 288
        manifest = b"BPF1" + struct.pack("<II", len(image), 155) + hashlib.sha256(image).digest()
        firmware = read_package(manifest + b"\x01s" + image)
        self.assertEqual(firmware, (155, manifest + b"s", image))
        panel = Panel()
        result = await send_firmware(panel, "aabbcc", firmware, lambda *_: None, interval=0)
        self.assertEqual(result, {"firmware":"0.3.155", "slot":"app2"})
        self.assertEqual([command[0] for command in panel.commands], [0, 3, 0, 4, 0])
        self.assertEqual(panel.wire, panel.commands[0][1:5] + bytes([len(firmware[1])]) + firmware[1] + image)

    async def test_rollback_is_never_confirmed(self):
        panel = Panel(rollback=True)
        with self.assertRaisesRegex(ValueError, "0.3.152 is actief"):
            await send_firmware(panel, "aabbcc", (155, b"manifest", b"image"), lambda *_: None, interval=0, grace=0)
        self.assertEqual([command[0] for command in panel.commands], [0, 3, 0])

    async def test_late_commit_with_matching_trial(self):
        panel = Panel(late_commit=True)
        firmware = (155, b"manifest", b"image")
        result = await send_firmware(panel, "aabbcc", firmware, lambda *_: None, interval=0)
        self.assertEqual(result, {"firmware":"0.3.155", "slot":"app2"})
        self.assertEqual([command[0] for command in panel.commands], [0, 3, 0, 4, 0])

    async def test_late_commit_with_old_slot_stays_an_error(self):
        panel = Panel(rollback=True, late_commit=True)
        with self.assertRaisesRegex(ValueError, "paneel is niet klaar"):
            await send_firmware(panel, "aabbcc", (155, b"manifest", b"image"), lambda *_: None, interval=0)
        self.assertEqual([command[0] for command in panel.commands], [0, 3])


class FlashUpgradeTest(IsolatedAsyncioTestCase):
    mac = "01:02:03:ab:cd:ef"

    def diagnostics(self, firmware, app_bytes):
        return {"mac": self.mac, "firmware": firmware, "appBytes": app_bytes}

    async def test_old_layout_updates_both_slots_without_a_vendor_backup(self):
        for installed, transition, target in ((236, 240, 241), (253, 280, 281), (280, 280, 281)):
            with self.subTest(installed=installed):
                old = self.diagnostics(f"0.3.{installed}", 0x200000)
                new = self.diagnostics(f"0.3.{transition}", 0x300000)
                plan = upgrade_plan(old)
                self.assertFalse(plan["requiresBackup"])
                lock = asyncio.Lock()
                active_design = b"12345678"
                reads = [active_design] * (4 if installed != transition else 3)
                if installed == 253:
                    reads[0] = bytes(8)
                transport = SimpleNamespace(lock=lambda _: lock, status=AsyncMock(side_effect=reads),
                                            hardware_report=AsyncMock(side_effect=[
                                                {"diagnostics":old}, {"diagnostics":new},
                                            ]))
                events = []
                async def send(_, panel, firmware, report):
                    events.append(firmware[0])
                    return {"firmware": f"0.3.{firmware[0]}"}
                async def migrate(_, panel):
                    events.append("migrate")
                module = "custom_components.buttonplus_studio.firmware_update"
                with (patch(module + ".send_firmware", side_effect=send),
                      patch(module + ".migrate_firmware_layout", side_effect=migrate),
                      patch(module + ".asyncio.sleep", new_callable=AsyncMock)):
                    result = await run_firmware_upgrade(transport, "aabbcc", (target, b"", b""),
                                                       lambda *_: None, plan, (transition, b"", b"") if installed != transition else None)
                expected = [transition] if installed != transition else []
                self.assertEqual(events, [*expected, "migrate", target])
                self.assertEqual(result["firmware"], f"0.3.{target}")
                self.assertEqual(transport.status.await_count, len(reads))


    async def test_selected_package_prepares_migration_without_a_vendor_backup(self):
        old = self.diagnostics("0.3.239", 0x200000)
        addon = Path(__file__).resolve().parents[1] / "custom_components" / "buttonplus_studio"
        firmware = read_package((addon / "upgrade-firmware" / "Studio-0.3.244.bpf").read_bytes())
        transport = SimpleNamespace(
            hardware_report=AsyncMock(return_value={"diagnostics":old}),
            record=lambda _: {"mac": self.mac},
        )

        async def executor(call, *args):
            return call(*args)

        controller = SimpleNamespace(transport=transport, data={}, hass=SimpleNamespace(async_add_executor_job=executor))
        releases = FirmwareReleases(controller, "0.1.1")
        plan, transition = await releases.packages.selected_upgrade("aabbcc", firmware)
        self.assertFalse(plan["requiresBackup"])
        self.assertEqual(transition[0], 240)
        version, manifest, image = firmware
        with self.assertRaisesRegex(ValueError, "handtekening"):
            await releases.packages.selected_upgrade("aabbcc", (version, manifest[:44] + bytes(len(manifest) - 44), image))

    async def test_newer_old_layout_requires_bridge_below_selected_package(self):
        old = self.diagnostics("0.3.253", 0x200000)
        addon = Path(__file__).resolve().parents[1] / "custom_components" / "buttonplus_studio"
        transport = SimpleNamespace(
            hardware_report=AsyncMock(return_value={"diagnostics":old}),
            record=lambda _: {"mac": self.mac},
        )

        async def executor(call, *args):
            return call(*args)

        controller = SimpleNamespace(transport=transport, data={},
                                     hass=SimpleNamespace(async_add_executor_job=executor))
        packages = FirmwareReleases(controller, "0.1.1").packages
        firmware = read_package((addon / "upgrade-firmware" / "Studio-0.3.279.bpf").read_bytes())
        with self.assertRaisesRegex(ValueError, r"0\.3\.281"):
            await packages.selected_upgrade("aabbcc", firmware)
        firmware = read_package((addon / "upgrade-firmware" / "Studio-0.3.306.bpf").read_bytes())
        plan, transition = await packages.selected_upgrade("aabbcc", firmware)
        self.assertFalse(plan["requiresBackup"])
        self.assertEqual(transition[0], 280)

    async def test_bundled_update_selects_signed_network_firmware(self):
        """Use the installed integration's firmware without asking for a file."""
        diagnostics = self.diagnostics("0.3.330", 0x300000)
        transport = SimpleNamespace(
            hardware_report=AsyncMock(return_value={"diagnostics": diagnostics}),
            record=lambda _: {"mac": self.mac},
            lock=lambda _: asyncio.Lock(),
        )

        async def executor(call, *args):
            return call(*args)

        controller = SimpleNamespace(
            transport=transport, data={}, hass=SimpleNamespace(async_add_executor_job=executor),
            spawn=asyncio.create_task,
        )
        releases = FirmwareReleases(controller, "0.1.1")
        with patch.object(releases.updates, "run", new_callable=AsyncMock) as run:
            job = await releases.upgrade_request({"action": "upgrade-start", "panelId": "aabbcc"})
            await asyncio.sleep(0)
        self.assertEqual(job["version"], "0.3.383")
        run.assert_awaited_once()
        _job, firmware = run.await_args.args
        self.assertEqual(firmware[0], 383)
        plan, transition = run.await_args.kwargs["upgrade"]
        self.assertFalse(plan["migration"])
        self.assertIsNone(transition)

    async def test_expanded_layout_only_installs_the_final_firmware(self):
        expanded = self.diagnostics("0.3.253", 0x300000)
        plan = upgrade_plan(expanded)
        self.assertFalse(plan["requiresBackup"])
        transport = SimpleNamespace(hardware_report=AsyncMock(return_value={"diagnostics":expanded}))
        module = "custom_components.buttonplus_studio.firmware_update"
        with (patch(module + ".send_firmware", new_callable=AsyncMock) as send,
              patch(module + ".migrate_firmware_layout", new_callable=AsyncMock) as migrate):
            await run_firmware_upgrade(transport, "aabbcc", (306, b"", b""), lambda *_: None, plan, None)
        send.assert_awaited_once()
        migrate.assert_not_awaited()


class ReleaseTest(IsolatedAsyncioTestCase):
    async def test_app_upgrade_queues_only_opted_in_panel_and_survives_offline(self):
        panels = {"aabbcc":{"firmware":"0.3.152"}, "ddeeaa":{"firmware":"0.3.153"}}
        online = {"aabbcc":False, "ddeeaa":True}
        token = "github_pat_example_123456789"
        data = {"panels":panels, "firmwareReleases":{"repository":"matiediep/buttonplus-firmware-test", "token":token,
                                                    "automatic":["aabbcc"], "appVersion":"0.1.6"}}
        lock = asyncio.Lock()
        transport = SimpleNamespace(available=lambda panel:online.get(panel), record=panels.get, lock=lambda _:lock)
        async def save():
            pass
        def create_task(work, _):
            work.close()
            return asyncio.create_task(asyncio.sleep(0))
        studio = SimpleNamespace(transport=transport, data=data, save=save, tasks=set(),
                                 hass=SimpleNamespace(async_create_background_task=create_task))
        releases = FirmwareReleases(studio, "0.1.7")
        asset = {"id":7, "version":"0.3.155", "size":334, "digest":"sha256:" + "0" * 64}

        async def check(*_, **__):
            return asset
        async def install(panel, _, target, automatic=False):
            installed.append((panel, target["id"], automatic))
            await releases.remove_pending(panel)
        installed = []
        releases.packages.check, releases.install = check, install
        async def bundled():
            pass
        releases.tick_bundled = bundled
        await releases.start()
        await releases.tick()
        self.assertEqual(releases.config()["pending"], ["aabbcc"])
        self.assertEqual(installed, [])
        online["aabbcc"] = True
        await releases.tick()
        self.assertEqual(installed, [("aabbcc",7,True)])
        self.assertEqual(releases.config()["pending"], [])

        result = await releases.request({"action":"state", "panelId":"aabbcc"})
        self.assertEqual(result["latest"], "0.3.155")
        self.assertNotIn("token", result)


    async def test_bundled_update_for_an_owned_panel_below_194(self):
        panel = "aabbcc"
        record = {"firmware": "0.3.158"}
        token = "aabbccdd"
        lock = asyncio.Lock()
        calls = []

        async def status(identifier):
            self.assertEqual(identifier, panel)
            self.assertTrue(lock.locked())
            return bytes.fromhex(token) + struct.pack("<I", 450)

        async def execute(work):
            return work()

        async def save():
            calls.append("saved migration")

        studio = SimpleNamespace(data={"panels": {panel: record}}, save=save,
                                 transport=SimpleNamespace(lock=lambda _: lock, available=lambda _: True, status=status),
                                 hass=SimpleNamespace(async_add_executor_job=execute),
                                 can_deploy=lambda ident, active, size: (ident, active, size) == (panel, token, 450))
        releases = FirmwareReleases(studio, "0.1.129")

        async def run(job, firmware):
            self.assertEqual(job["panelId"], panel)
            self.assertTrue(job["automatic"])
            self.assertEqual(firmware[0], BUNDLED_BUILD)
            self.assertEqual(record["starterMigration195"], {"token": token, "from": "0.3.158"})
            calls.append("started bundled update")

        releases.updates.run = run
        await releases.tick_bundled()
        self.assertEqual(calls, ["saved migration", "started bundled update"])

    async def test_automatic_check_skips_packages_and_locks_for_current_panels(self):
        """Keep idle checks off the transfer path for already current firmware."""
        panel = "aabbcc"
        studio = SimpleNamespace(
            data={"panels": {panel: {"firmware": f"0.3.{BUNDLED_BUILD}"}}},
            transport=SimpleNamespace(available=Mock(), lock=Mock()),
            hass=SimpleNamespace(async_add_executor_job=AsyncMock()),
        )
        releases = FirmwareReleases(studio, "0.1.1")
        await releases.tick()
        studio.transport.available.assert_not_called()
        studio.transport.lock.assert_not_called()
        studio.hass.async_add_executor_job.assert_not_awaited()

    async def test_fixed_release_path_and_legacy_token_migration(self):
        async def save():
            pass
        config = {"repository":"another/firmware", "token":"example", "automatic":["aabbcc"]}
        studio = SimpleNamespace(data={"firmwareReleases":config}, save=save)
        releases = FirmwareReleases(studio, "0.1.15")
        self.assertIsNone(releases.config().get("token"))
        config["repository"] = "MATIEDIEP/buttonplus-firmware-test"
        self.assertEqual(releases.config()["token"], "example")
        self.assertNotIn("repository", releases.config())

        paths = []
        async def response(path, token, missing_allowed=False):
            paths.append(path)
            return {"private":True} if not missing_allowed else None
        releases.packages.json = response
        await releases.packages.release("example")
        self.assertEqual(paths, [
            "/repos/matiediep/buttonplus-firmware-test",
            "/repos/matiediep/buttonplus-firmware-test/releases/latest",
        ])


class DesignConfirmationTest(IsolatedAsyncioTestCase):
    async def test_reads_the_active_design_after_missing_acknowledgement_and_status(self):
        transport = object.__new__(PanelTransport)
        candidate = None
        commits = 0
        checks = 0

        async def upload(panel, token, wire):
            nonlocal candidate
            candidate = token + struct.pack("<I", len(wire))

        async def commit(*_):
            nonlocal commits
            commits += 1
            raise ReplyTimeout("Missing acknowledgement")

        async def status(_):
            nonlocal checks
            checks += 1
            if checks < 3:
                raise ReplyTimeout("Missing status")
            return candidate

        async def remember(token):
            self.assertEqual(bytes.fromhex(token), candidate[:4])

        transport.upload = upload
        transport.command = commit
        transport.status = status
        self.assertEqual(await transport.deploy_locked("panel", b"design", remember), candidate[:4].hex())
        self.assertEqual(commits, 1)

class ConfigurationBackupTest(IsolatedAsyncioTestCase):
    async def test_native_import_rechecks_firmware_and_preserves_a_copy(self):
        studio = Studio.__new__(Studio)
        studio.data = {
            "revision": 1, "icons": [], "panels": {"aabbcc": {"firmware": "0.3.216"}},
            "state": {"version": 1, "panels": [{"id": "aabbcc", "name": "Woonkamer"}],
                      "screens": [], "modules": [], "palette": []},
        }
        studio.edit = asyncio.Lock()
        studio.placement = Placement(studio)
        studio.firmware = SimpleNamespace(last=None)
        async def save():
            pass
        studio.save = save
        studio.queue_values = Mock()
        studio.bootstrap = lambda: {"state": studio.data["state"]}
        installed = "0.3.216"

        async def read_firmware(panel):
            self.assertEqual(panel, "aabbcc")
            return installed

        studio.transport = SimpleNamespace(firmware_version=read_firmware)
        backup = await studio.dispatch("POST", "/studio/backup/export", {})
        self.assertEqual(backup["state"]["panels"][0]["backupFirmware"], "0.3.216")
        backup["state"]["panels"][0]["name"] = "Teruggezet"
        body = {"backup": backup, "expectedRevision": "1"}
        preview = await studio.dispatch("POST", "/studio/backup/preview", body)
        self.assertEqual(preview["firmwareChecks"][0]["current"], "0.3.216")
        installed = "0.3.99"
        with self.assertRaisesRegex(ValueError, "vereist firmware"):
            await studio.dispatch("POST", "/studio/backup/import", body)
        self.assertEqual(studio.data["state"]["panels"][0]["name"], "Woonkamer")
        self.assertNotIn("beforeConfigurationImport", studio.data)
        installed = "0.3.217"
        await studio.dispatch("POST", "/studio/backup/import", body)
        self.assertEqual(studio.data["state"]["panels"][0]["name"], "Teruggezet")
        self.assertEqual(studio.data["state"]["panels"][0]["backupFirmware"], "0.3.216")
        previous = await studio.dispatch("POST", "/studio/backup/export", {"previous": True})
        self.assertEqual(previous["state"]["panels"][0]["name"], "Woonkamer")
        backup["state"]["panels"][0].pop("backupFirmware")
        legacy = await studio.dispatch("POST", "/studio/backup/preview", {"backup": backup})
        self.assertTrue(legacy["firmwareUnrecorded"])


class ConfirmedAudioUpgradeTests(IsolatedAsyncioTestCase):
    async def test_upgrades_the_confirmed_audio_layout_without_publishing_the_draft(self):
        panel = "aabbcc"
        active = {"id": panel, "name": "Keuken", "pages": [{"enabled": True}]}
        token = "12345678"
        applied = {"token": token, "revision": 4, "state": {"panels": [active]}}
        draft = {"panels": [{"id": panel, "name": "Concept", "pages": []}]}
        record = {"firmware": "0.3.340"}
        studio = SimpleNamespace(
            data={"applied": {panel: applied}, "placements": {}, "state": draft, "revision": 5,
                  "panels": {panel: record}, "icons": [], "settings": {}},
            confirmed_design=lambda _: applied,
            media_devices=lambda _: [("media_player.kitchen", {})],
            settings=lambda: {"dateTime": {}},
            compiler_slot=asyncio.Lock(),
            media_groups=SimpleNamespace(catalogue=lambda: {"media_player.kitchen": []}),
            placement_favorites=AsyncMock(return_value={}),
            dispatch=AsyncMock(),
        )
        placement = Placement(studio)
        inventory = {"canDeploy": True, "designToken": token, "info": {"firmware": "0.3.340"}}
        placement.placement_inventory = AsyncMock(return_value=inventory)
        placement.deploy = AsyncMock()

        async def compile_design(panel_id, snapshot, supplied_inventory, read):
            self.assertEqual(panel_id, panel)
            self.assertEqual(snapshot["state"], applied["state"])
            self.assertEqual(snapshot["syncRevision"], "4")
            self.assertEqual(supplied_inventory, inventory)
            await read("POST", "/ha/media/favorites", {"panelId": panel})
            return {"designToken": token}

        with patch("custom_components.buttonplus_studio.placement.compile_saved_design",
                   side_effect=compile_design) as compile_worker:
            await placement.upgrade_audio_design(panel, "0.3.338")
            compile_worker.assert_not_awaited()
            await placement.upgrade_audio_design(panel, "0.3.340")
            placement.deploy.assert_awaited_once_with(panel, {"designToken": token},
                saved_inputs=(record, [], {}, inventory["info"]), confirmed=applied)
            studio.placement_favorites.assert_awaited_once_with(active, {"panelId": panel})
            self.assertIs(studio.data["state"], draft)
            placement.deploy.reset_mock()
            inventory["designToken"] = "87654321"
            await placement.upgrade_audio_design(panel, "0.3.340")
            inventory["designToken"] = token
            applied["audioLayout"] = 339
            await placement.upgrade_audio_design(panel, "0.3.340")
            self.assertEqual(compile_worker.await_count, 1)
            placement.deploy.assert_not_awaited()

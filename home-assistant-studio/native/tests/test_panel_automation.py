"""Regression coverage for runtime automation and authenticated panel state."""
from asyncio import Lock
from collections import defaultdict
from pathlib import Path
import tempfile
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock, patch

from homeassistant.config_entries import ConfigEntries, ConfigEntry
from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import ServiceValidationError, Unauthorized
from homeassistant.helpers import device_registry, entity_registry
from homeassistant.helpers.service import async_get_cached_service_description
from homeassistant.helpers.trigger import TriggerConfig, TriggerInfo

from custom_components.buttonplus_studio import DOMAIN, device_trigger, trigger
from custom_components.buttonplus_studio.automation_services import register_services
from custom_components.buttonplus_studio.button import PanelRestart
from custom_components.buttonplus_studio.panel_automation import PanelAutomation, button_states, page_state
from custom_components.buttonplus_studio.transport import decode_input
from custom_components.buttonplus_studio.panel_registration import PanelRegistration
from custom_components.buttonplus_studio.pin_prompts import (
    INCIDENT_ICON_IDS, encode_request, publish_result, register_pin_services,
)

PANEL = "aabbcc"
SOURCE = "ha-entity:light.desk|onoff.light.desk"
TOKEN = bytes.fromhex("deadbeef")


class Firmware:
    """Emulate the established binary replies without changing the HA service layer."""

    def __init__(self):
        self.locks = defaultdict(Lock)
        self.page = 1
        self.sleep = bytes([1, 0, 0, 0])
        self.on = False
        self.brightness = {}
        self.auto_dim = False
        self.rear = bytes([0, 0x11, 0x22, 0x33, 75, 25])
        self.pending = True
        self.notifications = []
        self.pin_requests = []
        self.hardware = bytes([1, 3, 3, 1, 0, 0])
        self.record_data = {"barSlots": [5], "firmware": "0.3.235"}

    def record(self, panel):
        return self.record_data if panel == PANEL else None

    def lock(self, panel):
        return self.locks[panel]

    async def hardware_state_locked(self, panel):
        assert self.locks[panel].locked()
        return self.hardware

    async def status(self, panel):
        return TOKEN + bytes(4)

    async def command(self, panel, route, payload, expected, accept):
        assert self.locks[panel].locked(), route
        if route == "core/notifications/set":
            assert expected == "core/notifications/state"
            self.notifications.append(payload[4:])
            reply = payload[:4] + bytes(1)
        elif route == "core/pin/open":
            request_id = payload[1:1 + payload[0]]
            self.pin_requests.append((panel, request_id))
            reply = bytes(1) + request_id
        elif route == "core/restart/set":
            assert expected == "core/restart/ack" and len(payload) == 4
            assert not accept(payload) and not accept(payload + bytes(2))
            assert not accept(bytes([payload[0] ^ 1]) + payload[1:] + bytes(1))
            self.restart_count = getattr(self, "restart_count", 0) + 1
            reply = payload + bytes(1)
        elif route == "core/sleep/set":
            mode = payload[4]
            self.sleep = bytes([1, mode == 1, mode == 2 or (mode == 4 and self.sleep[2]), self.sleep[3] if mode == 4 else mode])
            reply = payload + b"\0"
        elif route == "core/sleep/get":
            reply = payload + self.sleep
        elif route == "core/page/get":
            reply = bytes([self.page, 3])
        elif route == "core/page/set":
            self.page = payload[0]
            reply = bytes([self.page, 3])
        elif route == "core/button/states/get":
            reply = bytes([2, 3, 1, 0, 2, 0, 2 * self.on, 2, 0, 0, 0, 0, 3, 0, 0, 0, 0])
        elif route == "core/button/set":
            assert payload[:2] == bytes([1, 12])
            self.on = bool(payload[2])
            reply = payload[:2] + b"\0"
        elif route == "core/switch-sync/get":
            reply = bytes([1, 0, 0, 0]) + TOKEN + bytes([1, 0, self.pending, 2])
        elif route == "core/switch-sync/set":
            self.pending = False
            self.on = bool(payload[11] & 2)
            reply = payload + b"\0"
        elif route == "core/auto-dim/set":
            self.auto_dim = bool(payload[0])
            reply = b"\0"
        elif route == "core/rear-light/get":
            reply = self.rear
        elif route == "core/rear-light/set":
            self.rear = payload + bytes([payload[4] // 2])
            reply = b"\0" + payload
        elif route == "core/config/get":
            levels = bytes([35, 25, self.brightness.get("main", 80), self.brightness.get("mini", 35)])
            reply = bytes([2, 3, 0, 0, 0]) + (levels + bytes(84)) * 3
        elif route.startswith("core/brightness/"):
            self.brightness[route.split("/")[2]] = int(payload)
            reply = b"\0"
        else:
            raise AssertionError((route, expected))
        assert accept(reply), (route, reply)
        return reply


class TestPanelAutomation(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.hass = HomeAssistant(str(Path(directory.name)))
        entry = ConfigEntry(
            domain=DOMAIN, entry_id="entry", title="Button+ Studio", data={}, options={},
            unique_id=None, source="user", version=1, minor_version=1,
            discovery_keys={}, subentries_data=None,
        )
        self.hass.config_entries = ConfigEntries(self.hass, {})
        await self.hass.config_entries.async_initialize()
        self.hass.config_entries._entries["entry"] = entry
        device_registry.async_setup(self.hass)
        await device_registry.async_load(self.hass, load_empty=True)
        self.firmware = Firmware()
        self.entity_on = False
        self.studio = SimpleNamespace(
            hass=self.hass, transport=self.firmware, entry=SimpleNamespace(entry_id="entry"),
            data={"panels": {PANEL: self.firmware.record_data}, "applied": {PANEL: {
                "token": TOKEN.hex(), "switches": [{"page": 1, "index": 11, "source": SOURCE}],
                "state": {
                    "pageTemplates": [{"id": "overlay", "kind": "switch"}],
                    "modules": [{"id": "desk", "name": "Desk switches"}],
                    "panels": [{"id": PANEL, "pages": [
                        {"id": "first", "enabled": True, "name": "First", "modules": ["desk"]},
                        {"id": "switch", "enabled": True, "templateId": "overlay"},
                        {"id": "last", "enabled": True, "name": "Last"},
                    ]}],
                },
            }}},
            devices=SimpleNamespace(reading=lambda _: ({}, {"value": self.entity_on, "setable": True})),
            spawn=self.hass.async_create_task,

        )
        self.studio.update_panel_rgb = PanelRegistration(self.studio).update_panel_rgb
        self.studio.confirmed_design = lambda panel: self.studio.data["applied"].get(panel)
        self.studio.confirmed_panel_ids = lambda: tuple(self.studio.data["applied"])
        self.studio.panel_record = lambda panel: self.studio.data["panels"].get(panel)
        self.studio.paired_panel_ids = lambda: tuple(self.studio.data["panels"])
        self.automation = self.studio.automation = PanelAutomation(self.studio)
        for module in ("automation_services", "device_trigger", "pin_prompts"):
            lookup = patch(f"custom_components.buttonplus_studio.{module}.active_studio", return_value=self.studio)
            lookup.start()
            self.addCleanup(lookup.stop)
        self.device = device_registry.async_get(self.hass).async_get_or_create(
            config_entry_id="entry", identifiers={(DOMAIN, PANEL)}, name="Test panel",
        )
        register_services(self.hass, DOMAIN)

    async def test_notification_actions_send_same_payload_to_paired_and_shared_panels(self):
        """Validate both action routes, including the shared control and its device binding."""
        self.firmware.record_data["firmware"] = "0.3.328"
        actions = (
            ("upsert_notification", {"notification_id": "afval", "text": "Buiten", "color": "green"}),
            ("block_notification_color", {"color": "green", "duration_minutes": 0.0}),
            ("unblock_notification_color", {"color": "green"}),
            ("remove_notification", {"notification_id": "afval"}),
        )
        expected = [b"\x01\x05afval\x06Buiten", b"\x03\x06" + bytes([255]) * 4,
                    b"\x04\x06", b"\x02\x05afval"]

        async def run_actions():
            for action, fields in actions:
                await self.hass.services.async_call(DOMAIN, action,
                    {"device_id": self.device.id, **fields}, blocking=True)

        await run_actions()
        self.assertEqual(self.firmware.notifications, expected)

        async def delegated(panel, route, payload):
            self.assertEqual((panel, route), (PANEL, "core/notifications/set"))
            self.assertTrue(self.firmware.locks[panel].locked())
            self.firmware.notifications.append(payload[4:])
            return payload[:4] + bytes(1)

        self.studio.shared_control = SimpleNamespace(known=lambda panel: panel == PANEL,
            supports_control_firmware=lambda panel, minimum: panel == PANEL and minimum == 328,
            command=delegated)
        self.studio.data["panels"].clear()
        await run_actions()
        self.assertEqual(self.firmware.notifications, expected * 2)
        with self.assertRaisesRegex(Exception, "color"):
            await self.hass.services.async_call(DOMAIN, "block_notification_color",
                {"device_id": self.device.id, "color": "red"}, blocking=True)

    async def test_shared_popup_checks_delegate_version_and_action_selectors(self):
        """Keep the editor defaults in sync with the delegated command and its minimum version."""
        import yaml
        services = Path(__file__).parents[1] / "custom_components/buttonplus_studio/services.yaml"
        fields = yaml.safe_load(services.read_text())["upsert_notification"]["fields"]
        self.assertEqual(fields["display_mode"]["default"], "banner")
        self.assertEqual(fields["display_mode"]["selector"]["select"]["options"], ["banner", "popup"])
        self.assertEqual(fields["duration_seconds"]["default"], 0)
        self.assertEqual(fields["duration_seconds"]["selector"]["number"]["max"], 172800)
        permissions = Mock(return_value=False)
        async def send(panel, route, payload):
            self.assertEqual((panel, route), (PANEL, "core/notifications/set"))
            self.assertEqual(payload[4:], bytes([6, 1, 120, 6, 0, 0, 0, 0]) + b"Hoi")
            return payload[:4] + bytes(1)
        self.studio.shared_control = SimpleNamespace(known=lambda panel: panel == PANEL,
            supports_control_firmware=permissions, command=send)
        self.studio.data["panels"].clear()
        args = {"notification_id": "x", "text": "Hoi", "color": "green", "display_mode": "popup"}
        with self.assertRaisesRegex(ServiceValidationError, "0.3.388"):
            await self.call("upsert_notification", **args)
        permissions.assert_called_once_with(PANEL, 388)
        permissions.return_value = True
        await self.call("upsert_notification", **args)

    async def test_popup_and_timed_banner(self):
        """Check registered actions, duration validation, protocol bytes and firmware gating."""
        fields = {"notification_id": "x", "text": "Hoi", "color": "green"}
        self.firmware.record_data["firmware"] = "0.3.329"
        self.firmware.probe_info_locked = AsyncMock(return_value=self.firmware.record_data)
        with self.assertRaisesRegex(ServiceValidationError, "0.3.388"):
            await self.call("upsert_notification", **fields, display_mode="popup")
        with patch("custom_components.buttonplus_studio.notification_commands.time") as clock:
            clock.time.return_value = 1000
            await self.call("upsert_notification", **fields, duration_seconds=15.0)
            self.firmware.record_data["firmware"] = "0.3.388"
            await self.call("upsert_notification", **fields, display_mode="popup", duration_seconds=15)
            await self.call("upsert_notification", **fields, display_mode="popup")
        self.assertEqual(self.firmware.notifications, [
            bytes([code, 1, 120, 6]) + expiry.to_bytes(4, "little") + b"Hoi"
            for code, expiry in [(5, 1015), (6, 1015), (6, 0)]])
        for bad in (-1, 1.5, True, 172801):
            with self.assertRaisesRegex(Exception, "duration_seconds"):
                await self.call("upsert_notification", **fields, duration_seconds=bad)
        with self.assertRaisesRegex(Exception, "display_mode"):
            await self.call("upsert_notification", **fields, display_mode="invalid")

    async def asyncTearDown(self):
        await self.hass.async_block_till_done()
        await self.hass.async_stop(force=True)

    async def call(self, service, **fields):
        return await self.hass.services.async_call(
            DOMAIN, service, {"device_id": self.device.id, **fields}, blocking=True,
            return_response=service == "get_status",
        )

    async def test_pin_lockout_uses_versioned_firmware_fields(self):
        fields = {"request_id": "trial", "title": "Access", "codes": "012", "seconds": 2}
        defaults = encode_request(**fields)
        custom = encode_request(**fields, attempts=2, lockout_minutes=3)
        previous = encode_request(**fields, firmware_build=304)
        alert = encode_request(**fields, attention=True, firmware_build=386)
        self.assertEqual(alert, defaults[:19] + bytes([4]) + defaults[20:])
        with self.assertRaisesRegex(ServiceValidationError, "0.3.386"):
            encode_request(**fields, attention=True, firmware_build=385)
        self.assertEqual(defaults[6], 3)
        self.assertEqual(defaults[20:22], bytes([5, 1]))
        self.assertEqual(custom[20:22], bytes([2, 3]))
        self.assertEqual(previous[6], 2)
        with self.assertRaisesRegex(ServiceValidationError, "0.3.305"):
            encode_request(**fields, firmware_build=304, attempts=3)
        with self.assertRaisesRegex(ServiceValidationError, "1 tot 255"):
            encode_request(**fields, lockout_minutes=0)

    async def test_pin_prompt_uses_one_registered_target_and_keeps_admin_access(self):
        await entity_registry.async_load(self.hass, load_empty=True)
        self.hass.config.language = "nl"
        await register_pin_services(self.hass, DOMAIN)
        description = async_get_cached_service_description(self.hass, DOMAIN, "open_pin_prompt")
        options = description["fields"]["icon"]["selector"]["select"]["options"]
        self.assertEqual({option["value"] for option in options}, INCIDENT_ICON_IDS)
        self.assertIn({"value": "lock", "label": "Op slot"}, options)
        self.firmware.record_data["firmware"] = "0.3.299"
        devices = device_registry.async_get(self.hass)
        entities = entity_registry.async_get(self.hass)
        other = devices.async_get_or_create(
            config_entry_id="entry", identifiers={(DOMAIN, "not-paired")}, name="Other panel",
        )
        for device, panel in ((self.device, PANEL), (other, "not-paired")):
            entities.async_get_or_create("sensor", DOMAIN, f"{panel}_page", device_id=device.id)
        fields = {"request_id": "test-prompt", "title": "Access", "codes": "012", "seconds": 2}

        async def open_prompt(context=None, **target):
            await self.hass.services.async_call(
                DOMAIN, "open_pin_prompt", {**fields, **target}, blocking=True, context=context,
            )

        await open_prompt(device_id=self.device.id, icon="lock")
        await open_prompt(panel_id=PANEL)
        with self.assertRaisesRegex(ServiceValidationError, "0.3.386"):
            await open_prompt(device_id=self.device.id, attention=True)
        self.firmware.record_data["firmware"] = "0.3.386"
        await open_prompt(device_id=self.device.id, attention=True)
        with self.assertRaisesRegex(ServiceValidationError, "precies één"):
            await open_prompt(device_id=[self.device.id, other.id])
        with self.assertRaisesRegex(ServiceValidationError, "rechtstreeks gekoppeld"):
            await open_prompt(device_id=other.id)
        with self.assertRaisesRegex(ServiceValidationError, "via de doelkeuze"):
            await open_prompt(device_id=self.device.id, panel_id=PANEL)
        self.hass.auth = SimpleNamespace(async_get_user=AsyncMock(return_value=SimpleNamespace(is_admin=False)))
        with self.assertRaises(Unauthorized):
            await open_prompt(context=Context(user_id="viewer"), device_id=self.device.id)
        self.assertEqual(self.firmware.pin_requests, [(PANEL, b"test-prompt")] * 3)

    async def test_restart_action_and_button(self):
        """Check registration, target, firmware gate and locked acknowledgement."""
        button = PanelRestart(self.automation, PANEL, "restart")
        self.assertEqual(button.unique_id, f"{PANEL}_restart")
        with self.assertRaisesRegex(ServiceValidationError, "0.3.395"):
            await self.hass.services.async_call(DOMAIN, "restart_panel", {"device_id": self.device.id}, blocking=True)
        self.firmware.record_data["firmware"] = "0.3.395"
        await self.hass.services.async_call(DOMAIN, "restart_panel", {"device_id": self.device.id}, blocking=True)
        await button.async_press()
        self.assertEqual(self.firmware.restart_count, 2)

    async def test_sleep_actions_and_status_readback(self):
        changes = []
        self.hass.bus.async_listen(DOMAIN + "_sleep_changed", changes.append)
        await self.call("get_status")
        for mode, expected in (("sleep_once", (True, False)), ("wake", (False, False)),
                               ("automatic", (False, True)), ("stay_awake", (False, False))):
            await self.call("set_sleep", mode=mode)
            status = await self.call("get_status")
            self.assertEqual((status["asleep"], status["automatic_sleep"]), expected)
        await self.hass.async_block_till_done()
        self.assertEqual(len(changes), 4)

    def test_pages_64(self):
        """Keep page, context and device index independent on extended inputs."""
        self.assertEqual(page_state(bytes([64, 64])), (64, 64))
        self.assertIsNone(page_state(bytes([65, 65])))
        data = bytes([64, 3, 2, 1, 0, 0, 0, 2, 0, 0, 0])
        self.assertEqual(decode_input(data + bytes([99]))[:4], (64, 3, 2, 99))
        self.assertEqual(decode_input(data + bytes([3, 1, 0]))[:4], (64, 3, 2, 387))
        self.assertIsNone(decode_input(data + bytes([128])))
        self.assertIsNone(decode_input(bytes([65]) + data[1:] + bytes([0])))
        states = bytes([2, 64]) + b"".join(bytes([n, 0, 2, 0, 2]) for n in range(1, 65))
        self.assertTrue(button_states(states)[64, 12])

    async def test_page_skips_overlay_and_reads_design_and_extended_button_mask(self):
        await self.call("set_page", command="next")
        self.assertEqual(self.firmware.page, 3)
        await self.call("set_page", command="next")
        self.assertEqual(self.firmware.page, 1)
        await self.call("set_button", connector=5, side="right", on=True)
        status = await self.call("get_status")
        self.assertEqual(status["buttons"], [{"button": 12, "connector": 5, "side": "right", "page": 1, "on": True}])
        self.assertEqual(status["pages"][0]["button_modules"], {"5": "desk"})
        await self.call("set_brightness", main=50, mini=25, led=75)
        self.assertEqual(self.firmware.brightness, {"main": 50, "mini": 25, "led": 75})
        self.assertIsNone(button_states(bytes([2, 1, 1, 0, 4, 0, 0])))

    async def test_screen_mode_and_rear_lighting_are_independent(self):
        await self.call("set_auto_dim", mode="auto")
        self.assertTrue(self.firmware.auto_dim)
        self.automation.receive(PANEL, "core/auto-dim/state", b'{"enabled":true,"main":23,"mini":10}')
        await self.call("set_rear_lighting", mode="auto", color="#AABBCC", percent=40)
        await self.call("set_auto_dim", mode="fixed")
        status = await self.call("get_status")
        self.assertEqual(status["lighting"]["configured"], {"front_leds":35,"rear_leds":25,"main":80,"mini":35})
        self.assertEqual(status["lighting"]["screens"]["enabled"], False)
        self.assertEqual(status["lighting"]["rear"], {"mode":"auto","color":"#aabbcc","percent":40,"actual":20})
        await self.call("set_rear_lighting", mode="fixed")
        self.assertEqual(self.firmware.rear[:5], bytes([1, 0xaa, 0xbb, 0xcc, 40]))

    async def test_unavailable_switch_retains_its_bit_until_entity_recovers(self):
        """Keep button 12 on while button 3 receives its live value."""
        self.studio.confirmed_design(PANEL)["switches"].append(
            {"page": 1, "index": 2, "source": "ha-entity:light.hall|onoff.light.hall"}
        )
        self.entity_on = None
        self.studio.devices.reading = lambda source: ({}, {"value": self.entity_on if source == SOURCE else True})
        command = self.firmware.command
        confirmations = []

        async def two_buttons(panel, route, payload, expected, accept):
            """Expose two buttons in the extended panel snapshot."""
            if route == "core/switch-sync/get":
                return bytes([1, 0, 0, 0]) + TOKEN + bytes([1, 1, self.firmware.pending, 2])
            if route == "core/button/states/get":
                return bytes([2, 1, 1, 1, 2, int(not self.firmware.pending), 2])
            if route == "core/switch-sync/set":
                confirmations.append(payload[10:])
            return await command(panel, route, payload, expected, accept)

        self.firmware.command = two_buttons
        self.automation.queue_switch_sync(PANEL)
        await self.hass.async_block_till_done()
        self.assertEqual(confirmations, [bytes([1, 2])])
        self.assertTrue(self.firmware.on)
        self.entity_on = False
        self.automation.entity_changed("light.desk", SimpleNamespace(state="unavailable"), SimpleNamespace(state="off"))
        await self.hass.async_block_till_done()
        self.assertFalse(self.firmware.on)

    async def test_entity_sync_and_override(self):
        self.entity_on = True
        self.automation.queue_switch_sync(PANEL)
        await self.hass.async_block_till_done()
        self.assertFalse(self.firmware.pending)
        self.assertTrue(self.firmware.on)
        await self.call("set_button", connector=5, on=False)
        self.automation.queue_switch_sync(PANEL)
        await self.hass.async_block_till_done()
        self.assertFalse(self.firmware.on)
        self.automation.entity_changed("light.desk", SimpleNamespace(state="off"), SimpleNamespace(state="on"))
        await self.hass.async_block_till_done()
        self.assertTrue(self.firmware.on)

    async def test_deploy_action_does_not_hold_the_transport_lock(self):
        placed = []

        async def deploy(panel):
            self.assertFalse(self.firmware.lock(panel).locked())
            placed.append(panel)

        self.studio.deploy_saved_design = deploy
        await self.call("deploy_design")
        self.assertEqual(placed, [PANEL])
        response = await self.hass.services.async_call(
            DOMAIN, "deploy_design", {"device_id": self.device.id},
            blocking=True, return_response=True,
        )
        self.assertEqual(response["status"], "placed")
        self.assertEqual(response["message"], "Home Assistant heeft het opgeslagen ontwerp op Test panel geplaatst.")

    async def test_device_trigger_filters_events(self):
        received = []

        async def action(variables, context):
            received.append(variables["trigger"]["event"].data)

        items = await device_trigger.async_get_triggers(self.hass, self.device.id)
        click = next(item for item in items if item["type"] == "click")
        self.automation.confirm_design(PANEL, TOKEN.hex())
        config = device_trigger.TRIGGER_SCHEMA({
            **click, "connector": 5, "side": "right", "design_name": "Desk switches",
        })
        info = TriggerInfo(domain="automation", name="test",
                           variables={}, trigger_data={"id": "test", "idx": "0", "alias": None})
        stop = await device_trigger.async_attach_trigger(self.hass, config, action, info)
        self.addCleanup(stop)
        self.automation.button_input(PANEL, 1, 11, 2, 0, 1)
        self.automation.button_input(PANEL, 1, 12, 3, 0, 1)
        self.automation.button_input(PANEL, 3, 12, 2, 0, 1)
        self.automation.button_input(PANEL, 1, 12, 2, 0, 1)
        await self.hass.async_block_till_done()
        self.assertEqual([item["button"] for item in received], [12])

    async def test_pin_completion_trigger_only_for_selected_panel_and_request(self):
        await entity_registry.async_load(self.hass, load_empty=True)
        entities = entity_registry.async_get(self.hass)
        entities.async_get_or_create("sensor", DOMAIN, f"{PANEL}_page", device_id=self.device.id)
        triggers = await trigger.async_get_triggers(self.hass)
        pin_trigger = triggers["pin_prompt_finished"]
        config = await pin_trigger.async_validate_config(self.hass, {"target": {"device_id": self.device.id}})
        receiver = pin_trigger(self.hass, TriggerConfig(key=f"{DOMAIN}.pin_prompt_finished", **config))
        run_action = Mock()
        stop = await receiver.async_attach_runner(run_action)

        def finish(panel, outcome, request_id, name=b""):
            """Publish a firmware completion through the production event adapter."""
            title = b"Access"
            payload = bytes((255, outcome, len(request_id), len(name), len(title))) + request_id + name + title
            publish_result(self.hass, panel, payload)

        finish("other-panel", 3, b"other")
        finish(PANEL, 4, b"", b"Guest")
        finish(PANEL, 4, b"door", b"Guest")
        finish(PANEL, 1, b"cancelled")
        finish(PANEL, 3, b"expired")
        await self.hass.async_block_till_done()

        payloads = [call.args[0] for call in run_action.call_args_list]
        self.assertEqual(payloads, [
            {"panel_id": PANEL, "request_id": "door", "outcome": "accepted", "name": "Guest", "title": "Access"},
            {"panel_id": PANEL, "request_id": "cancelled", "outcome": "cancelled", "name": "", "title": "Access"},
            {"panel_id": PANEL, "request_id": "expired", "outcome": "expired", "name": "", "title": "Access"},
        ])

        stop()
        finish(PANEL, 3, b"after-detach")
        await self.hass.async_block_till_done()
        self.assertEqual(run_action.call_count, 3)

    async def test_rgb_writes_are_rejected_before_changing_screen_brightness(self):
        registry = device_registry.async_get(self.hass)
        await self.call("set_rear_lighting", mode="fixed", color="#ffaa00", percent=40)
        self.assertEqual(registry.async_get(self.device.id).model_id, "buttonplus-rgb")
        self.firmware.hardware = bytes([1, 1, 3, 0, 0, 0])
        with self.assertRaisesRegex(ServiceValidationError, "has no RGB LEDs"):
            await self.call("set_brightness", main=50, led=40)
        self.assertEqual(self.firmware.brightness, {})
        self.assertEqual(registry.async_get(self.device.id).model_id, "buttonplus-screen")
        with self.assertRaisesRegex(ServiceValidationError, "has no RGB LEDs"):
            await self.call("set_rear_lighting", mode="fixed", color="#ffaa00", percent=40)
        self.assertEqual((await self.call("get_status"))["rgb_connectors"], ())
        await self.call("set_brightness", main=50)
        self.assertEqual(self.firmware.brightness["main"], 50)

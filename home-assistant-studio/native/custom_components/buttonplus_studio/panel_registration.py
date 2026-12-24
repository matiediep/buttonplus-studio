"""Local Home Assistant panel pairing, registration and connection recovery."""
import logging
import re
import secrets

from aiohttp import ClientError

from homeassistant.components.network import async_get_adapters
from homeassistant.helpers import device_registry
from homeassistant.helpers.dispatcher import async_dispatcher_send

from .controller_network import _pair_address
from .pairing import local_ipv4
from .panel_automation import SIGNAL_PANEL_ADDED
from .runtime import DOMAIN
from .values import temperature_offset

LOGGER = logging.getLogger(__name__)
NEW_PANEL_TEMPERATURE_OFFSET = -1


class PanelRegistration:
    """Own directly connected panels and their Home Assistant device registrations."""

    def __init__(self, studio):
        """Track per-panel wifi operations and pending address verifications."""
        self.studio = studio
        self.panel_address_tasks = {}
        self.wifi_jobs = {}

    @property
    def transport(self):
        """Use the Studio runtime's secure panel transport."""
        return self.studio.transport

    def record(self, panel):
        """Return the native registration of a directly paired panel."""
        return self.studio.data.get("panels", {}).get(panel)

    def paired_ids(self):
        """List panels that this Home Assistant instance manages directly."""
        return tuple(self.studio.data["panels"])

    def observe_panel_address(self, panel, record, address):
        """Schedule one address verification per panel after its authenticated heartbeat."""
        try:
            address = local_ipv4(address)
        except ValueError:
            return
        if record["address"] == address or self.record(panel) is not record:
            return
        if panel not in self.panel_address_tasks:
            task = self.studio.spawn(self.recover_panel_address(panel, record, address))
            self.panel_address_tasks[panel] = task
            task.add_done_callback(lambda _: self.panel_address_tasks.pop(panel, None))

    def panel_wifi(self, body):
        """Return wifi status or enqueue an existing wifi scan or change operation."""
        panel, action = body.get("id"), body.get("action")
        record = self.record(panel)
        if record is None:
            raise ValueError("Kies een bestaand Button+-paneel.")
        job = self.wifi_jobs.get(panel)
        if action == "wifi-status":
            return dict(job) if job else {"status": "idle"}
        if (job and job["status"] == "pending") or not self.transport.available(panel):
            raise ValueError("Het paneel moet bereikbaar zijn en klaar zijn met de vorige wifi-opdracht.")
        payload = None
        if action == "wifi-change":
            ssid, password = body.get("ssid"), body.get("password")
            if not isinstance(ssid, str) or not isinstance(password, str):
                raise ValueError("Vul de wifi-netwerknaam en het wachtwoord in.")
            name, secret = ssid.encode(), password.encode()
            if (not 1 <= len(name) <= 32 or b"\0" in name or b"\0" in secret
                    or (secret and not 8 <= len(secret) <= 64)
                    or (len(secret) == 64 and not re.fullmatch(rb"[0-9a-fA-F]{64}", secret))):
                raise ValueError("Controleer de wifi-netwerknaam (maximaal 32 bytes) en het wachtwoord.")
            payload = bytes([len(name)]) + name + secret
        token = (secrets.randbelow(0xffffffff) + 1).to_bytes(4, "little")
        if payload is not None:
            payload = token + payload
        job = self.wifi_jobs[panel] = {"status": "pending"}
        self.studio.spawn(self.run_panel_wifi(panel, record, job, token, payload, action == "wifi-diagnostics"))
        return dict(job)

    async def run_panel_wifi(self, panel, record, job, token, payload, diagnostics=False):
        """Record the existing wifi outcome after any reported address is verified."""
        try:
            result = await self.transport.wifi(panel, token, payload, diagnostics=diagnostics)
            if address := result.get("address"):
                await self.recover_panel_address(panel, record, address)
                if record["address"] != address:
                    raise ValueError("Het paneel heeft een nieuw IP-adres, maar Studio kon het nog niet opslaan.")
            job.update(status="succeeded", **result)
        except (ValueError, OSError, TimeoutError, ClientError) as error:
            job.update(status="failed", error=str(error) or "Geen bevestiging van het paneel. Controleer het netwerk.")

    async def recover_panel_address(self, panel, record, address):
        """Verify the new endpoint with the current key and persist it before reconnecting."""
        try:
            async with self.transport.lock(panel):
                if self.transport.record(panel) is not record or record["address"] == address:
                    return
                # The probe must return over the existing authenticated panel callback.
                await self.transport.probe_info_locked(panel, address=address)
                async with self.studio.edit:
                    if self.record(panel) is not record:
                        return
                    previous = record["address"]
                    record["address"] = address
                    try:
                        await self.studio.save()
                    except BaseException:
                        record["address"] = previous
                        raise
                    self.transport.reset_remote_challenge(panel)
            self.studio.receive(panel, "probe/availability", b"online")
        except (ValueError, OSError, TimeoutError, ClientError):
            LOGGER.debug("Could not verify the new address for Button+ panel %s", panel)

    def register(self, record):
        """Publish the panel device and signal the Home Assistant entity platforms."""
        device_registry.async_get(self.studio.hass).async_get_or_create(
            config_entry_id=self.studio.entry.entry_id, identifiers={(DOMAIN, record["id"])},
            name=record["name"], manufacturer="Button+", model="Button+ Studio panel", sw_version=record["firmware"],
        )
        self.update_panel_rgb(record["id"], self.studio.automation.rgb_connectors.get(record["id"]))
        async_dispatcher_send(self.studio.hass, SIGNAL_PANEL_ADDED, record["id"])

    def update_panel_rgb(self, panel, connectors):
        """Set the device model from the panel's available connectors."""
        registry = device_registry.async_get(self.studio.hass)
        for device in device_registry.async_entries_for_config_entry(registry, self.studio.entry.entry_id):
            if (DOMAIN, panel) not in device.identifiers:
                continue
            model_id = None
            if connectors is not None:
                if not connectors:
                    model_id = "buttonplus-screen"
                elif not self.studio.automation.shared(panel) or self.studio.shared_control.supports_control_firmware(panel):
                    model_id = "buttonplus-rgb"
            registry.async_update_device(device.id, model_id=model_id)
            break

    async def discover_pairing_panels(self):
        """Discover pairing candidates in the subnet of the configured HA adapter."""
        address = self.studio.entry.data["address"]
        adapters = await async_get_adapters(self.studio.hass)
        prefix = next((entry["network_prefix"] for adapter in adapters for entry in adapter["ipv4"]
                       if entry["address"] == address), 24)
        panels = await self.transport.discover_pairing_panels(address, prefix)
        discovered = {item["id"] for item in panels}
        panels.extend(item for item in self.transport.resumable_panels(address) if item["id"] not in discovered)
        return {"panels": panels}

    async def pair(self, body):
        """Add a panel after confirmation, identity checks and owner verification."""
        if body.get("confirmStandalone") is not True:
            raise ValueError("Bevestig dat deze koppeling de huidige paneelcontroller kan vervangen.")
        await self.transport.pair(
            body["address"], await _pair_address(self.studio, body["address"]), body["code"], body.get("name", ""), self.register_pairing,
            expected_mac=body.get("expectedMac"), verify=(self.studio.controller_links.verify_pairing_owner if body["code"] == "@retry"
                else lambda panel: self.studio.controller_links.verify_add_panel_owner(panel, body["address"])),
        )

    async def add_usb_panel(self, address, mac, code, *, verified_unpaired_usb=False):
        """Register the panel authorized by the Desktop USB setup grant."""
        async def verify(panel):
            """Verify the controller owner and previously registered USB MAC address."""
            await self.studio.controller_links.verify_add_panel_owner(panel, address, verified_unpaired_usb=verified_unpaired_usb)
            previous = self.record(panel)
            if previous and previous.get("mac", "").lower() != mac:
                raise ValueError("Het MAC-adres komt niet overeen met het opgeslagen paneel.")

        async def register(record, inventory):
            """Record a completed USB pairing."""
            await self.register_pairing(record, inventory, usb=True)

        await self.transport.pair(
            address, await _pair_address(self.studio, address), code, "", register,
            expected_mac=mac, verify=verify,
        )
        return mac.replace(":", "")[-6:]

    async def register_pairing(self, record, inventory, usb=False, handover=None):
        """Commit panel identity and design metadata before registering its device."""
        panel = record["id"]
        slots = [connector["id"] for connector in inventory["connectors"] if connector["type"] == 1]
        token, size = inventory["designToken"], inventory["designSize"]
        data = self.studio.data
        async with self.studio.edit:
            panels = data["state"]["panels"]
            previous = self.record(panel)
            old_applied = data["applied"].get(panel)
            if previous:
                record["name"] = previous.get("name", record["name"])
                record["starterNew"] = previous.get("starterNew", False)
                record["starterVersion"] = previous.get("starterVersion")
                if previous.get("starterMigration195"):
                    record["starterMigration195"] = previous["starterMigration195"]
                if previous.get("starterDesktopBase") == token:
                    record["starterDesktopBase"] = token
                if usb and token == "00000000" and size == 0:
                    record["usbRecoveryStarter"] = True
            else:
                record["starterNew"] = True
            if handover:
                record["desktopHandover"] = token
                record["starterNew"] = handover["mode"] == "starter"
                if record["starterNew"]:
                    record["starterDesktopBase"] = token
            if not self.studio.can_deploy(panel, token, size) and not handover and "starterDesktopBase" not in record:
                record["foreignDesign"] = True
            if old_applied and old_applied.get("token") != token:
                data["applied"].pop(panel)
            record["temperatureOffset"] = temperature_offset(previous) if previous else NEW_PANEL_TEMPERATURE_OFFSET
            record["barSlots"] = slots
            record["connectors"] = inventory["connectors"]
            data["panels"][panel] = record
            if not any(item["id"] == panel for item in panels):
                data["state"]["panels"] = [*panels, {
                    "id": panel, "name": record["name"], "room": "Button+",
                    "count": len(slots), "barSlots": slots, "deviceSettings": {},
                    "dirty": True, "mainColorId": "bright-white",
                    "pages": [{"id": "home", "name": "Home", "enabled": True,
                               "screen": None, "modules": [""] * len(slots)}],
                }]
            data["revision"] += 1
            try:
                await self.studio.save()
            except BaseException:
                data["revision"] -= 1
                data["state"]["panels"] = panels
                if old_applied is not None:
                    data["applied"][panel] = old_applied
                if previous is None:
                    data["panels"].pop(panel, None)
                else:
                    data["panels"][panel] = previous
                raise
        self.register(record)

    async def reconnect(self, body):
        """Pair a known panel again, preserving its registration and controller checks."""
        panel = body["id"]
        record = self.record(panel)
        if not record:
            raise ValueError("Kies een bestaand Button+-paneel.")
        await self.transport.pair(
            body["address"], await _pair_address(self.studio, body["address"]), body["code"], record["name"],
            self.register_pairing, expected_id=panel, verify=self.studio.controller_links.verify_pairing_owner,
        )
        return {"available": self.transport.available(panel)}

    async def remove(self, body):
        """Remove the local panel, its paired state and its Home Assistant device."""
        panel = body["panelId"]
        data = self.studio.data
        async with self.transport.lock(panel), self.studio.edit:
            self.studio.designs.check(body)
            if self.studio.placement.resetting_panel():
                raise ValueError("Wacht tot de paneelbewerking klaar is.")
            if not any(item["id"] == panel for item in data["state"]["panels"]):
                raise ValueError("Deze paneelconfiguratie bestaat niet meer.")
            self.studio.controller_links.forget_local_panel(panel)
            data["panels"].pop(panel, None)
            data["placements"].pop(panel, None)
            data["applied"].pop(panel, None)
            data.get("previousDesigns", {}).pop(panel, None)
            data["state"]["panels"] = [item for item in data["state"]["panels"] if item["id"] != panel]
            data["revision"] += 1
            await self.studio.save()
            await self.transport.forget(panel)
            self.studio.automation.remove(panel)
            self.studio.incidents.forget_panel(panel)
            self.studio.live_values.invalidate(panel, clear_history=True)
        registry = device_registry.async_get(self.studio.hass)
        if device := registry.async_get_device_by_identifier((DOMAIN, panel), self.studio.entry.entry_id):
            registry.async_remove_device(device.id)

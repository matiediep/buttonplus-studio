"""Transfer firmware, track update progress and confirm the booted panel slot."""

import asyncio
import base64
import binascii
import re
import secrets
import struct
import time
from uuid import uuid4

from aiohttp import ClientError

from .delegated_firmware import DelegatedFirmwareTransport
from .firmware_packages import (
    BUNDLED_BUILD, PACKAGE_LIMIT, SLOT_BYTES, build, read_package, upgrade_plan,
)
from .transport import MINIMUM_BUILD, ReplyTimeout

UPLOAD_CHUNK = 24 * 1024
UPLOAD_EXPIRY = 120
UPLOAD_ID = re.compile(r"[a-z0-9-]{1,64}", re.ASCII)
STATUS, COMMIT, CONFIRM = 0, 3, 4
STABLE, READY = 1, 3
BAD_STATE = 2
async def migrate_firmware_layout(transport, panel):
    """Send the existing flash-layout migration command to the panel."""
    token = struct.pack("<I", secrets.randbelow(0xFFFFFFFF) + 1)
    header = bytes([5]) + token
    async with transport.lock(panel):
        reply = await transport.command(panel, "firmware/request", header + b"BPM1", "firmware/reply",
                                        lambda data: len(data) == 24 and data[:5] == header, timeout=120)
    if reply[5]:
        raise ValueError(f"Paneel weigerde de flashmigratie (status {reply[5]}).")
    return {"accepted": True}


async def send_firmware(transport, panel, firmware, report, *, interval=.9, deadline=115, grace=8, transfer=None):
    """Upload the package and confirm the expected trial slot before returning success."""
    version, manifest, image = firmware
    token = struct.pack("<I", transfer or secrets.randbelow(0xFFFFFFFF) + 1)

    def updated_slot(slot, active, previous_slot):
        """Check that the intended version booted from the other slot."""
        return slot in (1, 2) and slot != previous_slot and active == version

    async def command(op, payload=b"", *, previous_slot=None):
        """Send a firmware operation and validate the matching reply."""
        header = bytes([op]) + token
        attempts = 1 if op == COMMIT else 2
        for attempt in range(attempts):
            try:
                reply = await transport.command(panel, "firmware/request", header + payload, "firmware/reply",
                                                lambda data: len(data) == 24 and data[:5] == header,
                                                timeout=30 if op == COMMIT else 4.5)
                break
            except ReplyTimeout:
                if attempt + 1 == attempts:
                    raise
        state, slot, active = reply[6], reply[7], struct.unpack_from("<I", reply, 8)[0]
        # A delayed COMMIT can reach the newly booted slot.
        if reply[5] and not (op == COMMIT and reply[5] == BAD_STATE and
                             updated_slot(slot, active, previous_slot)):
            reasons = ("", "ongeldige opdracht", "paneel is niet klaar", "bestand of handtekening afgekeurd",
                       "schrijffout", "onvoldoende vrij geheugen op het paneel")
            reason = reasons[reply[5]] if reply[5] < len(reasons) else "onbekende fout"
            raise ValueError(f"Paneel weigerde de firmware-update: {reason}.")
        return state, slot, active, reply[12:16]

    async with transport.lock(panel):
        state, old_slot, old_version, _ = await command(STATUS)
        if state != STABLE or old_slot not in (1, 2) or version <= old_version:
            raise ValueError("Het paneel is nog niet klaar of heeft al dezelfde of een nieuwere firmware.")
        report("sending", 0)
        await transport.upload_bulk(panel, "firmware", token + bytes([len(manifest)]) + manifest + image)
        report("flashing", 100)
        try:
            await command(COMMIT, previous_slot=old_slot)
        except ReplyTimeout:
            pass  # The panel may reboot before its acknowledgement arrives.
        report("verifying", 100)
        started = time.monotonic()
        while time.monotonic() - started < deadline:
            await asyncio.sleep(interval)
            try:
                state, slot, active, trial = await command(STATUS)
            except ReplyTimeout:
                continue
            if updated_slot(slot, active, old_slot):
                if state == READY:
                    try:
                        await command(CONFIRM, trial)
                    except ReplyTimeout:
                        pass
                if state == STABLE:
                    return {"firmware":f"0.3.{active}", "slot":f"app{slot}"}
            if time.monotonic() - started >= grace and state == STABLE and slot == old_slot and active == old_version:
                raise ValueError(f"Update niet toegepast. Firmware 0.3.{old_version} is actief in app{old_slot}.")
        raise ValueError("De definitieve firmwareversie kon niet worden gecontroleerd.")


async def run_firmware_upgrade(transport, panel, firmware, report, plan, transition):
    """Run the verified legacy migration and final update without changing the active design."""
    async def diagnostics():
        """Read the current panel identity and flash layout."""
        return (await transport.hardware_report(panel))["diagnostics"]

    async def design():
        """Read the active design status under the panel lock."""
        async with transport.lock(panel):
            return await transport.status(panel)

    actual = upgrade_plan(await diagnostics())
    if any(actual[key] != plan[key] for key in ("mac", "installed", "migration")):
        raise ValueError("De firmware of flashindeling is gewijzigd. Open de update opnieuw.")
    if not plan["migration"]:
        return await send_firmware(transport, panel, firmware, report)

    original_design = await design()
    migrated_build = transition[0] if transition else plan["installed"]
    if transition:
        await send_firmware(transport, panel, transition, report)
        transition_design = await design()
        if struct.unpack_from("<I", original_design, 4)[0] and transition_design != original_design:
            raise ValueError("De overgangsfirmware kon het actieve ontwerp niet bevestigen.")
        # The bridge may load an existing design the older firmware could not read.
        original_design = transition_design
    report("migrating", 0)
    try:
        await migrate_firmware_layout(transport, panel)
    except ReplyTimeout:
        pass  # The panel may reboot before the acknowledgement arrives.
    deadline = time.monotonic() + 240
    while time.monotonic() < deadline:
        await asyncio.sleep(2.5)
        try:
            current = await diagnostics()
        except (ClientError, OSError):
            continue
        if str(current.get("mac", "")).lower() != plan["mac"]:
            raise ValueError("Het paneel gaf een andere MAC-identiteit terug.")
        if current.get("appBytes") != SLOT_BYTES:
            continue
        if build(current.get("firmware")) != migrated_build or await design() != original_design:
            raise ValueError("De flashmigratie kon het actieve ontwerp niet bevestigen.")
        break
    else:
        raise ValueError("De flashmigratie kon niet worden bevestigd. Gebruik zo nodig USB-herstel.")
    result = await send_firmware(transport, panel, firmware, report)
    if await design() != original_design:
        raise ValueError("Het actieve ontwerp wijkt na de firmware-update af.")
    return result


class FirmwareUpdates:
    """Own the current firmware job and its manually staged upload."""

    def __init__(self, studio, packages):
        """Track update state independently from release lookup and scheduling."""
        self.studio = studio
        self.packages = packages
        self.last = None
        self.upload = None
        self.installing = False

    def reserve(self):
        """Mark the update path busy while the chosen package is prepared."""
        self.installing = True

    def release(self):
        """Allow another update after the current attempt finishes."""
        self.installing = False

    def begin(self, panel, *, operation=None, version=None, automatic=None):
        """Publish the existing running job state and return it for the transfer."""
        job = {"operationId": operation or str(uuid4()), "panelId": panel,
               "status": "running", "phase": "sending", "percent": 0}
        if version is not None:
            job["version"] = version
        if automatic is not None:
            job["automatic"] = automatic
        self.last = job
        return job

    async def bundled_confirmed(self, panel):
        """Check whether the bundled firmware is stable on the panel."""
        if self.installing:
            return False
        header = bytes([STATUS]) + secrets.token_bytes(4)
        async with self.studio.transport.lock(panel):
            reply = await self.studio.transport.command(
                panel, "firmware/request", header, "firmware/reply",
                lambda data: len(data) == 24 and data[:5] == header, timeout=4.5,
            )
        return reply[5] == 0 and reply[6] == STABLE and struct.unpack_from("<I", reply, 8)[0] >= BUNDLED_BUILD

    def manual_status(self, operation):
        """Return the existing installation or staged-upload status."""
        if self.last and self.last["operationId"] == operation:
            return self.last.copy()
        if self.upload and time.monotonic() - self.upload["updated"] >= UPLOAD_EXPIRY:
            self.upload = None
        if self.upload and self.upload["operationId"] == operation:
            return {"status": "uploading", "offset": len(self.upload["data"])}
        raise ValueError("Firmwarebewerking niet gevonden. Kies het pakket opnieuw.")

    def receive_upload(self, body):
        """Validate and accept a manual upload chunk, including a matching retry."""
        operation, panel = body.get("operationId"), body.get("panelId")
        peer = body.get("peerId")
        size, offset, encoded = (body.get(key) for key in ("size", "offset", "chunk"))
        if (not isinstance(operation, str) or not UPLOAD_ID.fullmatch(operation)
                or not isinstance(panel, str)
                or (not self.studio.transport.record(panel) if peer is None else
                    not isinstance(peer, str) or peer not in self.studio.data.get("studioPeers", {})
                    or not re.fullmatch(r"(?:btn_)?[a-f0-9]{6}", panel))
                or type(size) is not int or not 333 <= size <= PACKAGE_LIMIT or type(offset) is not int
                or not isinstance(encoded, str) or not 0 < len(encoded) <= UPLOAD_CHUNK * 4 // 3):
            raise ValueError("Ongeldig firmware-uploadblok.")
        try:
            chunk = base64.b64decode(encoded, validate=True)
        except (ValueError, binascii.Error) as error:
            raise ValueError("Ongeldig firmware-uploadblok.") from error
        if not chunk or not 0 <= offset < offset + len(chunk) <= size:
            raise ValueError("Ongeldig firmware-uploadblok.")
        if self.installing:
            raise ValueError("Er loopt al een firmwarebewerking.")
        if self.upload and time.monotonic() - self.upload["updated"] >= UPLOAD_EXPIRY:
            self.upload = None
        if self.upload is None and offset == 0:
            self.upload = {"operationId": operation, "panelId": panel, "peerId": peer, "size": size,
                           "data": bytearray(), "updated": time.monotonic()}
        upload = self.upload
        if not upload or (upload["operationId"], upload["panelId"], upload.get("peerId"), upload["size"]) != (operation, panel, peer, size):
            raise ValueError("Er loopt een andere firmware-upload. Probeer het opnieuw.")
        data = upload["data"]
        if offset == len(data):
            data.extend(chunk)
        elif data[offset:offset + len(chunk)] != chunk:
            raise ValueError("Het firmware-uploadblok staat op de verkeerde positie.")
        upload["updated"] = time.monotonic()
        return {"status": "uploading", "offset": offset + len(chunk)}

    async def start_upload(self, operation):
        """Start installing the uploaded firmware when the panel is idle."""
        status = self.manual_status(operation)
        if status["status"] != "uploading":
            return status
        upload = self.upload
        panel = upload["panelId"]
        peer = upload.get("peerId")
        transport = self.studio.transport
        if len(upload["data"]) != upload["size"]:
            raise ValueError("Het firmwarepakket is nog niet volledig geüpload.")
        if (self.installing or transport.lock(panel.removeprefix("btn_")).locked()
                or (peer is None and not transport.available(panel))
                or self.studio.placement.has_running()):
            raise ValueError("Het paneel moet bereikbaar zijn en klaar zijn met de vorige bewerking.")
        self.reserve()
        self.upload = None
        job = self.begin(panel, operation=operation)
        try:
            firmware = await self.studio.hass.async_add_executor_job(read_package, bytes(upload["data"]))
            if peer is None:
                installed = build(await transport.firmware_version(panel))
                if not MINIMUM_BUILD <= installed < firmware[0]:
                    raise ValueError("Kies een nieuwere, ondertekende Studio-firmwareversie.")
                delegate = None
                transfer = None
            else:
                if firmware[0] <= 242:
                    raise ValueError("Kies een nieuwer pakket met ondersteuning voor rechtstreeks bijwerken.")
                key = secrets.token_bytes(32)
                transfer = secrets.randbelow(0xFFFFFFFF) + 1
                grant = await self.studio.peers.firmware_grant(peer, panel, key, firmware[1][12:44], firmware[0], transfer)
                delegate = DelegatedFirmwareTransport(transport, panel.removeprefix("btn_"), grant["address"], key)
            job["version"] = f"0.3.{firmware[0]}"
            self.studio.spawn(self.run(job, firmware, delegated=delegate, transfer=transfer))
        except (ValueError, ClientError, TimeoutError, OSError, KeyError) as error:
            job.update(status="failed", error=str(error) or "Het paneel reageerde niet op tijd.")
        finally:
            if "version" not in job:
                self.release()
        return job.copy()

    async def run(self, job, firmware, *, upgrade=None, delegated=None, transfer=None):
        """Complete a signed firmware transfer and refresh an eligible local audio layout."""
        panel = job["panelId"]
        def report(phase, percent):
            """Record the latest progress for the active job."""
            job.update(phase=phase, percent=percent)

        try:
            if delegated:
                result = await send_firmware(delegated, panel.removeprefix("btn_"), firmware, report, transfer=transfer)
            else:
                upgrade = upgrade or await self.packages.selected_upgrade(panel, firmware)
                if upgrade:
                    plan, transition = upgrade
                    result = await run_firmware_upgrade(self.studio.transport, panel, firmware, report, plan, transition)
                else:
                    result = await send_firmware(self.studio.transport, panel, firmware, report)
            if not delegated:
                record = self.studio.data["panels"][panel]
                self.studio.record_firmware(record, result["firmware"])
                await self.studio.save()
                self.studio.register(record)
                try:
                    await self.studio.placement.upgrade_audio_design(panel, result["firmware"])
                except (ValueError, ClientError, TimeoutError, OSError, KeyError) as error:
                    raise ValueError("Firmware is geïnstalleerd. Het actieve audio-ontwerp kon niet worden bijgewerkt: "
                                     + (str(error) or "Het paneel reageerde niet op tijd.")) from error
                finally:
                    self.studio.queue_values(panel)
            job.update(status="succeeded", result=result)
            if diagnostic := getattr(self.studio, "record_diagnostic", None):
                diagnostic("firmware-completed", outcome="succeeded")
        except (ValueError, ClientError, OSError, KeyError) as error:
            job.update(status="failed", error=str(error))
            if diagnostic := getattr(self.studio, "record_diagnostic", None):
                diagnostic("firmware-completed", outcome="failed")
        finally:
            self.release()

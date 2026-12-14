"""Coordinate the existing Studio firmware routes and automatic update policy."""

import asyncio
import re

from aiohttp import ClientError

from .firmware_packages import (
    BACKUP_DIGEST, BUNDLED_BUILD, REPOSITORY, STARTER_MIGRATION_BUILD, UPGRADE_BUILD,
    FirmwarePackages, build, starter_pending, upgrade_package, upgrade_plan, version_tuple,
)
from .firmware_update import FirmwareUpdates
from .transport import MINIMUM_BUILD


class FirmwareReleases:
    """Coordinate release settings, scheduling and the existing Studio routes."""

    def __init__(self, studio, version):
        """Connect the package and update components to this HA runtime."""
        self.studio, self.version = studio, version
        self.packages = FirmwarePackages(studio)
        self.updates = FirmwareUpdates(studio, self.packages)
        self.background_error = ""
        self.config_lock = asyncio.Lock()

    @property
    def last(self):
        """Expose the current or most recent update for existing callers."""
        return self.updates.last

    @property
    def installing(self):
        """Expose the firmware busy state to the existing Studio guards."""
        return self.updates.installing

    def config(self):
        """Read the stored release configuration using the fixed repository."""
        stored = self.studio.data.get("firmwareReleases", {})
        config = stored.copy()
        if "repository" in config and str(config.pop("repository")).lower() != REPOSITORY:
            return {"appVersion":config.get("appVersion")}
        return config

    async def save(self, config):
        """Persist release settings under their existing Home Assistant key."""
        self.studio.data["firmwareReleases"] = config
        await self.studio.save()

    async def start(self):
        """Restore the automatic release schedule and start periodic checks."""
        config = self.config()
        if config.get("appVersion") != self.version:
            previous = version_tuple(config.get("appVersion"))
            pending = config.get("automatic", []) if previous and version_tuple(self.version) > previous else []
            await self.save({**config, "appVersion":self.version, "pending":pending, "target":None})
        elif "repository" in self.studio.data.get("firmwareReleases", {}):
            await self.save(config)
        task = self.studio.hass.async_create_background_task(self.background(), "Button+ firmware release checks")
        self.studio.tasks.add(task)
        task.add_done_callback(self.studio.tasks.discard)

    def installed(self, panel):
        """Read the persisted firmware version for a locally registered panel."""
        return self.studio.data["panels"].get(panel, {}).get("firmware")

    def eligible(self, panel, asset):
        """Check whether the panel can receive the selected release."""
        return (isinstance(panel, str) and self.studio.transport.available(panel)
                and MINIMUM_BUILD <= build(self.installed(panel)) < build(asset["version"]))

    async def remove_pending(self, panel):
        """Remove a panel from the existing automatic update queue."""
        config = self.config()
        pending = [item for item in config.get("pending", []) if item != panel]
        await self.save({**config, "pending":pending, "target":config.get("target") if pending else None})

    async def background(self):
        """Run periodic update checks and retain the current error for display."""
        while True:
            try:
                await self.tick()
                self.background_error = ""
            except (ValueError, ClientError, OSError) as error:
                self.background_error = str(error)
            await asyncio.sleep(60)

    async def bundled_confirmed(self, panel):
        """Ask the update component whether the bundled firmware is confirmed."""
        return await self.updates.bundled_confirmed(panel)

    async def tick_bundled(self):
        """Check whether a locally owned starter panel needs its bundled firmware."""
        if self.installing:
            return
        for panel, record in tuple(self.studio.data["panels"].items()):
            version = build(record["firmware"])
            if (not MINIMUM_BUILD <= version < BUNDLED_BUILD or record.get("foreignDesign")
                    or not self.studio.transport.available(panel)):
                continue
            if version >= STARTER_MIGRATION_BUILD and not starter_pending(record):
                continue
            lock = self.studio.transport.lock(panel)
            if lock.locked():
                continue
            migration = record.get("starterMigration195") or {}
            self.updates.reserve()
            try:
                async with lock:
                    status = await self.studio.transport.status(panel)
                    token, size = status[:4].hex(), int.from_bytes(status[4:], "little")
                    replace_desktop = record.get("starterDesktopBase") == token and not record.get("starterVersion")
                    if not self.studio.can_deploy(panel, token, size) and not replace_desktop:
                        continue
                    if size and (migration.get("completed") or migration and migration.get("token") != token):
                        continue
                    if size and version >= STARTER_MIGRATION_BUILD and not migration and not replace_desktop:
                        continue
                    firmware = await self.studio.hass.async_add_executor_job(self.packages.bundled)
                    if not migration:
                        record["starterMigration195"] = {"token": token, "from": record["firmware"]}
                        try:
                            await self.studio.save()
                        except BaseException:
                            record.pop("starterMigration195", None)
                            raise
                job = self.updates.begin(panel, version=f"0.3.{BUNDLED_BUILD}", automatic=True)
                await self.updates.run(job, firmware)
                return
            finally:
                self.updates.release()

    async def tick(self):
        """Process the bundled update and then the configured GitHub schedule."""
        await self.tick_bundled()
        config = self.config()
        latest = await self.packages.check(config)
        async with self.config_lock:
            current = self.config()
            if current.get("token") != config.get("token") or not current.get("pending"):
                return
            target = current.get("target") or latest
            if not target:
                await self.save({**current, "pending":[]})
                return
            if not current.get("target"):
                await self.save({**current, "target":target})
            for panel in current["pending"]:
                if not self.studio.transport.record(panel) or build(self.installed(panel)) >= build(target["version"]):
                    await self.remove_pending(panel)
        if self.installing:
            return
        for panel in self.config().get("pending", []):
            if self.eligible(panel, target) and not self.studio.transport.lock(panel).locked():
                await self.install(panel, current, target, automatic=True)
                return

    async def install(self, panel, config, asset, automatic=False):
        """Prepare an eligible release and queue the existing update operation."""
        if self.installing or not self.eligible(panel, asset) or self.studio.transport.lock(panel).locked():
            raise ValueError("Het paneel moet bereikbaar en vrij zijn en oudere Button+ Studio-firmware gebruiken.")
        self.updates.reserve()
        try:
            firmware = await self.packages.download(config, asset)
            async with self.config_lock:
                current = self.config()
                if (current.get("token") != config.get("token")
                        or automatic and panel not in current.get("pending", [])):
                    raise ValueError("De firmware-instellingen zijn gewijzigd. Controleer opnieuw op updates.")
                if not self.eligible(panel, asset) or self.studio.transport.lock(panel).locked():
                    raise ValueError("Er loopt al een paneelbewerking of het paneel is niet meer bereikbaar.")
                if automatic:
                    await self.remove_pending(panel)
                job = self.updates.begin(panel, version=asset["version"], automatic=automatic)
                self.studio.spawn(self.updates.run(job, firmware))
                return {"operationId":job["operationId"]}
        finally:
            if not self.last or self.last["status"] != "running":
                self.updates.release()

    def manual_status(self, operation):
        """Return the existing upload or installation status response."""
        return self.updates.manual_status(operation)

    def receive_upload(self, body):
        """Forward a manual package chunk to the current firmware operation."""
        return self.updates.receive_upload(body)

    async def start_upload(self, operation):
        """Start the update for the staged manual package."""
        return await self.updates.start_upload(operation)

    async def upgrade_request(self, body):
        """Handle bundled firmware upgrades and acknowledge receipts from older clients."""
        action, panel = body.get("action"), body.get("panelId")
        if action == "upgrade-status":
            if not self.last or self.last["operationId"] != body.get("operationId"):
                raise ValueError("De firmwarebewerking is niet gevonden.")
            return self.last.copy()
        if action not in ("upgrade-plan", "upgrade-backup", "upgrade-start"):
            raise ValueError("Onbekende firmwarebewerking.")
        if not isinstance(panel, str) or not self.studio.transport.record(panel):
            raise ValueError("Koppel eerst een fysiek paneel.")
        async with self.config_lock:
            if self.installing or self.studio.transport.lock(panel).locked():
                raise ValueError("Er loopt al een paneelbewerking.")
            diagnostics = (await self.studio.transport.hardware_report(panel))["diagnostics"]
            record = self.studio.transport.record(panel)
            if str(diagnostics.get("mac", "")).replace(":", "").lower() != str(record.get("mac", "")).replace(":", "").lower():
                raise ValueError("De MAC-identiteit van het gekoppelde paneel is gewijzigd.")
            plan = upgrade_plan(diagnostics)
            if action == "upgrade-plan":
                return plan
            if action == "upgrade-backup":
                digest = body.get("sha256")
                if plan["mac"] != body.get("mac") or not isinstance(digest, str) or not BACKUP_DIGEST.fullmatch(digest):
                    raise ValueError("De leveranciersback-up hoort niet bij het gekoppelde paneel.")
                return plan
            if not plan["available"]:
                raise ValueError("De meegeleverde firmware is al geïnstalleerd.")
            if self.installing:
                raise ValueError("Er loopt al een paneelbewerking.")
            self.updates.reserve()
            try:
                firmware = await self.studio.hass.async_add_executor_job(upgrade_package, UPGRADE_BUILD)
                transition = await self.packages.transition(plan)
                job = self.updates.begin(panel, version=plan["version"])
                self.studio.spawn(self.updates.run(job, firmware, upgrade=(plan, transition)))
            except BaseException:
                self.updates.release()
                raise
            return {"started":True, **job}

    async def request(self, body):
        """Handle the existing release and upgrade request contracts."""
        action = body.get("action")
        if isinstance(action, str) and action.startswith("upgrade-"):
            return await self.upgrade_request(body)
        panel = body.get("panelId")
        if not isinstance(panel, str):
            panel = ""
        async with self.config_lock:
            config = self.config()
            if action == "configure":
                token = body.get("token")
                if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9_]{20,255}", token):
                    raise ValueError("Ongeldig GitHub-toegangstoken.")
                if token != config.get("token"):
                    config = {**config, "token":token}
                    await self.packages.check(config, force=True)
                    await self.save(config)
            elif action == "disconnect":
                config = {"appVersion":config.get("appVersion"), "automatic":[], "pending":[], "target":None}
                self.packages.clear_cache()
                await self.save(config)
            elif action == "automatic":
                enabled = body.get("automatic")
                if not config.get("token") or type(enabled) is not bool or not self.studio.transport.record(panel):
                    raise ValueError("Kies een fysiek paneel en configureer eerst GitHub-toegang.")
                automatic = set(config.get("automatic", []))
                (automatic.add if enabled else automatic.discard)(panel)
                pending = config.get("pending", []) if enabled else [item for item in config.get("pending", []) if item != panel]
                config = {**config, "automatic":sorted(automatic), "pending":pending,
                          "target":config.get("target") if pending else None}
                await self.save(config)
            elif action not in ("state", "check", "install"):
                raise ValueError("Onbekende firmwarebewerking.")
        if action == "install":
            asset = await self.packages.check(config)
            if not asset or body.get("version") != asset["version"] or body.get("assetId") != asset["id"]:
                raise ValueError("De aangeboden versie is gewijzigd. Controleer opnieuw.")
            return await self.install(panel, config, asset)
        result = {"configured":bool(config.get("token")), "bundled":f"0.3.{UPGRADE_BUILD}",
                  "installed":self.installed(panel), "paired":bool(self.studio.transport.record(panel)),
                  "automatic":panel in config.get("automatic", []), "pending":panel in config.get("pending", [])}
        if self.last and self.last["panelId"] == panel:
            result["last"] = dict(self.last)
        try:
            asset = await self.packages.check(config, force=action == "check")
            result["latest"] = asset["version"] if asset else None
            result["assetId"] = asset["id"] if asset else None
            result["installable"] = bool(asset and self.eligible(panel, asset) and not self.installing)
            if result["pending"] and self.background_error:
                result["error"] = self.background_error
        except ValueError as error:
            result["error"] = str(error)
        return result

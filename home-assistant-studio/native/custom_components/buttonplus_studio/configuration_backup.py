"""Export and restore the existing Home Assistant Studio backup format."""
from copy import deepcopy
from datetime import datetime, timezone
import re

from . import panel_workspace
from .design_snapshot import compact, panel_archive_state
from .designs import remove_retired_page_group_data
from .firmware_packages import build
from .template_names import normalize_template_names
from .values import temperature_offset, valid_temperature_offset
from .weather import place

STUDIO_DATE_FIELDS = {"timeZone", "langCode", "timeFormat", "weekdayFormat", "dateFormat", "monthFormat",
                      "yearFormat", "clockSource", "ntpServer"}


class ConfigurationBackups:
    """Own export, preview and transactional restore for the native integration."""

    def __init__(self, studio, version):
        """Use the installed Studio version in the existing export envelope."""
        self.studio = studio
        self.version = version

    def export(self, *, previous=False):
        """Return the requested current or pre-import backup."""
        if previous:
            snapshot = self.studio.data.get("beforeConfigurationImport")
            if not snapshot:
                raise ValueError("Er is nog geen reservekopie van vóór een import.")
            return snapshot
        return self._export_current()

    async def preview(self, backup):
        """Validate a backup and return its existing preview without writing it."""
        _, _, _, summary = await self._prepare(backup)
        return summary

    async def restore(self, body):
        """Restore a validated backup, saving the previous contents before returning."""
        data = self.studio.data
        async with self.studio.edit:
            self.studio.designs.check(body)

            def busy():
                """Check whether placement or firmware work blocks a restore."""
                return (self.studio.placement.has_running()
                        or getattr(self.studio.firmware, "installing", False)
                        or (getattr(self.studio.firmware, "last", None) or {}).get("status") == "running")

            if busy():
                raise ValueError("Wacht tot de paneelbewerking klaar is.")
            before_icons = data["icons"]
            state, icons, settings, summary = await self._prepare(body.get("backup"))
            self.studio.designs.check(body)
            if busy() or data["icons"] is not before_icons:
                raise ValueError("Wacht tot de paneelbewerking klaar is.")
            before = self._export_current()
            fields = ("state", "icons", "revision", "settings", "weatherPlaces", "logEnabled",
                      "beforeConfigurationImport")
            old = {key: data[key] for key in fields if key in data}
            offsets = {}
            data.update(state=state, icons=icons, revision=data["revision"] + 1,
                        beforeConfigurationImport=before)
            if settings is not None:
                for key, offset in settings.pop("temperatureOffsets").items():
                    record = data["panels"].get(key)
                    if record is not None:
                        offsets[key] = record.get("temperatureOffset")
                        record["temperatureOffset"] = offset
                data.update(settings)
            try:
                await self.studio.save()
            except BaseException:
                for key in ("settings", "weatherPlaces", "logEnabled", "beforeConfigurationImport"):
                    if key not in old:
                        data.pop(key, None)
                data.update(old)
                for key, offset in offsets.items():
                    record = data["panels"][key]
                    if offset is None:
                        record.pop("temperatureOffset", None)
                    else:
                        record["temperatureOffset"] = offset
                raise
            if settings is not None:
                for key in data["panels"]:
                    self.studio.queue_values(key)
            return {**self.studio.bootstrap(), "summary": summary}

    def _export_current(self):
        """Export the current Studio settings and designs in the existing HA backup format."""
        state = deepcopy(self.studio.data["state"])
        for panel in state["panels"]:
            record = self.studio.data["panels"].get(panel["id"])
            if record and build(record.get("firmware")) > build(panel.get("backupFirmware")):
                panel["backupFirmware"] = record["firmware"]
        return {"format": "buttonplus-native-ha", "version": 1, "appVersion": self.version,
                "exportedAt": datetime.now(timezone.utc).isoformat(),
                "state": state, "customIcons": deepcopy(self.studio.data["icons"]),
                "settings": {"dateTime": deepcopy(self.studio.data.get("settings", {})),
                             "weatherPlaces": deepcopy(self.studio.data.get("weatherPlaces", [])),
                             "logEnabled": self.studio.data.get("logEnabled", False),
                             "temperatureOffsets": {key: temperature_offset(record)
                                                    for key, record in self.studio.data["panels"].items()}}}


    @staticmethod
    def check_firmware(panel, firmware):
        """Protect a saved panel design from being placed on unsupported firmware."""
        required = panel.get("backupFirmware")
        if "backupFirmware" not in panel:
            return
        if not isinstance(required, str) or not re.fullmatch(r"0\.3\.[1-9][0-9]{0,5}", required):
            raise ValueError("De firmwareversie in de configuratieback-up wordt niet ondersteund.")
        if not isinstance(firmware, str) or not re.fullmatch(r"0\.3\.[1-9][0-9]{0,5}", firmware):
            raise ValueError(f'De firmwareversie van “{panel["name"]}” kon niet worden gecontroleerd. Maak het paneel bereikbaar en probeer opnieuw.')
        if build(firmware) < build(required):
            raise ValueError(f'“{panel["name"]}” draait {firmware}. Deze configuratieback-up vereist firmware {required} of nieuwer.')


    async def _prepare(self, backup):
        """Validate and project a backup against the current Home Assistant installation."""
        if not isinstance(backup, dict) or backup.get("format") != "buttonplus-native-ha" or backup.get("version") != 1:
            raise ValueError("Kies een Button+ Studio-back-up uit Home Assistant.")
        state = deepcopy(backup.get("state"))
        collections = ("screens", "modules", "panels", "palette")
        if (not isinstance(state, dict) or state.get("version") != 1 or len(compact(state)) > 4 * 1024 * 1024
                or any(not isinstance(state.get(key), list) or not all(isinstance(item, dict) for item in state[key]) for key in collections)
                or any(not isinstance(panel.get("id"), str) or not isinstance(panel.get("name"), str)
                       or type(panel.get("homeReturnSeconds", 0)) is not int
                       or not 0 <= panel.get("homeReturnSeconds", 0) <= 86400 for panel in state["panels"])):
            raise ValueError("Ongeldig Button+ Studio-ontwerp.")
        targets = {item["id"]: item for item in self.studio.data["state"]["panels"]}
        restored_ids = {item["id"] for item in state["panels"]}
        if (len(restored_ids) != len(state["panels"])
                or any(item["id"] not in targets or bool(item.get("demo")) != bool(targets[item["id"]].get("demo"))
                       for item in state["panels"])):
            raise ValueError("Koppel de panelen uit deze reservekopie eerst aan Home Assistant.")
        preserved = [item for key, item in targets.items() if key not in restored_ids]
        for panel in preserved:
            archived = panel_archive_state(self.studio.data["state"], panel)
            for field in panel_workspace.LIBRARY:
                if field in archived:
                    incoming = state.setdefault(field, [])
                    existing = {item["id"] for item in incoming}
                    incoming.extend(deepcopy(item) for item in archived[field] if item["id"] not in existing)
        settings = self._backup_settings(backup.get("settings"), restored_ids)
        icons = self.studio.custom_icons.merge_backup(backup.get("customIcons", []))
        checks, unrecorded = [], False
        for panel in state["panels"]:
            if panel.get("demo"):
                continue
            if "backupFirmware" not in panel:
                unrecorded = True
                continue
            try:
                firmware = await self.studio.transport.firmware_version(panel["id"])
            except (OSError, TimeoutError, ValueError):
                firmware = None
            self.check_firmware(panel, firmware)
            checks.append({"name": panel["name"], "required": panel["backupFirmware"], "current": firmware})
        state["panels"].extend(deepcopy(preserved))
        normalize_template_names(state)
        remove_retired_page_group_data(state)
        return state, icons, settings, {
            "formatVersion": 1, "appVersion": backup.get("appVersion", "Home Assistant"),
            "exportedAt": backup.get("exportedAt"), "firmwareChecks": checks, "firmwareUnrecorded": unrecorded,
            "panels": [item["name"] for item in state["panels"]], "preservedPanels": [item["name"] for item in preserved],
            "screens": len(state["screens"]), "modules": len(state["modules"]), "colors": len(state["palette"]),
            "includesAppSettings": settings is not None,
        }


    def _backup_settings(self, raw, restored_ids):
        """Validate and normalize optional Home Assistant-specific backup settings."""
        if raw is None:
            return None
        if not isinstance(raw, dict):
            raise ValueError("De Studio-instellingen in de reservekopie zijn ongeldig.")
        date, weather = raw.get("dateTime"), raw.get("weatherPlaces")
        logs, offsets = raw.get("logEnabled"), raw.get("temperatureOffsets")
        if (not isinstance(date, dict) or set(date) - STUDIO_DATE_FIELDS
                or any(not isinstance(value, str) or len(value) > 100 for value in date.values())
                or not isinstance(weather, list) or len(weather) > 8
                or any(not isinstance(location, dict) for location in weather)
                or type(logs) is not bool or not isinstance(offsets, dict) or offsets.keys() - restored_ids
                or any(not valid_temperature_offset(value) for value in offsets.values())):
            raise ValueError("De Studio-instellingen in de reservekopie zijn ongeldig.")
        return {"settings": deepcopy(date), "weatherPlaces": [place(item, item.get("provider", "open-meteo"))
                                                                for item in weather],
                "logEnabled": logs, "temperatureOffsets": offsets}

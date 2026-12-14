"""Opt-in, bounded Studio operation log for Home Assistant."""

from collections import deque
from datetime import datetime, timezone

from homeassistant.helpers.storage import Store

OPERATIONS = {
    "/desktop/pair": "panel-pair",
    "/studio/panel-transport": "panel-connection",
    "/studio/deploy/start": "placement-start",
    "/studio/backup/import": "restore-backup",
    "/studio/firmware/start": "firmware-start",
    "/studio/firmware/releases": "firmware-management",
}
MENU_GROUPS = {"nav", "configuration-section", "action"}
MENU_CHOICES = {"panels", "library", "config", "info", "manage", "firmware", "mqtt", "connections",
                "open-panel", "renderer-error", "renderer-rejection", "check-panels"}


class StudioDiagnostics:
    def __init__(self, hass, enabled, version):
        self.store = Store(hass, 1, "buttonplus_studio.diagnostics", private=True, atomic_writes=True)
        self.enabled = enabled
        self.version = version
        self.events = deque(maxlen=200)

    async def start(self):
        self.events.extend(await self.store.async_load() or [])
        self.record("studio-start")

    def record(self, event, **fields):
        if self.enabled():
            self.events.append({"at": datetime.now(timezone.utc).isoformat(), "event": event, **fields})
            self.store.async_delay_save(lambda: list(self.events), 5)

    async def request(self, body):
        action = body.get("action")
        if action == "menu":
            if body.get("group") in MENU_GROUPS and body.get("choice") in MENU_CHOICES:
                self.record("editor", group=body["group"], choice=body["choice"])
            return {}
        if action == "reset":
            self.events.clear()
            await self.store.async_save([])
            return {}
        if action in ("summary", "download"):
            return {"format": "buttonplus-studio-diagnostics", "version": 1, "appVersion": self.version,
                    "enabled": self.enabled(), "count": len(self.events), "latest": list(reversed(self.events))}
        raise ValueError("Onbekende diagnosebewerking.")

    async def close(self):
        await self.store.async_save(list(self.events))

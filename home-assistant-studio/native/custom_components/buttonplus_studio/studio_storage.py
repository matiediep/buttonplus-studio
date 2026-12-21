"""Home Assistant's durable Studio state and version references."""
import asyncio
from copy import deepcopy
import json
from pathlib import Path

from .design_versions import DesignVersions


class StudioStorage:
    """Serialize writes to the existing HA Store and its referenced design files."""

    def __init__(self, hass, store):
        """Use the existing storage key, schema, and sidecar location."""
        self.hass = hass
        self.store = store
        self.versions = DesignVersions(store.path)
        self.lock = asyncio.Lock()

    async def load(self):
        """Expand the existing references or load the bundled default design."""
        stored = await self.store.async_load()
        if stored:
            return await self.hass.async_add_executor_job(self.versions.load, stored)
        seed = Path(__file__).parent / "www" / "seed.json"

        def read_seed():
            """Read the default design off the Home Assistant event loop."""
            return json.loads(seed.read_text())

        state = await self.hass.async_add_executor_job(read_seed)
        return {"independentPagesV1": True, "state": state, "panels": {}, "applied": {}, "icons": [], "revision": 1, "settings": {}}

    async def save(self, data):
        """Persist the index before collecting obsolete design versions."""
        async with self.lock:
            encoded = await self.hass.async_add_executor_job(self.versions.prepare, deepcopy(data))
            await self.store.async_save(encoded)
            await self.hass.async_add_executor_job(self.versions.collect, encoded)

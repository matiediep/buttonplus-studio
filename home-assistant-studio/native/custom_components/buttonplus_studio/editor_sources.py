"""Project native Home Assistant sources for the existing Studio editor routes."""
from . import media_favorites
from .catalogue import numeric
from .energy_prices import PRICE_DEVICE, is_price_source
from .source_actions import targets
from .weather import PROVIDERS
from .weather_history import is_history_source


class EditorSources:
    """Compose the source picker, starter catalogue and selective preview."""

    def __init__(self, studio):
        """Use the native catalogue and existing per-feature source readers."""
        self.studio = studio

    def metadata(self):
        """Return the shared catalogue flags without building a panel overview."""
        return {"homey": False, "nativeHomeAssistant": True, "selectiveLive": True, "deviceChoices": True,
                "weatherProviders": list(PROVIDERS), "devices": [], "flows": [], "zones": [],
                **self.studio.incidents.catalogue()}

    def entities(self):
        """Return the existing flat entity list for legacy HA source clients."""
        return [{
            "id":item.entity_id,"name":item.name,"actions":targets(item.entity_id),
            "type":"number" if numeric(item.state) is not None else "text",
        } for item in sorted(self.studio.hass.states.async_all(),key=lambda state:state.name.casefold())]

    def starter_catalogue(self):
        """Return the catalogue and native energy suggestions for starter layouts."""
        catalog = self.studio.devices.catalogue()
        return {**catalog, **self.studio.energy_sources.starter_suggestions(catalog["devices"])}

    async def catalogue(self):
        """Return selectable sources with the existing media and weather additions."""
        catalog = self.studio.devices.catalogue()
        devices = catalog["devices"]
        self.studio.devices.add_picker_filters(devices)
        await self._media_choices(devices)
        grid = self.studio.energy_sources.grid_power_sources(devices, self.studio.energy_sources.entries())
        return {**self.metadata(), **catalog, "gridPower": grid,
                "devices": [*devices, *self.studio.waste.catalogue(), *await self.studio.weather.devices()]}

    async def device_choices(self, kind):
        """Read only matching entity metadata, without weather fetches or unrelated media calls."""
        if kind == "camera":
            from .camera_images import camera_devices
            return {"devices": camera_devices(self.studio.devices)}
        if kind == "waste":
            return {"devices": self.studio.waste.catalogue()}
        if kind == "charger":
            return {"devices": []}
        if kind in ("switch", "numeric"):
            actions = self.studio.devices.action_devices(kind)
            self.studio.devices.add_picker_filters(actions["devices"])
            return actions
        if kind not in ("car", "heat", "cover", "lamp", "list", "media", "artwork"):
            raise ValueError("Invalid device choice")
        devices = self.studio.devices.page_devices(kind)
        if kind == "media":
            await self._media_choices(devices)
        return {"devices": devices}

    async def _media_choices(self, devices):
        """Attach favorites and groups to the same player entities as the full catalogue."""
        entities_by_device = [
            [cap["id"][len("state."):] for cap in device["capabilities"]
             if cap["id"].startswith("state.media_player.")]
            for device in devices
        ]
        entities = [entity for group in entities_by_device for entity in group]
        if entities:
            favorites = await media_favorites.catalogue(self.studio.hass, self.studio.devices.entities, entities)
            groups = self.studio.media_groups.catalogue()
            for device, device_entities in zip(devices, entities_by_device):
                if device_entities:
                    device["mediaFavorites"] = {entity: favorites[entity] for entity in device_entities}
                    device["mediaGroups"] = {entity: groups[entity] for entity in device_entities if entity in groups}
    async def live_catalogue(self):
        """Return the existing live catalogue with current weather devices."""
        return {**self.metadata(), "devices": await self.studio.weather.devices()}

    async def live_values(self, sources):
        """Return selected native, derived, media and weather values for the preview."""
        devices = self.studio.devices.live(sources)["devices"]
        media_sources = [source for source in sources if source.startswith("studio-media-group|")]
        if media_sources and (groups := self.studio.media_groups.preview_values(media_sources)):
            devices.append({"id": "studio-media-group", "capabilities": groups})
        devices.extend(self.studio.energy_sources.preview_devices(sources))
        if any(map(is_price_source, sources)) and (prices := await self.studio.energy_prices.readings(sources)):
            devices.append({"id": PRICE_DEVICE, "capabilities": list(prices.values())})
        if any(map(is_history_source, sources)):
            devices.extend(await self.studio.weather_history.catalogue(sources))
        return {"devices": [*devices, *await self.studio.waste.preview(sources), *await self.studio.weather.devices(sources)]}

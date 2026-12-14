"""Read playable favorites scoped to a registered media player."""
import asyncio
import logging
import unicodedata
from urllib.parse import unquote, urljoin, urlsplit

from homeassistant.components.media_player import DATA_COMPONENT

from . import bluos_favorites

LOGGER = logging.getLogger(__name__)
MAX_FAVORITES = 128
FAVORITE_EVENT = 64
SONOS_CATEGORIES = {
    "object.item.audioItem.audioBroadcast": "stations",
    "object.container.playlistContainer": "playlists",
    "object.container.album.musicAlbum": "albums",
}
CATEGORIES = frozenset(SONOS_CATEGORIES.values())


def clean(items):
    result = {}
    for item in items:
        identifier, name = item.get("id"), item.get("name")
        if isinstance(identifier, str) and 0 < len(identifier) <= 400 and isinstance(name, str) and name.strip():
            result.setdefault(identifier, {"id": identifier, "name": name.strip()[:120],
                                           **({"image": item["image"]} if item.get("image") else {}),
                                           **({"category": item["category"]}
                                              if isinstance(item.get("category"), str)
                                              and item["category"] in CATEGORIES else {})})
    return list(result.values())[:MAX_FAVORITES]


def sonos_artwork(base, thumbnail):
    if not thumbnail:
        return None
    url = urlsplit(urljoin(base, thumbnail))
    if url.scheme == "http" and url.netloc == "o.scdn.co":
        url = url._replace(scheme="https")
    return url.geturl()


def registered_player(hass, registry, entity):
    entry = registry.async_get(entity)
    component = hass.data.get(DATA_COMPONENT)
    player = component.get_entity(entity) if component and entry and not entry.disabled_by else None
    return entry, player if player and player.available else None


def bluos_origin(player):
    client = getattr(getattr(player, "coordinator", None), "player", None)
    return str(getattr(client, "base_url", "")).rstrip("/")


def bluos_presets(player):
    return getattr(getattr(player.coordinator, "data", None), "presets", []) or []


async def list_for(hass, registry, entity_id, shared_task=None):
    entry, player = registered_player(hass, registry, entity_id)
    if not player:
        return []
    if entry.platform == "bluesound":
        base = bluos_origin(player)

        async def read_library():
            try:
                return await bluos_favorites.read_library(hass, base) if base else []
            except Exception as error:
                LOGGER.debug("Could not read BluOS saved collections: %s", error)
                return []

        shared, library = await asyncio.gather(
            shared_tunein(hass, [base]) if shared_task is None else asyncio.shield(shared_task),
            read_library(),
        )
        # Preserve presets scoped to the selected BluOS player.
        rows = list(shared)
        types = {item["play_path"]: item["category"] for item in [*shared, *library]}
        for item in bluos_presets(player):
            source = getattr(item, "url", None)
            rows.append({"id": str(item.id), "name": item.name,
                         "category": types.get(source) or bluos_favorites.category_for(getattr(item, "type", None), source),
                         "image": urljoin(base, item.image) if getattr(item, "image", None) else None})
        return clean([*rows, *library])
    if entry.platform == "sonos":
        root = await player.async_browse_media("favorites", "")
        folders = [item for item in root.children or [] if item.media_content_type == "favorites_folder"]
        children = await asyncio.gather(*(player.async_browse_media(item.media_content_type, item.media_content_id)
                                          for item in folders))
        groups = [(SONOS_CATEGORIES.get(folder.media_content_id), response.children or [])
                  for folder, response in zip(folders, children, strict=True)]
        groups.append((None, root.children or []))
        address = getattr(getattr(getattr(player, "speaker", None), "soco", None), "ip_address", None)
        base = f"http://{address}:1400" if address else ""
        return clean({"id": item.media_content_id, "name": item.title,
                      "image": sonos_artwork(base, item.thumbnail), "category": category}
                     for category, items in groups for item in items
                     if item.can_play and item.media_content_type == "favorite_item_id")
    return []


async def shared_tunein(hass, origins):
    for base in dict.fromkeys(filter(None, origins)):
        try:
            rows = await bluos_favorites.read(hass, base)
            if rows:
                return rows
        except Exception as error:
            LOGGER.debug("Could not read shared BluOS TuneIn favorites: %s", error)
    return []


async def catalogue(hass, registry, entities):
    entities = list(dict.fromkeys(entities))
    origins = []
    for entity in entities:
        entry, player = registered_player(hass, registry, entity)
        if player and entry.platform == "bluesound":
            origins.append(bluos_origin(player))

    async def read_shared():
        try:
            async with asyncio.timeout(5):
                return await shared_tunein(hass, origins)
        except TimeoutError:
            return []

    shared = asyncio.create_task(read_shared())
    async def read(entity):
        try:
            async with asyncio.timeout(6):
                entry, player = registered_player(hass, registry, entity)
                if entry and entry.platform == "sonos":
                    return entity, {"items": await list_for(hass, registry, entity)} if player else None
                rows = shared if entry and entry.platform == "bluesound" else None
                items = await list_for(hass, registry, entity, rows)
                return entity, {"items": items} if entry and entry.platform == "bluesound" and player else items
        except Exception as error:
            LOGGER.debug("Could not list media favorites for %s: %s", entity, error)
            return entity, None
    return dict(await asyncio.gather(*(read(entity) for entity in entities)))


async def play(hass, registry, entity, encoded_id):
    identifier = unquote(encoded_id)
    entry, player = registered_player(hass, registry, entity)
    if player and entry.platform == "bluesound" and identifier.startswith(("tunein:", "bluos:")):
        await bluos_favorites.play(hass, bluos_origin(player), identifier)
        return
    if player and entry.platform == "bluesound":
        if any(str(item.id) == identifier for item in bluos_presets(player)):
            await player.coordinator.player.load_preset(int(identifier))
            return
        raise ValueError("Deze favoriet is niet meer beschikbaar.")
    favorite = next((item for item in await list_for(hass, registry, entity) if item["id"] == identifier), None)
    if favorite is None:
        raise ValueError("Deze favoriet is niet meer beschikbaar.")
    if entry.platform == "sonos":
        await hass.services.async_call("media_player", "play_media", {
            "entity_id": entity, "media_content_type": "favorite_item_id", "media_content_id": identifier,
        }, blocking=True)


async def play_group(hass, registry, member, coordinator, encoded_id):
    """Play a member's favorite through the group's coordinator."""
    entry, player = registered_player(hass, registry, member)
    if member == coordinator or not entry or entry.platform != "bluesound":
        return await play(hass, registry, coordinator, encoded_id)
    _, master = registered_player(hass, registry, coordinator)
    if not player or not master:
        raise ValueError("De hoofdspeler van deze groep is niet beschikbaar.")
    identifier = unquote(encoded_id)
    source, target = bluos_origin(player), bluos_origin(master)
    if identifier.startswith(("tunein:", "bluos:")):
        reader = bluos_favorites.read if identifier.startswith("tunein:") else bluos_favorites.read_library
        rows = await reader(hass, source)
        path = next((row["play_path"] for row in rows if row["id"] == identifier), None)
        return await bluos_favorites.play_path(hass, target, path)
    preset = next((item for item in bluos_presets(player) if str(item.id) == identifier), None)
    if not preset:
        raise ValueError("Deze favoriet is niet meer beschikbaar.")
    path = getattr(preset, "url", None)
    presets = bluos_presets(master)
    matching = next((item for item in presets if path and getattr(item, "url", None) == path), None)
    if not matching:
        def key(name):
            """Compare favorite labels in the same form used by the Studio compiler."""
            return " ".join(unicodedata.normalize("NFKC", name).lower().split())
        matching = next((item for item in presets if key(item.name) == key(preset.name)), None)
    if matching:
        return await master.coordinator.player.load_preset(int(matching.id))
    return await bluos_favorites.play_path(hass, target, path)

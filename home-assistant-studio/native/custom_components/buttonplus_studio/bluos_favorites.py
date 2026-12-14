"""Read and play saved collections through a registered BluOS player."""
import asyncio
import re
from hashlib import sha256
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit
from xml.etree import ElementTree

from aiohttp import ClientTimeout
from homeassistant.helpers.aiohttp_client import async_get_clientsession

TIMEOUT = ClientTimeout(total=3)
BROWSE_TIMEOUT = ClientTimeout(total=1.2)
MAX_XML_BYTES = 262144


async def xml(hass, target, timeout=TIMEOUT):
    session = async_get_clientsession(hass)
    async with session.get(target, allow_redirects=False, timeout=timeout) as response:
        if response.status != 200:
            raise ValueError("BluOS kon de muzieklijst niet openen.")
        chunks = bytearray()
        async for chunk in response.content.iter_chunked(8192):
            chunks.extend(chunk)
            if len(chunks) > MAX_XML_BYTES:
                raise ValueError("Het BluOS-antwoord is te groot.")
    return ElementTree.fromstring(chunks)


def items(root):
    for child in root:
        if child.tag == "category":
            yield from items(child)
        elif child.tag == "item":
            yield child


async def set_volume(hass, origin, level, grouped):
    """Sets the exact BluOS volume scope so the player's default cannot broaden it."""
    query = urlencode({"level": level, "tell_slaves": int(grouped)})
    result = await xml(hass, f"{origin}/Volume?{query}")
    if result.tag != "volume":
        raise ValueError("BluOS heeft de volumeaanpassing niet bevestigd.")


async def browse(hass, origin, key, timeout=TIMEOUT):
    query = "?" + urlencode({"key": key}) if key else ""
    root = await xml(hass, origin + "/Browse" + query, timeout)
    if root.tag != "browse":
        raise ValueError("BluOS gaf geen muzieklijst terug.")
    return root


def artwork(origin, image):
    if image:
        try:
            url = urlsplit(urljoin(origin, image))
        except ValueError:
            return None
        if url.scheme in {"http", "https"} and not url.username and not url.password:
            return url.geturl()
    return None


async def read(hass, origin):
    menu = await browse(hass, origin, "TuneIn:")
    key = next((item.get("browseKey") for item in items(menu)
                if item.get("browseKey", "").startswith("TuneIn:")
                and ("url=presets" in item.get("browseKey", "")
                     or item.get("text", "").casefold() in {"favorites", "favourites"})), None)
    if key is None:
        return []
    favorites = []
    for item in items(await browse(hass, origin, key)):
        name, path = item.get("text", "").strip(), item.get("playURL", "")
        if not name or not path.startswith("/Play?") or any(char in path for char in "\r\n#"):
            continue
        stream = parse_qs(urlsplit(path).query).get("url", [""])[0]
        if not stream:
            continue
        favorites.append({"id": "tunein:" + sha256(stream.encode()).hexdigest(),
                          "name": name, "play_path": path, "category": "stations",
                          "image": artwork(origin, item.get("image"))})
    return favorites


CATEGORIES = {"station": "stations", "radio": "stations", "playlist": "playlists", "album": "albums"}


def category_for(kind, source):
    if kind in CATEGORIES:
        return CATEGORIES[kind]
    if not source:
        return None
    path, _, parameters = source.partition("?")
    query = parse_qs(parameters) if path.startswith("/") else {}
    if "playlistid" in query or (path == "/Load" and "name" in query and query.get("service") == ["BluOS"]):
        return "playlists"
    if "albumid" in query:
        return "albums"
    context = query.get("url", [""])[0] if path == "/Play" else source
    if re.match(r"^(tunein|airable|radioparadise):", context, re.I):
        return "stations"
    if spotify := re.match(r"^spotify:(playlist|album):", context, re.I):
        return CATEGORIES[spotify[1].lower()]
    return None


def playable_path(path):
    if not re.fullmatch(r"/(?:Play|Load|Add)\?[^\r\n#]+", path):
        return False
    return not path.startswith("/Add?") or parse_qs(path[5:]).get("playnow") == ["1"]


def favorite_folder(item):
    key = item.get("browseKey", "")
    return key and (re.match(r"^(?:my )?favou?rites?(?:\s|$)", item.get("text", ""), re.I)
                    or re.search(r"[?&](?:category|mode)=favou?rites?(?:&|$)", key, re.I))


async def read_library(hass, origin):
    async def browse_saved(key):
        return await browse(hass, origin, key, BROWSE_TIMEOUT)

    async def read_source(key):
        menu = await browse_saved(key)
        if key in {"BluOS:", "playlists"}:
            return list(items(menu))
        folders = [item.get("browseKey") for item in items(menu) if favorite_folder(item)][:8]
        lists = await asyncio.gather(*(browse_saved(folder) for folder in folders), return_exceptions=True)
        return [item for result in lists if isinstance(result, ElementTree.Element) for item in items(result)]

    root = await browse_saved("")
    sources = dict.fromkeys(item.get("browseKey", "") for item in items(root))
    sources = [key for key in sources if key != "TuneIn:" and
               (key == "playlists" or re.fullmatch(r"[a-z][a-z0-9_-]*:", key, re.I))][:16]
    lists = await asyncio.gather(*(read_source(key) for key in sources), return_exceptions=True)
    favorites = []
    for item in (item for rows in lists if isinstance(rows, list) for item in rows):
        name, path = item.get("text", "").strip(), item.get("playURL", "")
        category = category_for(item.get("type"), path)
        if name and category and playable_path(path):
            key = item.get("browseKey") or path
            favorites.append({"id": "bluos:" + sha256(key.encode()).hexdigest(), "name": name,
                              "play_path": path, "category": category,
                              "image": artwork(origin, item.get("image"))})
    return favorites


async def play_path(hass, origin, path):
    """Play a provider-supplied path on the current group coordinator."""
    if isinstance(path, str) and not re.search(r"[\x00-\x1f\x7f]", path) and re.match(
            r"^(?:tunein|airable|radioparadise|spotify:(?:playlist|album)|https?):", path, re.I):
        path = "/Play?" + urlencode({"url": path})
    if not playable_path(path):
        raise ValueError("Deze favoriet is niet beschikbaar op de hoofdspeler.")
    result = await xml(hass, origin + path)
    if result.tag.rsplit("}", 1)[-1].lower() == "error":
        raise ValueError("BluOS kon de favoriet niet afspelen.")


async def play(hass, origin, identifier):
    rows = await (read_library(hass, origin) if identifier.startswith("bluos:") else read(hass, origin))
    favorite = next((item for item in rows if item["id"] == identifier), None)
    if favorite is None:
        raise ValueError("Deze BluOS-favoriet is niet meer beschikbaar.")
    await play_path(hass, origin, favorite["play_path"])

"""Transient media rasters for confirmed Button+ layouts."""
import asyncio
from hashlib import sha256
from io import BytesIO
from ipaddress import ip_address
from socket import AF_INET
from math import sqrt
from struct import pack
from time import monotonic, time_ns
from urllib.parse import urljoin, urlsplit

from aiohttp import ClientTimeout


def raster(data, boxes):
    """Resize once for all screens and emit native bottom-up RGB565 columns."""
    from PIL import Image, ImageOps

    with Image.open(BytesIO(data), formats=("PNG", "JPEG", "WEBP", "GIF")) as source:
        if max(source.size) > 2048:
            raise ValueError("Oversized artwork")
        source = ImageOps.exif_transpose(source)
        w, h = source.size
        scale = min(1, 320/w, 320/h, sqrt(76800/(w*h)),
                    max((min if mode == "fit" else max)(x/w, y/h) for x, y, mode in boxes))
        width, height = max(1, int(w*scale)), max(1, int(h*scale))
        image = source.convert("RGBA").resize((width, height), Image.Resampling.LANCZOS)
        rgb = Image.new("RGB", image.size)
        rgb.paste(image, mask=image.getchannel("A"))
        pixels = rgb.load()
        wire = bytearray()
        for x in range(width):
            for y in range(height-1, -1, -1):
                r, g, b = pixels[x, y]
                wire.extend(((r & 248) | g >> 5, ((g & 28) << 3) | b >> 3))
        return width, height, wire


def current(hass, entity, preference):
    """Read the registered player directly, bypassing the HA image proxy cache."""
    from homeassistant.helpers import entity_registry
    from .media_favorites import registered_player, bluos_origin

    if not entity.startswith("media_player."):
        return None, False
    entry, player = registered_player(hass, entity_registry.async_get(hass), entity)
    if not player or player.state not in ("playing", "buffering"):
        return None, bool(player and player.state == "paused")
    base = ""
    url = player.media_image_url
    if entry.platform == "bluesound":
        base = bluos_origin(player)
        status = getattr(getattr(player.coordinator, "data", None), "status", None)
        station = getattr(status, "station_image", None)
        if station and (not url or preference == "station"):
            url = station
    elif entry.platform == "sonos":
        host = getattr(getattr(getattr(player, "speaker", None), "soco", None), "ip_address", None)
        if host:
            base = f"http://{host}:1400"
    if not url or len(url) > 4096:
        return None, False
    parsed = urlsplit(urljoin(base, url))
    if not parsed.hostname or parsed.username or parsed.password:
        return None, False
    if (parsed.scheme, parsed.netloc) != (urlsplit(base).scheme, urlsplit(base).netloc):
        if parsed.scheme not in ("http", "https") or parsed.port not in (443, None):
            return None, False
        parsed = parsed._replace(scheme="https")
    return parsed.geturl(), False


async def download(hass, url, boxes):
    """Limit input before decoding and keep the raster off the HA event loop."""
    from homeassistant.helpers.aiohttp_client import async_get_clientsession

    parsed = urlsplit(url)
    headers = {"Cache-Control": "no-store"}
    options = {}
    if parsed.scheme == "https":
        # Pin the checked public address while retaining the original TLS identity.
        addresses = await asyncio.wait_for(hass.loop.getaddrinfo(parsed.hostname, 443, family=AF_INET), 3)
        address = addresses[0][4][0]
        if not ip_address(address).is_global or ip_address(address).is_multicast:
            raise ValueError("Invalid image host")
        headers["Host"] = parsed.hostname
        options["server_hostname"] = parsed.hostname
        url = parsed._replace(netloc=address).geturl()
    async with async_get_clientsession(hass).get(url, timeout=ClientTimeout(total=5),
            allow_redirects=False, headers=headers, **options) as response:
        if response.status != 200:
            raise ValueError("Artwork unavailable")
        data = bytearray()
        async for part in response.content.iter_chunked(16384):
            if len(data)+len(part) > 524288:
                raise ValueError("Oversized artwork")
            data.extend(part)
    return await hass.async_add_executor_job(raster, data, boxes)


def valid_binding(row):
    """Reject URLs, image data and unbounded sizing requests from shared controllers."""
    import re
    art = row.get("mediaArt")
    return (set(row) == {"source", "id", "mediaArt"} and row["id"] <= 255
            and re.fullmatch(r"[\w.:-]{1,128}\|state\.media_player\.[a-z0-9_]+", row["source"])
            and isinstance(art, dict) and set(art) == {"slot", "preference", "pause", "boxes"}
            and type(art["slot"]) is int and 1 <= art["slot"] <= 4 and type(art["pause"]) is bool
            and art["preference"] in ("auto", "cover", "station") and isinstance(art["boxes"], list)
            and 1 <= len(art["boxes"]) <= 32 and all(
                isinstance(box, list) and len(box) == 3 and type(box[0]) is int and type(box[1]) is int
                and 8 <= box[0] <= 320 and 8 <= box[1] <= 240 and box[2] in ("fit", "fill")
                for box in art["boxes"]))


def permitted(studio, panel, design, row):
    """Check the current peer, source and field before reading or transmitting."""
    links = studio.controller_links
    return (links.direct_input(panel) is design and studio.peers.has_peer(design["peer"])
            and links.allow_direct_binding(panel, design["peer"], row))


async def update(studio, panel, design, row, previous, *, live=False):
    """Refresh a single lease without holding pixel data between calls."""
    if live and not permitted(studio, panel, design, row):
        return None
    art = row["mediaArt"]
    entity = row["source"].partition("|state.")[2]
    url, paused = current(studio.hass, entity, art["preference"])
    digest = sha256(url.encode()).digest() if url else None
    if paused and art["pause"] and previous:
        digest = previous[0]
    pixels = b""
    if previous and previous[0] == digest:
        if not digest or monotonic()-previous[1] < 15:
            return previous
        stamp, width, height = previous[2:]
    else:
        stamp, width, height = time_ns()//1000, 0, 0
        if url:
            width, height, pixels = await download(studio.hass, url, art["boxes"])
            if current(studio.hass, entity, art["preference"])[0] != url:
                return None
    header = bytes.fromhex(design["token"])+pack("<QBBHH", stamp, art["slot"], row["id"], width, height)
    for offset in range(0, max(1, len(pixels)), 4075):
        async with studio.transport.lock(panel):
            if live:
                if not permitted(studio, panel, design, row):
                    return None
            elif studio.data["applied"].get(panel) is not design or studio.data["placements"].get(panel):
                return None
            payload = header+offset.to_bytes(3, "little")+pixels[offset:offset+4075]
            record = design if live else studio.transport.record(panel)
            await studio.transport.value_batch_locked(panel, record, payload, live=live, route="core/media/frame")
    return digest, monotonic(), stamp, width, height


async def observe(studio):
    """Serialise artwork conversion, forgetting retired bindings after each pass."""
    leases = {}
    while True:
        active = {}
        designs = [(panel, design, False) for panel, design in studio.data["applied"].items()]
        designs.extend((panel, design, True) for panel, design in studio.data.get("directLiveInputs", {}).items())
        for panel, design, live in designs:
            if not live and (not studio.transport.available(panel) or studio.data["placements"].get(panel)):
                continue
            for row in design.get("rows" if live else "values", ()):
                if not row.get("mediaArt") or row.get("peerId"):
                    continue
                key = panel, design.get("token"), row["id"], live
                try:
                    active[key] = await update(studio, panel, design, row, leases.get(key), live=live)
                except Exception:
                    # Optional images expire independently. Never log image URLs or bytes.
                    continue
        leases = active
        await asyncio.sleep(4)

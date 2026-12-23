"""Resolve RGB565 covers on demand or embed them for older panels."""
import asyncio
from base64 import b64encode
from io import BytesIO
from urllib.parse import urljoin, urlsplit

from homeassistant.helpers.aiohttp_client import async_get_clientsession

EDGE = 56
LARGE_EDGE = 80
MAX_BYTES = 512 * 1024
MAX_COVERS = 64


def encode_cover(data, edge=EDGE):
    from PIL import Image, ImageOps

    with Image.open(BytesIO(data), formats=("PNG", "JPEG", "WEBP", "GIF")) as source:
        if max(source.size) > 2048:
            return None
        source = ImageOps.exif_transpose(source)
        source = ImageOps.contain(source, (edge, edge), Image.Resampling.LANCZOS)
        rgb = Image.new("RGB", (edge, edge))
        rgba = source.convert("RGBA")
        rgb.paste(rgba, ((edge - rgba.width) // 2, (edge - rgba.height) // 2), rgba)
    pixels = rgb.load()
    wire = bytearray()
    # The regular panel image sampler expects columns, bottom-to-top, big-endian.
    for x in range(edge):
        for y in range(edge - 1, -1, -1):
            r, g, b = pixels[x, y]
            wire.extend(((r & 248) | g >> 5, ((g & 28) << 3) | b >> 3))
    return b64encode(wire).decode("ascii")


def cover_url(value):
    if not isinstance(value, str) or len(value) > 4096:
        return None
    try:
        url = urlsplit(value)
        if url.scheme in {"http", "https"} and url.hostname and not url.username and not url.password:
            return url.geturl()
    except ValueError:
        pass
    return None


async def prepare(hass, favorites, edge=EDGE):
    sources = {}
    for device, items in favorites.items():
        for item in (items.get("items") if isinstance(items, dict) else items) or []:
            if url := cover_url(item.get("image")):
                sources.setdefault(url, []).append((device, item["id"]))
    result = {"edge": edge, "images": [], "devices": {}}
    if not sources:
        return result
    session = async_get_clientsession(hass)

    async def download(url):
        try:
            async with asyncio.timeout(4):
                for redirects in range(3):
                    async with session.get(url, allow_redirects=False) as response:
                        if response.status in (301, 302, 303, 307, 308):
                            location = response.headers.get("location")
                            target = cover_url(urljoin(url, location)) if location else None
                            if not target or redirects == 2:
                                return None
                            if urlsplit(target).netloc != urlsplit(url).netloc and not target.startswith("https:"):
                                return None
                            url = target
                            continue
                        if response.status != 200 or (response.content_length or 0) > MAX_BYTES:
                            return None
                        data = bytearray()
                        async for chunk in response.content.iter_chunked(16384):
                            data.extend(chunk)
                            if len(data) > MAX_BYTES:
                                return None
                        break
                return await hass.async_add_executor_job(encode_cover, data, edge)
        except Exception:
            return None

    entries = list(sources.items())[:128]
    try:
        async with asyncio.timeout(28):
            for start in range(0, len(entries), 6):
                batch = entries[start:start + 6]
                covers = await asyncio.gather(*(download(url) for url, _refs in batch))
                for (_, refs), data in zip(batch, covers, strict=True):
                    if not data:
                        continue
                    index = len(result["images"])
                    result["images"].append(data)
                    for device, identifier in refs:
                        result["devices"].setdefault(device, {})[identifier] = index
                    if len(result["images"]) == MAX_COVERS:
                        return result
    except TimeoutError:
        pass
    return result


async def _send_cover(studio, panel, pending):
    """Fetch one placed favourite by ID from its registered player and upload unchanged RGB565."""
    from base64 import b64decode
    from struct import pack
    from . import media_favorites

    request = pending[0]
    design = studio.data["applied"].get(panel)

    def valid():
        """Reject responses superseded by navigation or placement."""
        return (design and not design.get("foreign") and design.get("token") == request[:4].hex()
                and studio.data["applied"].get(panel) is design and not studio.data["placements"].get(panel)
                and pending[1] is None)

    if not valid():
        return
    for entity, refs in design.get("favoriteArtwork", {}).items():
        if request[12] not in refs.values():
            continue
        result = await media_favorites.catalogue(studio.hass, studio.devices.entities, [entity])
        rows = result.get(entity) or []
        if isinstance(rows, dict):
            rows = rows["items"]
        if not valid():
            return
        item = next((row for row in rows if refs.get(row["id"]) == request[12] and cover_url(row.get("image"))), None)
        if not item:
            continue
        artwork = await prepare(studio.hass, {entity: [item]}, LARGE_EDGE)
        if not artwork["images"]:
            return
        pixels = b64decode(artwork["images"][0], validate=True)
        if len(pixels) != LARGE_EDGE * LARGE_EDGE * 2:
            return
        header = request[:12] + pack("<BBHH3x", 0, request[12], LARGE_EDGE, LARGE_EDGE)
        async with studio.transport.lock(panel):
            if valid():
                await studio.transport.upload_bulk(panel, "artwork", header + pixels, writer=studio.transport.record(panel))
        return


async def respond(studio, panel):
    """Serialize cover requests and skip obsolete selections while scrolling."""
    pending = studio.favorite_requests[panel]
    try:
        while pending[0]:
            try:
                await _send_cover(studio, panel, pending)
            except Exception:
                # The panel retries a visible image with a bounded backoff.
                pass
            pending[:] = [pending[1], None]
    finally:
        studio.favorite_requests.pop(panel, None)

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

from .firmware_packages import build
from .transport import DESIGN_MAX


def raster(data, boxes, *, alpha=False):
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
        if alpha:
            pixels = image.load()
        else:
            rgb = Image.new("RGB", image.size)
            rgb.paste(image, mask=image.getchannel("A"))
            pixels = rgb.load()
        wire = bytearray()
        for x in range(width):
            for y in range(height-1, -1, -1):
                r, g, b = pixels[x, y][:3]
                wire.extend(((r & 248) | g >> 5, ((g & 28) << 3) | b >> 3))
                if alpha:
                    wire.append(pixels[x, y][3])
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


async def preview(studio, body):
    """Read one registered player or camera for the editor without publishing a panel frame."""
    from base64 import b64encode
    import re
    source, preference = body.get("source"), body.get("preference")
    if not isinstance(source, str) or len(source) > 520:
        return {}
    if preference != "camera" and (not re.fullmatch(r"[\w.:-]{1,128}\|state\.media_player\.[a-z0-9_]{1,128}", source)
            or preference not in ("auto", "cover", "station")):
        return {}
    if getattr(studio, "_art_preview_busy", False):
        return {"retry": True}
    studio._art_preview_busy = True
    try:
        if preference == "camera":
            from .camera_images import snapshot
            if not (frame := await snapshot(studio, source)):
                return {}
            data = frame[2]
            key = sha256(data).hexdigest()
            if body.get("key") == key:
                return {"key": key}
            return {"key": key, "jpeg": b64encode(data).decode("ascii")}
        entity = source.split("|state.", 1)[1]
        url, paused = current(studio.hass, entity, preference)
        if not url:
            return {"paused": paused}
        key = sha256(url.encode()).hexdigest()
        if body.get("key") == key:
            return {"key": key}
        width, height, pixels = await asyncio.wait_for(download(studio.hass, url, [[160, 160, "fit"]]), 9)
        if current(studio.hass, entity, preference)[0] != url:
            return {"retry": True}
        return {"width": width, "height": height, "pixels": b64encode(pixels).decode("ascii"), "key": key}
    except Exception:
        return {}
    finally:
        studio._art_preview_busy = False


def valid_binding(row):
    """Reject URLs, image data and unbounded sizing requests from shared controllers."""
    import re
    art = row.get("mediaArt")
    return (set(row) == {"source", "id", "mediaArt"} and type(row["id"]) is int and 1 <= row["id"] <= 255
            and re.fullmatch(r"[\w.:-]{1,128}\|state\.media_player\.[a-z0-9_]+", row["source"])
            and isinstance(art, dict) and set(art) == {"slot", "preference", "pause", "boxes"}
            and type(art["slot"]) is int and 1 <= art["slot"] <= 255 and type(art["pause"]) is bool
            and art["preference"] in ("auto", "cover", "station") and isinstance(art["boxes"], list)
            and 1 <= len(art["boxes"]) <= DESIGN_MAX // 14 and all(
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
    if await send_frame(studio, panel, design, row, stamp, width, height, pixels, live=live):
        return digest, monotonic(), stamp, width, height
    return None


async def send_frame(studio, panel, design, row, stamp, width, height, pixels, *, live=False):
    """Send an authorised frame through the existing serialised panel transport."""
    art = row["mediaArt"]
    header = bytes.fromhex(design["token"])+pack("<QBBHH", stamp, art["slot"], row["id"], width, height)
    for offset in range(0, max(1, len(pixels)), 4075):
        async with studio.transport.lock(panel):
            if live:
                if not permitted(studio, panel, design, row):
                    return None
            elif studio.data["applied"].get(panel) is not design or studio.data["placements"].get(panel):
                return None
            if art.get("preference") == "camera":
                from .camera_images import visible
                if live or not visible(studio, panel, design, row["source"]) or build(
                        (studio.transport.record(panel) or {}).get("firmware", "")) < 398:
                    return None
            record = design if live else studio.transport.record(panel)
            nonce = None
            if pixels and not offset:
                if live:
                    nonce, supported = await studio.transport.request_challenge(
                        studio.transport.endpoint(record), ClientTimeout(total=5), live=True, with_artwork=True)
                    if not permitted(studio, panel, design, row):
                        return None
                else:
                    supported = build(record.get("firmware", "")) >= 359
                if supported:
                    await studio.transport.upload_bulk(panel, "live-art" if live else "artwork",
                                                       header+bytes(3)+pixels, writer=record, nonce=nonce)
                    return True
            payload = header+offset.to_bytes(3, "little")+pixels[offset:offset+4075]
            await studio.transport.value_batch_locked(panel, record, payload, live=live, nonce=nonce,
                                                      route="core/media/frame")
    return True


def image_raster(data, boxes):
    """Validate an MQTT publication and resize outside the Home Assistant event loop."""
    from base64 import b64decode, b64encode
    import re

    if not isinstance(data, bytes) or not 0 < len(data) <= 699100:
        raise ValueError("Invalid image length")
    prefix = re.match(rb"data:image/(jpeg|jpg|png);base64,", data, re.I)
    if not data.startswith((b"\x89", b"\xff")):
        text = data[prefix.end():] if prefix else data
        data = b64decode(text, validate=True)
        if b64encode(data) != text:
            raise ValueError("Invalid Base64")
    png = data.startswith(b"\x89PNG\r\n\x1a\n") and data.endswith(b"\x00\x00\x00\x00IEND\xaeB\x60\x82")
    jpeg = data.startswith(b"\xff\xd8\xff") and data.endswith(b"\xff\xd9")
    if len(data) > 524288 or not (png or jpeg) or prefix and (prefix[1].lower() == b"png") != png:
        raise ValueError("Invalid MQTT image")
    if png:
        from PIL import Image
        with Image.open(BytesIO(data), formats=("PNG",)) as source:
            if max(source.size) > 2048:
                raise ValueError("Oversized artwork")
            source.verify()
    return raster(data, boxes, alpha=True)


class ImageSubscriptions:
    """Follow confirmed MQTT image slots independently of visible pages and player leases."""

    def __init__(self, studio):
        """Keep a single conversion in flight and only the latest pending sample per slot."""
        self.studio = studio
        self.listeners = {}
        self.pending = {}
        self.worker = None

    def close(self):
        """Release broker callbacks, queued bytes and in-flight work on unload."""
        for unsubscribe in self.listeners.values():
            unsubscribe()
        self.listeners.clear()
        self.pending.clear()
        if self.worker:
            self.worker.cancel()

    async def sync(self, targets):
        """Subscribe to raw bytes and retire slots on replacement or disconnect."""
        from homeassistant.components import mqtt
        from homeassistant.core import callback
        from .mqtt_sources import source_config

        for key in self.listeners.keys() - targets.keys():
            self.listeners.pop(key)()
            self.pending.pop(key, None)
        for key in targets.keys() - self.listeners.keys():
            _, _, row = targets[key]
            config = source_config(row["source"])
            if not config or config["type"] != "text" or config.get("path"):
                continue

            @callback
            def receive(message, slot=key, target=targets[key]):
                """Coalesce bursts before dispatching to the executor."""
                if isinstance(message.payload, bytes) and 0 < len(message.payload) <= 699100:
                    self.pending[slot] = (target, message.payload)
                    if not self.worker or self.worker.done():
                        self.worker = self.studio.spawn_background(self.deliver())

            # Retained packets can arrive while a subscription is being acknowledged.
            self.listeners[key] = lambda: None
            try:
                self.listeners[key] = await mqtt.async_subscribe(
                    self.studio.hass, config["topic"], receive, encoding=None)
            except Exception:
                self.listeners.pop(key, None)
                self.pending.pop(key, None)
                # The MQTT integration may still be starting. Retry on the next pass.
                continue

    async def deliver(self):
        """Convert outside the event loop and recheck the active design before each chunk."""
        while self.pending:
            key = next(iter(self.pending))
            (panel, design, row), data = self.pending.pop(key)
            try:
                frame = await self.studio.hass.async_add_executor_job(image_raster, data, row["mediaArt"]["boxes"])
                if key in self.listeners:
                    await send_frame(self.studio, panel, design, row, time_ns()//1000, *frame)
            except Exception:
                # Leave the last complete frame untouched. Do not log image data.
                continue


async def observe(studio):
    """Release every image subscription when the integration stops."""
    images = ImageSubscriptions(studio)
    try:
        await observe_sources(studio, images)
    finally:
        images.close()


async def observe_sources(studio, images):
    """Serialise artwork conversion, forgetting retired bindings after each pass."""
    leases = {}
    while True:
        active = {}
        targets = {}
        designs = [(panel, design, False) for panel, design in studio.data["applied"].items()]
        designs.extend((panel, design, True) for panel, design in studio.data.get("directLiveInputs", {}).items())
        for panel, design, live in designs:
            if not live and (not studio.transport.available(panel) or studio.data["placements"].get(panel)):
                continue
            for row in design.get("rows" if live else "values", ()):
                if not row.get("mediaArt") or row.get("peerId"):
                    continue
                if row["mediaArt"].get("preference") == "camera":
                    continue
                if row["mediaArt"].get("preference") == "mqtt":
                    if not live:
                        boot = studio.transport.boot.get(panel)
                        targets[panel, id(design), design.get("token"), row["id"], boot] = panel, design, row
                    continue
                key = panel, design.get("token"), row["id"], live
                try:
                    active[key] = await update(studio, panel, design, row, leases.get(key), live=live)
                except Exception:
                    # Optional images expire independently. Never log image URLs or bytes.
                    continue
        if targets or images.listeners:
            await images.sync(targets)
        leases = active
        await asyncio.sleep(4)

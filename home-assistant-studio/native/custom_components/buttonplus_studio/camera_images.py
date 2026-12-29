"""Visible camera snapshots for panels owned by the native integration."""
import asyncio
from hashlib import sha256
from io import BytesIO
from time import monotonic, time_ns

from .catalogue import camera_reference, source_parts
from .firmware_packages import build
from .live_values import initial_value_page


def camera_choice(devices, state):
    """Use the entity's normal device grouping and visibility rules."""
    if state is None or state.domain != "camera" or not (item := devices.describe(state)):
        return None
    return {"id": item["id"], "name": item["name"], "capabilities": [],
            "cameras": [camera_reference(item["id"], state)]}


def camera_devices(devices):
    """Group multiple lenses on the same registered device, without snapshot access."""
    groups = {}
    for state in devices.hass.states.async_all("camera"):
        if item := camera_choice(devices, state):
            if item["id"] in groups:
                groups[item["id"]]["cameras"].extend(item["cameras"])
            else:
                groups[item["id"]] = item
    return list(groups.values())


def jpeg_frame(data):
    """Normalize on a worker when a provider ignores the requested size or format."""
    from PIL import Image, ImageOps

    if not data or len(data) > 5 * 1024 * 1024:
        raise ValueError("Invalid snapshot length")
    with Image.open(BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as image:
        if max(image.size) > 4096 or image.width * image.height > 8294400:
            raise ValueError("Invalid snapshot dimensions")
        if (image.format == "JPEG" and image.mode == "RGB" and not image.info.get("progressive")
                and image.width <= 320 and image.height <= 240 and len(data) <= 230400
                and data.endswith(b"\xff\xd9")):
            return image.width, image.height, data
        image.thumbnail((320, 240))
        output = BytesIO()
        frame = ImageOps.exif_transpose(image).convert("RGB")
        frame.save(output, "JPEG", quality=80)
        return frame.width, frame.height, output.getvalue()


def visible(studio, panel, design, source):
    """Recheck the current placement, confirmed page and sleep state before delivery."""
    if (studio.data["applied"].get(panel) is not design or studio.data["placements"].get(panel)
            or design.get("foreign") or not studio.transport.available(panel)
            or studio.automation.sleep.get(panel, (True,))[0]):
        return False
    page, count = studio.automation.pages.get(panel, (0, 0))
    if not 1 <= page <= count:
        return False
    _, sources = initial_value_page(design["state"], panel, page)
    return source in sources


async def snapshot(studio, source):
    """Read only a registered local camera for either the editor or the panel."""
    from homeassistant.components.camera import async_get_image

    parts = source_parts(source)
    if not parts or not parts[2].startswith("camera."):
        return
    item = camera_choice(studio.devices, studio.hass.states.get(parts[2]))
    if not item or item["cameras"][0]["source"] != source:
        return
    picture = await async_get_image(studio.hass, parts[2], timeout=4, width=320, height=240)
    return await studio.hass.async_add_executor_job(jpeg_frame, picture.content)


async def deliver(studio, source, targets, leases):
    """Share one normalized JPEG across visible destinations."""
    from .media_artwork import send_frame

    if not (frame := await snapshot(studio, source)):
        return
    width, height, data = frame
    digest = sha256(data).digest()
    for panel, design, row in targets:
        key = panel, design["token"], row["id"]
        previous, sent = leases.get(key, (None, 0))
        if digest == previous and monotonic() - sent < 3:
            continue
        try:
            if await send_frame(studio, panel, design, row, time_ns() // 1000, width, height, data):
                leases[key] = digest, monotonic()
        except (OSError, ValueError, TimeoutError):
            # A disconnected panel must not block other subscribers.
            continue


async def observe(studio):
    """Pace visible sources, forget inactive leases and cancel with the integration."""
    leases = {}
    while True:
        targets = {}
        active = set()
        for panel, design in studio.data["applied"].items():
            for row in studio.live_values.index("applied", panel).cameras:
                source = row["source"]
                if not visible(studio, panel, design, source):
                    continue
                if build((studio.transport.record(panel) or {}).get("firmware", "")) < 398:
                    continue
                targets.setdefault(source, []).append((panel, design, row))
                active.add((panel, design["token"], row["id"]))
        leases = {key: value for key, value in leases.items() if key in active}
        start = monotonic()
        for source, destinations in targets.items():
            try:
                if any(visible(studio, panel, design, source) for panel, design, _ in destinations):
                    await deliver(studio, source, destinations, leases)
            except Exception:
                # The panel expires an unavailable picture. Do not log camera data.
                continue
        # Include acquisition and transfer in the interval. Never queue missed ticks.
        interval = 0.5 if targets else 1.0
        await asyncio.sleep(max(0, interval - (monotonic() - start)))

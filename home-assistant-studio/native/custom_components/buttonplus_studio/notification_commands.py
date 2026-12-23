"""Validate and deliver Button+ notification commands over existing panel control."""
import json
from pathlib import Path
import re
import secrets
import struct
import time

import voluptuous as vol

COLORS = tuple(json.loads(Path(__file__).with_name("notification-colors.json").read_text(encoding="utf-8")))
MINIMUM_FIRMWARE = 328
EXPIRY_FIRMWARE = 329
POPUP_FIRMWARE = 388
MAX_SECONDS = 172800
MAX_DURATION = 43200
ROUTE = "core/notifications/set"
REPLY = "core/notifications/state"
OPERATIONS = {
    "upsert_notification": 1,
    "remove_notification": 2,
    "block_notification_color": 3,
    "unblock_notification_color": 4,
}
ERRORS = {
    1: "Het paneel heeft de notificatieopdracht afgewezen.",
    2: "Dit paneel heeft al 12 notificaties van deze controller.",
    3: "Het paneel kon de notificatieopdracht niet bewaren.",
    4: "Het paneel bevestigt de nieuwe firmware nog.",
}


def text_value(value):
    """Check that the complete UTF-8 text fits in a panel notification."""
    try:
        length = len(value.encode("utf-8"))
    except UnicodeEncodeError as error:
        raise vol.Invalid("Gebruik geldige UTF-8-tekst.") from error
    if not 1 <= length <= 88 or any(ord(char) < 32 or ord(char) == 127 for char in value):
        raise vol.Invalid("Gebruik notificatietekst van 1 tot 88 UTF-8-bytes zonder stuurtekens.")
    return value


def notification_seconds(value):
    """Accept whole seconds from both YAML and the numeric selector."""
    if type(value) not in (int, float) or not 0 <= value <= MAX_SECONDS or int(value) != value:
        raise vol.Invalid("Gebruik een duur van 0 tot 172800 hele seconden.")
    return int(value)


def duration_value(value):
    """Accept the integer represented by the Home Assistant number selector."""
    if type(value) not in (int, float) or not 0 <= value <= MAX_DURATION or int(value) != value:
        raise vol.Invalid("Kies een duur in gehele minuten tussen 0 en 43200.")
    return int(value)


IDENTITY = vol.All(str, vol.Strip, vol.Match(r"[A-Za-z0-9][A-Za-z0-9_.:-]{0,39}\Z"))
COLOR = vol.In(COLORS[1:])
SCHEMAS = {
    "upsert_notification": {
        vol.Required("notification_id"): IDENTITY,
        vol.Required("text"): vol.All(str, vol.Strip, text_value),
        vol.Required("color"): vol.In(COLORS),
        vol.Optional("duration_seconds", default=0): notification_seconds,
        vol.Optional("display_mode", default="banner"): vol.In(("banner", "popup")),
    },
    "remove_notification": {vol.Required("notification_id"): IDENTITY},
    "block_notification_color": {
        vol.Required("color"): COLOR,
        vol.Optional("duration_minutes", default=0): duration_value,
    },
    "unblock_notification_color": {vol.Required("color"): COLOR},
}


def encode(action, fields, now=None):
    """Serialize a validated action and its stable palette index."""
    operation = OPERATIONS[action]
    if operation <= 2:
        identity = fields["notification_id"].encode("ascii")
        expires = fields.get("expires_at") if operation == 1 else None
        if operation == 2:
            return bytes((operation, len(identity))) + identity
        mode = fields.get("display_mode", "banner")
        seconds = notification_seconds(fields.get("duration_seconds", 0))
        if mode not in ("banner", "popup") or (seconds and expires is not None):
            raise ValueError("Ongeldige notificatieweergave of duur.")
        current = time.time() if now is None else now
        if seconds:
            expires = int(current) + seconds
        code = 6 if mode == "popup" else 5 if expires is not None else operation
        header = bytes((code, len(identity))) + identity
        deadline = bytes(4) if mode == "popup" else b""
        if expires is not None:
            if type(expires) is not int or not current < expires <= current + MAX_SECONDS:
                raise ValueError("Gebruik een geldige vervaltijd binnen twee dagen.")
            deadline = struct.pack("<I", expires)
        return header + bytes((COLORS.index(fields["color"]),)) + deadline + fields["text"].encode("utf-8")
    payload = bytes((operation, COLORS.index(fields["color"])))
    if operation == 4:
        return payload
    minutes = fields["duration_minutes"]
    deadline = int(time.time() if now is None else now) + minutes * 60 if minutes else 0xffffffff
    return payload + struct.pack("<I", deadline)


def supports_notifications(version, minimum=MINIMUM_FIRMWARE):
    """Check whether the panel reports firmware that supports the wire format."""
    match = re.fullmatch(r"0\.3\.(\d+)", version) if isinstance(version, str) else None
    return bool(match and int(match[1]) >= minimum)


async def update_notification(automation, panel, action, fields):
    """Use the authenticated paired or delegated connection and check its acknowledgement."""
    minimum = MINIMUM_FIRMWARE
    if action == "upsert_notification":
        if fields.get("display_mode") == "popup":
            minimum = POPUP_FIRMWARE
        elif fields.get("duration_seconds") or "expires_at" in fields:
            minimum = EXPIRY_FIRMWARE
    if automation.shared(panel):
        supported = automation.studio.shared_control.supports_control_firmware(panel, minimum)
    else:
        record = automation.transport.record(panel) or {}
        supported = supports_notifications(record.get("firmware"), minimum)
        if not supported:
            info = await automation.transport.probe_info_locked(panel)
            supported = supports_notifications(info.get("firmware"), minimum)
    if not supported:
        raise ValueError(f"Notificaties vereisen paneelfirmware 0.3.{minimum} of nieuwer.")
    nonce = secrets.token_bytes(4)
    data = await automation.command(panel, ROUTE, nonce + encode(action, fields), REPLY,
                                    lambda reply: len(reply) == 5 and reply.startswith(nonce))
    if data[4]:
        raise ValueError(ERRORS.get(data[4], "Ongeldige notificatiebevestiging van het paneel."))

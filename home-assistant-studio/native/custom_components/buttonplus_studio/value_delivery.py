"""Atomic display batches and bounded recovery for local and delegated writers."""
import logging
import re
import secrets
import time

LOGGER = logging.getLogger(__name__)
FULL_UTF8_BUILD = 389
VALUE_BATCH_FIELDS = 100
VALUE_BATCH_BYTES = 4096


class RejectedValues(ValueError):
    """Only a confirmed HTTP 422 permits subdividing an atomic value batch."""

    def __init__(self, fields=()):
        """Expose unconfirmed field IDs without retaining their text in the error."""
        super().__init__("Waardepakket geweigerd (HTTP 422).")
        self.fields = fields


def value_batches(token, records):
    """Split encoded values within the firmware's field and byte limits."""
    header = bytes.fromhex(token)
    if len(header) != 4 or header == bytes(4):
        raise ValueError("Ongeldig actief paneelontwerp.")
    batch = []
    length = 13
    for record in records:
        if len(batch) == VALUE_BATCH_FIELDS or length + len(record) > VALUE_BATCH_BYTES:
            yield header + secrets.token_bytes(8) + bytes([len(batch)]) + b"".join(batch)
            batch, length = [], 13
        batch.append(record)
        length += len(record)
    if batch:
        yield header + secrets.token_bytes(8) + bytes([len(batch)]) + b"".join(batch)


def legacy_text(text):
    """Keep printable BMP text for panels without four-byte support."""
    return text if text.isascii() else re.sub(r"[\U00010000-\U0010ffff]", "?", text)


def legacy_record(row):
    """Preserve narrow and wide IDs when adapting a delegated record."""
    size = 1 if row[0] else 3
    text = legacy_text(row[size+1:].decode()).encode()
    return row[:size] + bytes([len(text)]) + text


async def deliver_values(panel, token, rows, send, rejected, *, direct=False):
    """Yield only acknowledged indexes. Allow at most 24 extra requests per original batch."""
    pending = []
    for i, row in enumerate(rows):
        field = row[0] or int.from_bytes(row[1:3], "little")
        key = (panel, token, field)
        previous = rejected.get(key)
        if previous and previous[0] == row and previous[1] > time.monotonic():
            continue
        rejected.pop(key, None)
        pending.append((i, key, row))

    offset = 0
    for payload in value_batches(token, (item[2] for item in pending)):
        stop = offset + payload[12]
        stack = [(payload, pending[offset:stop])]
        offset = stop
        extra = 24
        while stack:
            packet, group = stack.pop()
            try:
                await send(packet)
            except RejectedValues:
                if len(group) > 1:
                    if extra < 2:
                        LOGGER.warning("Button+ %s HTTP 422 isolation limit, %d fields unconfirmed", panel, len(group))
                        continue
                    extra -= 2
                    mid = len(group) // 2
                    for part in (group[mid:], group[:mid]):
                        stack.append((next(value_batches(token, (item[2] for item in part))), part))
                    continue
                i, key, row = group[0]
                # A delegated grant does not include the firmware version.
                if direct and extra and (legacy := legacy_record(row)) != row:
                    extra -= 1
                    try:
                        await send(next(value_batches(token, [legacy])))
                    except RejectedValues:
                        pass
                    else:
                        yield i
                        continue
                if len(rejected) >= VALUE_BATCH_FIELDS:
                    rejected.pop(next(iter(rejected)))
                rejected[key] = (row, time.monotonic() + 120)
                LOGGER.warning("Button+ %s HTTP 422 field %d (%d bytes)", panel, key[2], row[1 if row[0] else 3])
            else:
                for i, _, _ in group:
                    yield i

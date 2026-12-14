"""Recognize autonomous clocks in confirmed, deployed panel designs."""

import struct


def has_clock_record(wire):
    offset = 1
    while wire[:1] == b"\x01" and offset + 7 <= len(wire):
        size = struct.unpack_from("<I", wire, offset + 3)[0]
        end = offset + 7 + size
        if end > len(wire):
            return False
        if wire[offset:offset + 3] == b"\x0b\x00\x00" and size:
            return True
        offset = end
    return False


def has_panel_clock(design, panel):
    if not design:
        return False
    if "ntpClock" in design:
        return design["ntpClock"]
    if any(row.get("panelLocal") == "clock" for row in design.get("values", ())):
        return True
    return any(row.get("id") == panel and row.get("ntpServer")
               for row in design.get("state", {}).get("panels", ()))

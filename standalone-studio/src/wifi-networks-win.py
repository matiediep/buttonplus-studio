"""Read visible SSIDs from the Windows WLAN API. Return only network names."""

import ctypes as c
from ctypes import wintypes as w
import json
import threading
import time

ERROR_ACCESS_DENIED = 5


class Guid(c.Structure):
    _fields_ = [("data1", w.DWORD), ("data2", w.WORD), ("data3", w.WORD), ("data4", c.c_ubyte * 8)]


class Interface(c.Structure):
    _fields_ = [("guid", Guid), ("description", w.WCHAR * 256), ("state", w.DWORD)]


class InterfaceList(c.Structure):
    _fields_ = [("count", w.DWORD), ("index", w.DWORD), ("items", Interface * 1)]


class Ssid(c.Structure):
    _fields_ = [("length", w.ULONG), ("bytes", c.c_ubyte * 32)]

    def name(self):
        if not 0 < self.length <= len(self.bytes):
            return ""
        try:
            return bytes(self.bytes[: self.length]).decode("utf-8")
        except UnicodeDecodeError:
            return ""


class Connection(c.Structure):
    # Prefix of WLAN_CONNECTION_ATTRIBUTES through wlanAssociationAttributes.dot11Ssid.
    _fields_ = [("state", w.DWORD), ("mode", w.DWORD), ("profile", w.WCHAR * 256), ("ssid", Ssid)]


class RateSet(c.Structure):
    _fields_ = [("length", w.ULONG), ("rates", w.USHORT * 126)]


class AccessPoint(c.Structure):
    _fields_ = [
        ("ssid", Ssid), ("phy_id", w.ULONG), ("bssid", c.c_ubyte * 6),
        ("bss_type", w.DWORD), ("phy_type", w.DWORD), ("rssi", w.LONG),
        ("link_quality", w.ULONG), ("in_reg_domain", c.c_ubyte), ("beacon_period", w.USHORT),
        ("timestamp", c.c_uint64), ("host_timestamp", c.c_uint64), ("capabilities", w.USHORT),
        ("frequency", w.ULONG), ("rates", RateSet), ("ie_offset", w.ULONG), ("ie_size", w.ULONG),
    ]


class AccessPointList(c.Structure):
    _fields_ = [("size", w.DWORD), ("count", w.DWORD), ("items", AccessPoint * 1)]


class WlanNotification(c.Structure):
    _fields_ = [("source", w.DWORD), ("code", w.DWORD), ("guid", Guid),
                ("size", w.DWORD), ("data", c.c_void_p)]


def scan_interfaces(api, handle, interfaces):
    """Return completed scans and distinguish denied location access from an empty list."""
    if not interfaces:
        return []
    acm_source = 8  # WLAN_NOTIFICATION_SOURCE_ACM
    scan_complete, scan_failed = 7, 8
    events = {bytes(guid): threading.Event() for guid in interfaces}
    completed = set()
    callback_type = c.WINFUNCTYPE(None, c.POINTER(WlanNotification), c.c_void_p)

    @callback_type
    def on_notification(pointer, _context):
        notice = pointer.contents
        if notice.source != acm_source or notice.code not in (scan_complete, scan_failed):
            return
        key = bytes(notice.guid)
        if key in events:
            if notice.code == scan_complete:
                completed.add(key)
            events[key].set()

    registration = api.WlanRegisterNotification(handle, acm_source, 1, on_notification,
                                                None, None, None)
    if registration == ERROR_ACCESS_DENIED:
        raise PermissionError
    if registration != 0:
        return []
    try:
        pending = []
        for guid in interfaces:
            status = api.WlanScan(handle, c.byref(guid), None, None, None)
            if status == ERROR_ACCESS_DENIED:
                raise PermissionError
            if status == 0:
                pending.append(guid)
        deadline = time.monotonic() + 4
        for guid in pending:
            events[bytes(guid)].wait(max(0, deadline - time.monotonic()))
        return [guid for guid in pending if bytes(guid) in completed]
    finally:
        api.WlanRegisterNotification(handle, 0, 1, None, None, None, None)


def get_interfaces(api, handle):
    pointer = c.c_void_p()
    if api.WlanEnumInterfaces(handle, None, c.byref(pointer)) != 0:
        return []
    try:
        count = InterfaceList.from_address(pointer.value).count
        items = (Interface * count).from_address(pointer.value + InterfaceList.items.offset)
        return [Guid.from_buffer_copy(item.guid) for item in items]
    finally:
        api.WlanFreeMemory(pointer)


def get_current(api, handle, interface):
    current_connection = 7  # wlan_intf_opcode_current_connection
    size = w.DWORD()
    pointer = c.c_void_p()
    status = api.WlanQueryInterface(handle, c.byref(interface), current_connection, None,
                                    c.byref(size), c.byref(pointer), None)
    if status == ERROR_ACCESS_DENIED:
        raise PermissionError
    if status != 0:
        return ""
    try:
        return Connection.from_address(pointer.value).ssid.name() if size.value >= c.sizeof(Connection) else ""
    finally:
        api.WlanFreeMemory(pointer)


def get_nearby(api, handle, interface, other):
    """Keep 2.4 GHz candidates separate from names that require an explicit choice."""
    any_bss_type = 3  # dot11_BSS_type_any
    pointer = c.c_void_p()
    status = api.WlanGetNetworkBssList(handle, c.byref(interface), None, any_bss_type, 0,
                                      None, c.byref(pointer))
    if status == ERROR_ACCESS_DENIED:
        raise PermissionError
    if status != 0:
        return []
    try:
        header = AccessPointList.from_address(pointer.value)
        if AccessPointList.items.offset + header.count * c.sizeof(AccessPoint) > header.size:
            return []
        items = (AccessPoint * header.count).from_address(pointer.value + AccessPointList.items.offset)
        names = []
        for item in items:
            name = item.ssid.name()
            if name:
                (names if 2400000 <= item.frequency < 2500000 else other).append(name)
        return names
    finally:
        api.WlanFreeMemory(pointer)


def read_networks():
    """Read the current SSID even when the radio scan times out."""
    api = c.WinDLL("wlanapi.dll", winmode=0x800)  # LOAD_LIBRARY_SEARCH_SYSTEM32
    handle = w.HANDLE()
    version = w.DWORD()
    if api.WlanOpenHandle(2, None, c.byref(version), c.byref(handle)) != 0:
        return {"current": [], "nearby": []}
    try:
        interfaces = get_interfaces(api, handle)
        current = [get_current(api, handle, interface) for interface in interfaces]
        other = []
        scanned = scan_interfaces(api, handle, interfaces)
        nearby = [name for interface in scanned for name in get_nearby(api, handle, interface, other)]
        return {"current": current, "nearby": nearby, "other": other}
    except PermissionError:
        return {"current": [], "nearby": [], "locationRequired": True}
    finally:
        api.WlanCloseHandle(handle, None)


print(json.dumps(read_networks()))

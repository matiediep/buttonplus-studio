"""Resolve the LAN endpoint advertised by the native controller."""
import ipaddress
import os
from pathlib import Path
import re
import socket

from homeassistant.components import network
from homeassistant.exceptions import HomeAssistantError

from .pairing import local_ipv4

_HOST_FILE = Path("/run/buttonplus-host/address")
_LAN = tuple(map(ipaddress.IPv4Network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))


def _lan(value):
    """Only advertise unicast private LAN addresses automatically."""
    ip = ipaddress.IPv4Address(value)
    if not any(ip in subnet for subnet in _LAN):
        raise ValueError("Invalid LAN address")
    return str(ip)


def _mode(data):
    """Keep earlier explicit settings, including the opt-in Mac feed."""
    return data.get("network_mode", "file" if os.getenv("BUTTONPLUS_HOST_ADDRESS") == "file" else "manual")


def _route(target):
    """Ask the kernel for the actual source without transmitting a packet."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        probe.connect((str(ipaddress.IPv4Address(target)), 49880))
        return probe.getsockname()[0]


def _container():
    """Treat unsupervised container addresses as unverified, even on a private subnet."""
    return not os.getenv("SUPERVISOR_TOKEN") and any(
        Path(path).exists() for path in ("/.dockerenv", "/run/.containerenv"))


async def _choices(hass):
    """List enabled LAN sources, with HA's preferred address first."""
    if os.getenv("BUTTONPLUS_HOST_ADDRESS") == "file":
        try:
            address = _lan((await hass.async_add_executor_job(_HOST_FILE.read_text)).strip())
            return {address: "Host"}
        except (OSError, ValueError):
            return {}
    # Docker bridge adapters can look exactly like a single physical Ethernet NIC.
    if await hass.async_add_executor_job(_container):
        return {}
    try:
        await network.async_reload_adapters(hass)
        adapters = await network.async_get_adapters(hass)
    except (OSError, HomeAssistantError):
        return {}
    choices = {}
    for adapter in adapters:
        name = adapter["name"]
        if not adapter["enabled"] or re.match(r"^(lo\d*$|docker|veth|br-|virbr|tun|tap|tailscale|wg\d|zt)", name, re.I):
            continue
        for item in adapter["ipv4"]:
            try:
                choices[_lan(item["address"])] = name
            except ValueError:
                continue
    if len(choices) > 1:
        try:
            preferred = await network.async_get_source_ip(hass)
        except (HomeAssistantError, OSError):
            return choices
        if preferred in choices:
            return {preferred: choices[preferred], **choices}
    return choices


async def _current(hass, data):
    """Follow automatic changes only when the source remains unambiguous."""
    mode = _mode(data)
    if mode in ("manual", "forward"):
        return data["address"]
    choices = await _choices(hass)
    if mode == "file" and os.getenv("BUTTONPLUS_HOST_ADDRESS") != "file":
        return None
    if mode != "file" and os.getenv("BUTTONPLUS_HOST_ADDRESS") == "file":
        return None
    if mode == "adapter":
        choices = {ip: name for ip, name in choices.items() if name == data.get("adapter")}
    if len(choices) == 1:
        return next(iter(choices))
    return data["address"] if data["address"] in choices else None


def _apply_address(studio, address):
    """Retain the original endpoint of panels registered before address tracking."""
    entry = studio.entry
    if address and entry.data["address"] != address:
        data = {**entry.data, "address": address}
        if studio.data.get("panels"):
            data.setdefault("previous_address", entry.data["address"])
        studio.hass.config_entries.async_update_entry(entry, data=data)


async def _pair_address(studio, target):
    """Reject stale or mismatched callbacks before sending any pairing offer."""
    target = local_ipv4(target)
    data = studio.entry.data
    address = await _current(studio.hass, data)
    try:
        source = await studio.hass.async_add_executor_job(_route, target)
    except OSError as error:
        raise ValueError("Geen netwerkroute naar het paneel.") from error
    if not address or data != studio.entry.data or address != data["address"]:
        raise ValueError("Home Assistant kan het ingestelde adres niet bevestigen. "
                         "Controleer het via Button+ Studio → ⋮ → Herconfigureer en probeer opnieuw.")
    if _mode(data) not in ("forward", "file") and source != address:
        raise ValueError(f"Ingesteld adres van Home Assistant: {address}. Bronadres naar het paneel: {source}. "
                         "Controleer via Button+ Studio → ⋮ → Herconfigureer welk adres het paneel kan bereiken.")
    return address

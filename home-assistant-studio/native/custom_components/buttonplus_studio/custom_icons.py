"""Validate and store custom icons from Studio uploads, backups and panels."""
import hashlib
import re
import struct

MAX_ICONS = 64
MAX_NAME_BYTES = 80
MAX_SVG_BYTES = 16384
MAX_LIBRARY_BYTES = 512 * 1024
MAX_ARCHIVE_ICONS = 16
MAX_RECORD_BYTES = 33 + MAX_NAME_BYTES + MAX_SVG_BYTES + 1
MAX_ARCHIVE_BYTES = MAX_ARCHIVE_ICONS * (4 + MAX_RECORD_BYTES)


class CustomIcons:
    """Own the native icon library, including both panel recovery routes."""

    def __init__(self, studio):
        """Use the existing Studio storage, transport and Homey peer connection."""
        self.studio = studio

    @staticmethod
    def validate(name, svg):
        """Check the existing SVG restrictions and derive the identifier from its contents."""
        name = name.strip()
        encoded = svg.encode()
        if (not name or len(name.encode()) > MAX_NAME_BYTES or len(encoded) > MAX_SVG_BYTES
                or not svg.lstrip().startswith("<svg")):
            raise ValueError("Het SVG-icoon is ongeldig.")
        # The editor and compiler additionally validate the supported SVG subset.
        if re.search(r"<\s*(?:script|foreignObject|iframe|image|use|style|a)(?:\s|>|/)|"
                     r"<!|\bon\w+\s*=|\b(?:href|src)\s*=", svg, re.I):
            raise ValueError("Externe of actieve SVG-inhoud is niet toegestaan.")
        identifier = "custom-" + hashlib.sha256(encoded).hexdigest()
        return {"id": identifier, "name": name, "svg": svg}

    async def upload(self, body):
        """Save a new SVG or return the existing library for an exact retry."""
        icon = self.validate(body["name"], body["svg"])
        identifier = icon["id"]
        async with self.studio.edit:
            previous = self.studio.data["icons"]
            if any(item["id"] == identifier for item in previous):
                return {"icons": previous, "added": 0}
            if len(previous) >= MAX_ICONS:
                raise ValueError("Maximaal 64 eigen iconen.")
            icons = [*previous, icon]
            await self._save(previous, icons)
            return {"icons": icons, "id": identifier, "added": 1}

    async def remove(self, identifier):
        """Remove an icon using the existing library response."""
        async with self.studio.edit:
            previous = self.studio.data["icons"]
            icons = [item for item in previous if item["id"] != identifier]
            await self._save(previous, icons)
            return {"icons": icons}

    async def _save(self, previous, icons):
        """Persist a library mutation while holding the Studio edit lock."""
        self.studio.data["icons"] = icons
        try:
            await self.studio.save()
        except BaseException:
            self.studio.data["icons"] = previous
            raise

    def merge_backup(self, incoming_icons):
        """Validate and merge the existing backup icon list without writing it."""
        if not isinstance(incoming_icons, list) or len(incoming_icons) > MAX_ICONS:
            raise ValueError("De eigen iconen in de reservekopie zijn ongeldig.")
        icons = {icon["id"]: icon for icon in self.studio.data["icons"]}
        for incoming in incoming_icons:
            if not isinstance(incoming, dict) or not isinstance(incoming.get("name"), str) or not isinstance(incoming.get("svg"), str):
                raise ValueError("De eigen iconen in de reservekopie zijn ongeldig.")
            icon = self.validate(incoming["name"], incoming["svg"])
            if icon["id"] != incoming.get("id"):
                raise ValueError("De eigen iconen in de reservekopie zijn ongeldig.")
            icons.setdefault(icon["id"], icon)
        if len(icons) > MAX_ICONS:
            raise ValueError("Maximaal 64 eigen iconen.")
        return list(icons.values())

    async def recover(self, body):
        """Read matching panel icons and merge validated entries into the library."""
        panel = body.get("panelId")
        peer = body.get("peerId")
        if peer is not None:
            response = await self.studio.peers.read_homey_icons(peer, panel)
            incoming = response.get("icons") if isinstance(response, dict) else None
        else:
            incoming = await self._read_local(panel)
        if not isinstance(incoming, list) or len(incoming) > MAX_ARCHIVE_ICONS:
            raise ValueError("Het paneel gaf ongeldige iconen terug.")
        async with self.studio.edit:
            previous = self.studio.data["icons"]
            icons = {icon["id"]: icon for icon in previous}
            for record in incoming:
                if not isinstance(record, dict) or not all(isinstance(record.get(key), str) for key in ("id", "name", "svg")):
                    raise ValueError("Het paneel gaf een ongeldig icoon terug.")
                icon = self.validate(record["name"], record["svg"])
                if icon["id"] != record["id"]:
                    raise ValueError("De inhoud van het icoon komt niet overeen met het ID.")
                icons.setdefault(icon["id"], icon)
            if len(icons) > MAX_ICONS or sum(len(icon["svg"].encode()) for icon in icons.values()) > MAX_LIBRARY_BYTES:
                raise ValueError("De bibliotheek heeft ruimte voor maximaal 64 eigen iconen en 512 KiB.")
            added = len(icons) - len(previous)
            if added:
                await self._save(previous, list(icons.values()))
            return {"icons": self.studio.data["icons"], "added": added, "read": len(incoming)}

    async def _read_local(self, panel):
        """Fetch the icon archive over the existing authenticated panel connection."""
        if not isinstance(panel, str) or panel not in self.studio.data["panels"] or not self.studio.transport.available(panel):
            raise ValueError("Kies een bereikbaar paneel.")
        version = re.fullmatch(r"0\.3\.(\d+)", self.studio.data["panels"][panel].get("firmware") or "")
        if not version or int(version[1]) < 111:
            raise ValueError("Voor eigen iconen is paneelfirmware 0.3.111 of nieuwer nodig.")
        async with self.studio.transport.lock(panel):
            data = await self.studio.transport.archive(panel, kind=1, limit=MAX_ARCHIVE_BYTES)
        return self._decode_archive(data)

    @staticmethod
    def _decode_archive(data):
        """Decode bounded firmware archive records with their reported IDs."""
        incoming = []
        offset = 0
        while offset < len(data):
            if len(data) - offset < 4 or len(incoming) >= MAX_ARCHIVE_ICONS:
                raise ValueError("Het paneel gaf ongeldige iconen terug.")
            size = struct.unpack_from("<I", data, offset)[0]
            offset += 4
            end = offset + size
            if size < 36 or size > MAX_RECORD_BYTES or end > len(data) or data[end - 1] != 0:
                raise ValueError("Het paneel gaf een ongeldige icoonlengte terug.")
            name_size = data[offset + 32]
            name_end = offset + 33 + name_size
            if not 1 <= name_size <= MAX_NAME_BYTES or name_end >= end - 1:
                raise ValueError("Het paneel gaf een ongeldige icoonnaam terug.")
            incoming.append({"id": "custom-" + data[offset:offset + 32].hex(),
                             "name": data[offset + 33:name_end].decode(),
                             "svg": data[name_end:end - 1].decode()})
            offset = end
        return incoming

"""Discover firmware releases and prepare validated Button+ package data."""

import asyncio
import hashlib
import json
import re
import struct
import time
from pathlib import Path
from urllib.parse import urlsplit

from aiohttp import ClientError, ClientTimeout
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec

from .transport import read_limited

API = "https://api.github.com"
ASSET = re.compile(r"Studio-(0\.3\.[1-9]\d{0,5})\.bpf", re.ASCII)
REPOSITORY = "matiediep/buttonplus-firmware-test"
REPOSITORY_PATH = "/repos/" + REPOSITORY
DIGEST = re.compile(r"sha256:[0-9a-f]{64}")
DOWNLOAD_HOSTS = {"release-assets.githubusercontent.com", "objects.githubusercontent.com"}
SLOT_BYTES = 0x300000
PACKAGE_LIMIT = SLOT_BYTES + 117
STARTER_MIGRATION_BUILD = 195
BUNDLED_BUILD = 235
ORIGINAL_TRANSITION_BUILD = 240
CURRENT_TRANSITION_BUILD = 280
UPGRADE_BUILD = 381
UPGRADE_DIRECTORY = Path(__file__).with_name("upgrade-firmware")
# Same firmware signing key as the panel and Desktop USB verifier.
SIGNING_KEY = b"""-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEYoWyr8myYr6HEXwp6Fmreziigq/a
r1aZVAW3VC2OK8ueivqJwvX3xXLBst4wNGxJRHug5dwr3OhNUOl6hO95IA==
-----END PUBLIC KEY-----"""
BACKUP_DIGEST = re.compile(r"[a-f0-9]{64}", re.ASCII)
BUNDLED_PACKAGE = Path(__file__).with_name(f"Studio-0.3.{BUNDLED_BUILD}.bpf")


def starter_pending(record):
    """Return whether a starter design is pending for a paired panel."""
    migration = record.get("starterMigration195") or {}
    return migration and not migration.get("completed") or record.get("starterNew") and not record.get("starterVersion")


def version_tuple(version):
    """Parse a three-part version for comparisons."""
    if not isinstance(version, str) or not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version):
        return ()
    return tuple(map(int, version.split(".")))


def build(version):
    """Return the build number for a Button+ Studio firmware version."""
    parts = version_tuple(version)
    return parts[2] if parts[:2] == (0, 3) else 0


def read_package(file):
    """Validate the package structure and image digest and return the transfer data."""
    if len(file) < 45 or file[:4] != b"BPF1":
        raise ValueError("Ongeldig Button+ Studio-firmwarepakket.")
    size, version = struct.unpack_from("<II", file, 4)
    signature_size = file[44]
    manifest, image = file[:44] + file[45:45 + signature_size], file[45 + signature_size:]
    if (not 0 < signature_size <= 72 or not 288 <= len(image) <= SLOT_BYTES or len(image) != size
            or not 0 < version <= 999999 or hashlib.sha256(image).digest() != file[12:44]):
        raise ValueError("Het Button+ Studio-firmwarepakket is beschadigd.")
    return version, manifest, image


def transition_build(installed):
    """Select the earliest transition compatible with the installed version."""
    return ORIGINAL_TRANSITION_BUILD if installed <= ORIGINAL_TRANSITION_BUILD else CURRENT_TRANSITION_BUILD


def upgrade_plan(diagnostics):
    """Describe the required flash layout and target version."""
    mac = str(diagnostics.get("mac", "")).lower()
    installed = build(diagnostics.get("firmware"))
    size = diagnostics.get("appBytes")
    if not re.fullmatch(r"(?:[a-f0-9]{2}:){5}[a-f0-9]{2}", mac) or not installed or size not in (0x200000, SLOT_BYTES):
        raise ValueError("Studio kan de huidige flashindeling van dit paneel niet verifiëren.")
    migration = size == 0x200000
    if migration and installed > CURRENT_TRANSITION_BUILD:
        raise ValueError("Gebruik een nieuwere overgangsversie of herstel via USB.")
    return {"mac":mac, "installed":installed, "migration":migration,
            "version":f"0.3.{UPGRADE_BUILD}", "available":installed < UPGRADE_BUILD,
            "requiresBackup":False}


def upgrade_package(version):
    """Read a bundled upgrade package and confirm its requested version."""
    firmware = read_package((UPGRADE_DIRECTORY / f"Studio-0.3.{version}.bpf").read_bytes())
    if firmware[0] != version:
        raise ValueError("Het meegeleverde firmwarepakket heeft een onjuiste versie.")
    return firmware


class FirmwarePackages:
    """Own release discovery, download validation and selected package preparation."""

    def __init__(self, studio):
        """Use the Studio network session and cache only release catalogue results."""
        self.studio = studio
        self.cache = None
        self.catalog_lock = asyncio.Lock()

    def clear_cache(self):
        """Forget release results when Studio disconnects from GitHub."""
        self.cache = None

    @staticmethod
    def bundled():
        """Load the starter firmware and verify the bundled version."""
        firmware = read_package(BUNDLED_PACKAGE.read_bytes())
        if firmware[0] != BUNDLED_BUILD:
            raise ValueError("Ongeldige versie van het meegeleverde firmwarepakket.")
        return firmware

    async def github(self, path, token, accept="application/vnd.github+json"):
        """Call the fixed GitHub API using the configured read token."""
        return await self.studio.transport.session.get(API + path, headers={
            "Authorization":f"Bearer {token}", "Accept":accept, "User-Agent":"ButtonPlus-Studio",
            "X-GitHub-Api-Version":"2022-11-28", "Accept-Encoding":"identity",
        }, allow_redirects=False, timeout=ClientTimeout(total=20))

    async def json(self, path, token, missing_allowed=False):
        """Read bounded GitHub JSON with the existing HTTP error mapping."""
        try:
            async with await self.github(path, token) as response:
                if missing_allowed and response.status == 404:
                    return None
                if response.status != 200:
                    raise ValueError(f"GitHub gaf HTTP {response.status}. Controleer het leestoken.")
                return json.loads(await read_limited(response, 512 * 1024))
        except (ClientError, TimeoutError) as error:
            raise ValueError("GitHub is momenteel niet bereikbaar.") from error

    async def check(self, config, force=False):
        """Return the cached or freshly selected stable release for this token."""
        if not config.get("token"):
            return None
        async with self.catalog_lock:
            key = config["token"]
            if self.cache and self.cache[:1] == (key,) and time.monotonic() < self.cache[1] and not force:
                result = self.cache[2]
                if isinstance(result, ValueError):
                    raise result
                return result
            try:
                result = await self.release(key)
            except ValueError as error:
                self.cache = (key, time.monotonic() + 60, ValueError(str(error)))
                raise
            self.cache = (key, time.monotonic() + 24 * 60 * 60, result)
            return result

    async def release(self, token):
        """Select the single supported asset from the latest private release."""
        path = REPOSITORY_PATH
        if (await self.json(path, token)).get("private") is not True:
            raise ValueError("De firmware-repository moet besloten zijn.")
        release = await self.json(path + "/releases/latest", token, missing_allowed=True)
        if not release or release.get("draft") or release.get("prerelease"):
            return None
        assets = [(asset, match[1]) for asset in release.get("assets", [])
                  if (match := ASSET.fullmatch(asset.get("name", "")))]
        if len(assets) != 1:
            raise ValueError("De nieuwste release moet precies één Studio-firmwarepakket bevatten.")
        asset, version = assets[0]
        if (type(asset.get("id")) is not int or not 0 < asset["id"] < 2**53
                or type(asset.get("size")) is not int or not 333 <= asset["size"] <= PACKAGE_LIMIT
                or not DIGEST.fullmatch(asset.get("digest") or "") or asset.get("state") != "uploaded"):
            raise ValueError("Het firmwarebestand op GitHub is onvolledig.")
        return {"id":asset["id"], "version":version,
                "size":asset["size"], "digest":asset["digest"]}

    async def download(self, config, asset):
        """Read the selected asset and validate its size, hash and version."""
        path = f"{REPOSITORY_PATH}/releases/assets/{asset['id']}"

        async def package(response):
            """Read a successful download within the firmware package size limit."""
            if response.status != 200:
                raise ValueError(f"Firmware downloaden is mislukt (HTTP {response.status}).")
            return await read_limited(response, PACKAGE_LIMIT)

        try:
            async with await self.github(path, config["token"], "application/octet-stream") as response:
                if response.status == 302:
                    url = response.headers.get("location", "")
                else:
                    url = None
                    file = await package(response)
            if url is not None:
                target = urlsplit(url)
                if (target.scheme != "https" or target.hostname not in DOWNLOAD_HOSTS
                        or target.port or target.username or target.password):
                    raise ValueError("GitHub gaf een onverwachte downloadlink.")
                async with self.studio.transport.session.get(
                        url, allow_redirects=False, headers={"Accept-Encoding":"identity"}, timeout=ClientTimeout(total=30)) as response:
                    file = await package(response)
        except (ClientError, TimeoutError) as error:
            raise ValueError("Het firmwarepakket kon niet worden gedownload.") from error
        if len(file) != asset["size"] or "sha256:" + hashlib.sha256(file).hexdigest() != asset["digest"]:
            raise ValueError("Het firmwarepakket wijkt af van de GitHub-release.")
        firmware = read_package(file)
        if firmware[0] != build(asset["version"]):
            raise ValueError("Het firmwarepakket wijkt af van de GitHub-release.")
        return firmware

    async def transition(self, plan):
        """Load a compatible bridge only when the old layout needs it."""
        required = transition_build(plan["installed"])
        if plan["migration"] and plan["installed"] < required:
            return await self.studio.hass.async_add_executor_job(upgrade_package, required)
        return None

    async def selected_upgrade(self, panel, firmware):
        """Prepare a selected newer package for the existing flash migration if needed."""
        if firmware[0] <= ORIGINAL_TRANSITION_BUILD:
            return None
        diagnostics = (await self.studio.transport.hardware_report(panel))["diagnostics"]
        if diagnostics.get("appBytes") != 0x200000:
            return None
        record = self.studio.transport.record(panel) or {}
        if str(diagnostics.get("mac", "")).replace(":", "").lower() != str(record.get("mac", "")).replace(":", "").lower():
            raise ValueError("De MAC-identiteit van het gekoppelde paneel is gewijzigd.")
        plan = upgrade_plan(diagnostics)
        if firmware[0] <= plan["installed"]:
            raise ValueError("Kies een firmwareversie die nieuwer is dan de actieve versie.")
        required = transition_build(plan["installed"])
        if firmware[0] <= required:
            raise ValueError(f"Kies voor deze flashindeling firmware 0.3.{required + 1} of nieuwer.")
        key = serialization.load_pem_public_key(SIGNING_KEY)
        manifest = firmware[1]
        try:
            key.verify(manifest[44:], manifest[:44], ec.ECDSA(hashes.SHA256()))
        except InvalidSignature as error:
            raise ValueError("De handtekening van het firmwarepakket is ongeldig.") from error
        return plan, await self.transition(plan)

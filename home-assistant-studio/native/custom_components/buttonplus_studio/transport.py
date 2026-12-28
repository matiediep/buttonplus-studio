"""Current Button+ encrypted HTTP command transport and button action channel."""
import asyncio
from collections import defaultdict
from datetime import datetime
import hmac
from ipaddress import IPv4Network
import json
import logging
import re
import secrets
import struct
import time
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from aiohttp import ClientConnectorError, ClientError, ClientSession, ClientTimeout, WSMsgType, web
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from .emoji_tile import emoji_reply
from .media_groups import group_event
from .value_delivery import RejectedValues, deliver_values, legacy_record, value_batches as value_batches
from .panel_clock import has_panel_clock

from .panel_discovery import discover_addresses
from .pairing import checked_panel, encrypt_offer, local_ipv4

LOGGER = logging.getLogger(__name__)
PORT = 49880
ACTION_PORT = 49881
COMMAND_PORT = 8082
MINIMUM_BUILD = 152
CALLBACK = "/api/app/nl.tielemanbeheer.buttonplus.studio/studio/panel-http"
ACTION_PATH = "/buttonplus/actions/v1"
PANEL = r"{panel:[a-f0-9]{6}}"
NONCE = re.compile(r"[a-f0-9]{32}")
MAC = re.compile(r"[a-f0-9]{64}")
ROUTE = re.compile(r"(?:core|probe|firmware)/[a-z0-9/-]{1,40}")
DESIGN_MAX = 1536 * 1024
ARCHIVE_MAX = 512 * 1024
MAX_PAYLOAD = 8192
VALUE_BATCH_BUILD = 223
MAX_EVENT = 16700
CONTENT_TYPE = "application/octet-stream"


class ReplyTimeout(TimeoutError):
    """The panel did not confirm an authenticated command."""


def sign(key, payload):
    return hmac.digest(key, payload, "sha256")


def aes(key):
    return AESGCM(sign(key, b"BP-HTTP/2 encryption"))


def http_mac(key, direction, panel, message):
    return sign(key, f"BP-HTTP/2 {direction} {panel}".encode() + message.encode("ascii"))


def encode_command(key, panel, nonce, route, payload, direction="command"):
    iv = secrets.token_bytes(12)
    sealed = iv + aes(key).encrypt(iv, payload, None)
    message = f"{nonce}.{route}.{sealed.hex()}"
    return f"{message}.{http_mac(key, direction, panel, message).hex()}"



def decode_event(key, panel, message):
    if not isinstance(message, str) or len(message) > MAX_EVENT:
        return None
    parts = message.split(".")
    if len(parts) != 4:
        return None
    nonce, route, hex_payload, mac = parts
    if (not NONCE.fullmatch(nonce) or not ROUTE.fullmatch(route) or not MAC.fullmatch(mac)
            or not 56 < len(hex_payload) <= 2 * (28 + MAX_PAYLOAD)
            or len(hex_payload) % 2 or not re.fullmatch(r"[a-f0-9]+", hex_payload)):
        return None
    if not hmac.compare_digest(http_mac(key, "event", panel, message[:-65]), bytes.fromhex(mac)):
        return None
    try:
        sealed = bytes.fromhex(hex_payload)
        return nonce, route, aes(key).decrypt(sealed[:12], sealed[12:], None)
    except InvalidTag:
        return None


BULK_ERRORS = {
    "invalid_upload_headers": "De uploadheaders zijn ongeldig.",
    "invalid_size": "Het uploadtype of de uploadgrootte is ongeldig.",
    "stale_challenge": "De eenmalige uploadcode is verlopen.",
    "upload_unauthorized": "Het paneel kon de upload niet authenticeren.",
    "upload_memory": "Het paneel heeft onvoldoende geheugen voor de upload.",
    "upload_idle_timeout": "Het paneel ontving 10 seconden geen uploadgegevens meer.",
    "upload_deadline": "De upload naar het paneel duurde langer dan 70 seconden.",
    "upload_interrupted": "De verbinding werd tijdens de upload onderbroken.",
    "upload_crypto": "Het paneel kon de upload niet ontsleutelen.",
    "upload_integrity": "De ontvangen upload kwam niet door de integriteitscontrole.",
    "panel_offline": "De paneelverbinding is weggevallen.",
    "firmware_trial": "Het paneel is de nieuwe firmware nog aan het bevestigen.",
    "design_store_unavailable": "De ontwerpopslag op het paneel is niet beschikbaar.",
    "design_pending": "Er staat al een ontwerp klaar om geactiveerd te worden.",
    "invalid_design_token": "De ontwerpidentificatie is ongeldig of al actief.",
    "firmware_not_ready": "Het paneel is nog niet klaar voor een firmware-update.",
    "firmware_busy": "Het paneel verwerkt al een firmware-update.",
    "invalid_firmware_package": "Het paneel accepteert dit firmwarepakket niet.",
}


async def read_limited(response, limit):
    body = bytearray()
    async for block in response.content.iter_chunked(min(8192, limit + 1)):
        body.extend(block)
        if len(body) > limit:
            raise ValueError("Het paneelantwoord is te groot.")
    return bytes(body)



def lamp_repeat(kind):
    return 20 <= kind <= 27


WIDE_DEVICE_CONTEXT = 128
MEDIA_GROUP_CONTEXT = 0x8000
MEDIA_VOLUME_REPEAT = 31
COVER_STOP = 229
OVERVIEW_PRIMARY, OVERVIEW_CLOSE, OVERVIEW_LOWER, OVERVIEW_RAISE = range(224, 228)


def device_input(context, button, kind):
    """Custom lighting and media gestures always carry a wide overview index."""
    if 230 <= kind <= 246:
        return context >= WIDE_DEVICE_CONTEXT and button >= 3
    if context < (WIDE_DEVICE_CONTEXT if kind == COVER_STOP else 98):
        return False
    if kind in (28, MEDIA_VOLUME_REPEAT):
        return button in {1, 2}
    if kind in (2, 19, 29, 30, 228, COVER_STOP) or OVERVIEW_PRIMARY <= kind <= OVERVIEW_RAISE or 64 <= kind < 192 or group_event(kind):
        return button >= 3
    if lamp_repeat(kind):
        return button == 1 + (kind - 20) % 2
    return 9 <= kind <= 18 and button == 1 + (kind - 9) % 2


def decode_input(payload):
    """Decode legacy packed input and extended page frames with trailing context."""
    extended = len(payload) % 2 == 0
    size = len(payload) - int(extended)
    if size not in (11, 13, 25):
        return None
    page_byte, button_byte, kind, boot, sequence = struct.unpack_from("<BBBII", payload)
    page, button = (page_byte, button_byte) if extended else (page_byte & 31, button_byte & 15)
    packed_context = payload[size] if extended else (page_byte >> 5) * 16 + (button_byte >> 4)
    if not ((17 <= page <= 64) if extended else (1 <= page <= 16)) or packed_context >= 128 or not 1 <= button <= 12 or not boot:
        return None
    wide = size >= 13
    if (kind == 228 and size != 25) or (size == 25 and kind != 228 and not 64 <= kind < 192):
        return None
    if wide and packed_context:
        return None
    context = WIDE_DEVICE_CONTEXT + struct.unpack_from("<H", payload, 11)[0] if wide else packed_context
    if (wide or kind > 8) and not device_input(context, button, kind):
        return None
    return page, button, kind, context, boot, sequence


class PanelTransport:
    def __init__(self, hass, data, receive):
        self.hass, self.data, self.receive = hass, data, receive
        self.pending = {}
        self.emoji_pending = set()
        self.replies = {}
        self.locks = defaultdict(asyncio.Lock)
        self.pair_lock = asyncio.Lock()
        self.discovery_lock = asyncio.Lock()
        self.runners = []
        self.session = None
        self.challenges = {}
        self.remote_challenges = {}
        self.rejected_values = {}
        self.boot = {}
        self.last_seen = {}
        self.peers = {}
        self.receipts = {}
        self.pair_events = {}
        self.retries = {}
        self.retry_store = None
        self.retry_saved = set()
        self.studio_peer_handler = None
        self.observe_address = None
        self.standby_clock_task = None

    async def start(self):
        callbacks = web.Application(client_max_size=MAX_EVENT)
        callbacks.router.add_get(f"{CALLBACK}/{PANEL}", self.challenge)
        callbacks.router.add_post(f"{CALLBACK}/{PANEL}", self.event)
        if self.studio_peer_handler:
            callbacks.router.add_post("/api/buttonplus_studio/peer/{grant}", self.studio_peer_handler)
        actions = web.Application()
        actions.router.add_get(f"{ACTION_PATH}/{PANEL}", self.actions)
        self.session = ClientSession(timeout=ClientTimeout(total=5), auto_decompress=False)
        try:
            for app, port in ((callbacks, PORT), (actions, ACTION_PORT)):
                runner = web.AppRunner(app, access_log=None, shutdown_timeout=1)
                await runner.setup()
                self.runners.append(runner)
                await web.TCPSite(runner, "0.0.0.0", port).start()
        except BaseException:
            await self.close()
            raise
        self.standby_clock_task = asyncio.create_task(self._standby_clock_loop())

    async def close(self):
        for address in list(self.retries):
            self._discard_retry(address)
        if self.standby_clock_task:
            self.standby_clock_task.cancel()
            await asyncio.gather(self.standby_clock_task, return_exceptions=True)
            self.standby_clock_task = None
        await asyncio.gather(*(peer.close() for peer in list(self.peers.values())), return_exceptions=True)
        for runner in reversed(self.runners):
            await runner.cleanup()
        self.runners.clear()
        if self.session:
            await self.session.close()

    def record(self, panel):
        record = (self.pending.get(panel) or self.data["panels"].get(panel)
                  or self.data.get("desktopHandovers", {}).get(panel, {}).get("pairing"))
        return record if record and record.get("transport") == "http" else None

    def available(self, panel):
        return bool(self.record(panel) and panel not in self.pending
                    and time.monotonic() - self.last_seen.get(panel, -100) < 90)

    def challenge_for(self, panel):
        if not self.record(panel):
            raise web.HTTPNotFound()
        return self.challenges.setdefault(panel, secrets.token_hex(16))

    async def challenge(self, request):
        panel = request.match_info["panel"]
        return web.json_response({"challenge": self.challenge_for(panel)}, headers={"Cache-Control": "no-store"})

    async def event(self, request):
        panel = request.match_info["panel"]
        self.challenge_for(panel)
        record = self.record(panel)
        try:
            body = await request.json()
        except (ValueError, UnicodeError):
            raise web.HTTPBadRequest() from None
        if not isinstance(body, dict) or not (item := decode_event(bytes.fromhex(record["key"]), panel, body.get("message"))):
            raise web.HTTPForbidden()
        nonce, route, payload = item
        if route == "core/button/input":
            raise web.HTTPForbidden()
        if self.challenges.get(panel) != nonce or self.record(panel) is not record:
            return web.json_response({"challenge": self.challenge_for(panel), "retry": True},
                                     headers={"Cache-Control": "no-store"})
        next_nonce = self.challenges[panel] = secrets.token_hex(16)
        online = self.available(panel)
        self.last_seen[panel] = time.monotonic()
        restarted = False
        if route == "probe/availability" and re.fullmatch(rb"online:[a-f0-9]{8}", payload):
            restarted = self.boot.get(panel) != payload
            self.boot[panel] = payload
            if restarted:
                self.reset_remote_challenge(panel)
            if panel not in self.pair_events and self.observe_address:
                self.observe_address(panel, record, request.remote)
        # A fresh authenticated state also proves the callback when the boot message was lost.
        if panel in self.pair_events and (route in {"core/page/state", "core/button/states",
                "core/switch-sync/state", "core/network/address", "core/brightness/state",
                "core/sleep/state", "core/temperature/state", "core/illuminance/state"} or
                (route == "probe/availability" and self.boot.get(panel) == payload)):
            self.pair_events[panel][0].set()
        if waiting := self.replies.get(panel):
            expected, predicate, future = waiting
            if route == expected and not future.done() and predicate(payload):
                future.set_result(payload)
        if panel not in self.pending:
            if not online or restarted:
                self.receive(panel, "probe/availability", b"online")
            if (route == "core/emoji/get" and panel in self.data["panels"]
                    and panel not in self.emoji_pending):
                self.emoji_pending.add(panel)
                self.hass.async_create_task(self._reply_emoji(panel, record, payload))
            if panel in self.data["panels"] and route in {
                "core/media/favorite", "core/page/state", "core/sleep/state", "core/button/state", "core/button/states",
                "core/switch-sync/state", "core/brightness/state", "core/temperature/state", "core/illuminance/state",
                "core/auto-dim/state", "core/rear-light/state", "core/incidents/dismiss", "core/pin/result",
            }:
                self.receive(panel, route, payload)
        return web.json_response({"challenge": next_nonce}, headers={"Cache-Control": "no-store"})

    async def _reply_emoji(self, panel, record, header):
        """Read off the event loop and serialize with other commands to this owner."""
        try:
            payload = await self.hass.async_add_executor_job(emoji_reply, header)
            async with self.lock(panel):
                if payload and self.record(panel) is record and panel not in self.pending:
                    await self._post_command(panel, record, "core/emoji/set", payload)
        except (ClientError, TimeoutError, ValueError, OSError):
            LOGGER.debug("Emoji reply unavailable, panel will retry", exc_info=True)
        finally:
            self.emoji_pending.discard(panel)

    async def actions(self, request):
        panel = request.match_info["panel"]
        record = self.record(panel)
        if not record:
            raise web.HTTPNotFound()
        peer = web.WebSocketResponse(heartbeat=15, max_msg_size=55, compress=False)
        await peer.prepare(request)
        challenge = secrets.token_bytes(16)
        key = sign(bytes.fromhex(record["key"]), b"BP-ACTIONS/1 " + panel.encode() + challenge)
        encryption = AESGCM(sign(key, b"\x04"))
        try:
            await peer.send_bytes(b"\x01" + challenge)
            message = await peer.receive(timeout=2.5)
            if message.type != WSMsgType.BINARY or not hmac.compare_digest(message.data, b"\x02" + sign(key, b"\x02")):
                return peer
            if self.record(panel) is not record:
                return peer
            old = self.peers.get(panel)
            self.peers[panel] = peer
            if old:
                await old.close()
            await peer.send_bytes(b"\x03" + sign(key, b"\x03"))
            if panel in self.pair_events:
                self.pair_events[panel][1].set()
            async for message in peer:
                if message.type != WSMsgType.BINARY or self.record(panel) is not record or self.peers.get(panel) is not peer:
                    break
                frame = message.data
                if len(frame) not in (40, 41, 42, 43, 54, 55) or frame[0] != 4:
                    break
                try:
                    payload = encryption.decrypt(frame[1:13], frame[13:], frame[:1])
                except InvalidTag:
                    break
                decoded = decode_input(payload)
                if decoded is None:
                    break
                *_, boot, sequence = decoded
                if panel in self.pending:
                    continue
                previous = self.receipts.get(panel)
                if not previous or previous[:2] != (record["key"], boot) or sequence > previous[2]:
                    self.receive(panel, "core/button/input", payload)
                    self.receipts[panel] = (record["key"], boot, sequence)
                await peer.send_bytes(b"\x05" + sign(key, b"\x05" + frame))
        except (TimeoutError, ConnectionError):
            pass
        finally:
            if self.peers.get(panel) is peer:
                self.peers.pop(panel, None)
                if panel in self.pair_events:
                    self.pair_events[panel][1].clear()
            await peer.close()
        return peer

    def lock(self, panel):
        return self.locks[panel]

    async def forget(self, panel, *, keep_retry=False):
        """Close the current peer and revoke unfinished pairing on explicit removal."""
        if not keep_retry:
            for address, saved in list(self.retries.items()):
                if saved[0]["id"] == panel:
                    self._discard_retry(address)
            await self._sync_retries()
        if peer := self.peers.pop(panel, None):
            await peer.close()
        for cache in (self.challenges, self.remote_challenges, self.boot, self.last_seen, self.receipts):
            cache.pop(panel, None)

    def reset_remote_challenge(self, panel):
        """Read a fresh command challenge on the next request to the panel."""
        self.remote_challenges.pop(panel, None)

    async def pairing_identity(self, address, timeout=None):
        endpoint = f"http://{address}:8081/studio/pair"
        options = {"timeout": ClientTimeout(total=timeout)} if timeout is not None else {}
        async with self.session.get(endpoint, allow_redirects=False, **options) as response:
            if response.status != 200:
                raise ValueError("Open de beveiligde koppelmodus op het paneel.")
            return checked_panel(json.loads(await read_limited(response, 1024)), MINIMUM_BUILD)

    async def discover_pairing_panels(self, host, prefix=24):
        """Check subnet replies and retain direct detection for nearby older firmware."""
        host = local_ipv4(host)
        network = IPv4Network(f"{host}/{prefix}", strict=False)
        if self.discovery_lock.locked():
            raise ValueError("Er wordt al gezocht naar Button+-panelen.")

        async def probe(address):
            try:
                info = await self.pairing_identity(address, timeout=1)
            except (ClientError, TimeoutError, OSError, ValueError, TypeError):
                return None
            if self.record(info["id"]):
                return None
            return {"id": info["id"], "mac": info["mac"], "address": address, "firmware": info["firmware"]}

        panels = {}
        async with self.discovery_lock:
            replies = await discover_addresses(host, network)
            # Never enumerate a large LAN. Only the compatibility pass visits silent hosts.
            nearby = network if network.prefixlen >= 24 else IPv4Network(f"{host}/24", strict=False)
            candidates = list(replies)
            candidates.extend(ip for address in nearby.hosts()
                              if (ip := str(address)) != host and ip not in replies)
            for index in range(0, len(candidates), 48):
                for panel in await asyncio.gather(*(probe(address) for address in candidates[index:index + 48])):
                    if panel:
                        panels.setdefault(panel["id"], panel)
        return list(panels.values())

    async def confirm_unpaired(self, address):
        address = local_ipv4(address)
        endpoint = f"http://{address}:{COMMAND_PORT}/buttonplus/v1/challenge"
        try:
            async with self.session.get(endpoint, allow_redirects=False, timeout=1.8):
                return False
        except ClientConnectorError as error:
            return isinstance(error.os_error, ConnectionRefusedError)
        except (ClientError, TimeoutError, OSError):
            return False

    def _discard_retry(self, address):
        """Release a temporary credential on expiry, replacement or success."""
        saved = self.retries.pop(address, None)
        if saved:
            saved[2].cancel()

    def resumable_panels(self, host):
        """Return discovery metadata only, without retry keys or setup codes."""
        return [{**{field: record[field] for field in ("id", "mac", "address", "firmware")}, "resume": True}
                for record, target, _, _, expires in self.retries.values()
                if target == host and expires > time.time()]

    async def restore_retries(self, store, host):
        """Load unexpired, controller-bound failures from the private HA store."""
        self.retry_store = store
        items = await store.async_load() or []
        if not isinstance(items, list):
            await store.async_remove()
            return
        for item in items[:8]:
            try:
                record = item["record"]
                address = local_ipv4(record["address"])
                key = record["key"]
                expires = item["expires"]
                if (item["host"] != host or not 0 < expires - time.time() <= 600
                        or not re.fullmatch(r"[a-f0-9]{6}", record["id"])
                        or not re.fullmatch(r"(?:[a-f0-9]{2}:){5}[a-f0-9]{2}", record["mac"])
                        or not record["mac"].replace(":", "").endswith(record["id"])
                        or not re.fullmatch(r"0\.3\.\d+", record["firmware"])
                        or record["transport"] != "http" or not MAC.fullmatch(key)
                        or not isinstance(record["name"], str) or not 0 < item["web"] <= 65535
                        or self.data["panels"].get(record["id"], {}).get("key") == key):
                    continue
                self._remember_retry(record, host, item["web"], expires)
                self.retry_saved.add(address)
            except (TypeError, KeyError, ValueError):
                continue
        if len(items) != len(self.retries):
            await self._sync_retries(force=True)

    async def _sync_retries(self, *, force=False):
        """Write only failed sessions, dropping successful and expired records."""
        if self.retry_store is None or not (force or self.retry_saved):
            return
        self.retry_saved.intersection_update(self.retries)
        items = [{"record": record, "host": host, "web": web, "expires": expires}
                 for address, (record, host, _, web, expires) in self.retries.items()
                 if address in self.retry_saved]
        if items:
            await self.retry_store.async_save(items)
        else:
            await self.retry_store.async_remove()

    async def _expire_retry(self, address, record):
        """Serialize expiry with pairing so an older timer cannot erase a new key."""
        async with self.pair_lock:
            if self.retries.get(address, (None,))[0] is record:
                self._discard_retry(address)
                await self._sync_retries()

    def _remember_retry(self, record, host, web_port, expires=None):
        """Keep only confirmed credentials in memory, never the setup code."""
        for address, (old, _, _, _, _) in list(self.retries.items()):
            if old["id"] == record["id"] or address == record["address"]:
                self._discard_retry(address)
        if len(self.retries) >= 8:
            self._discard_retry(next(iter(self.retries)))
        address = record["address"]
        expires = expires or time.time() + 600
        timer = asyncio.get_running_loop().call_later(expires - time.time(),
            lambda: self.hass.async_create_task(self._expire_retry(address, record)))
        self.retries[address] = (record, host, timer, web_port, expires)

    async def _link_report(self, record):
        """Verify the direct, owner-only TCP report without relying on callbacks."""
        panel = record["id"]
        key = bytes.fromhex(record["key"])
        base = self.endpoint(record)
        timeout = ClientTimeout(total=3)
        try:
            nonce = await self.request_challenge(base, timeout)
            if int(record["firmware"].split(".")[-1]) < 390:
                return "old"
            message = encode_command(key, panel, nonce, "core/link/check", bytes([1]))
            async with self.session.post(f"{base}/command", data=message, timeout=timeout,
                                         allow_redirects=False) as response:
                if response.status != 200:
                    return "rejected"
                reply = (await read_limited(response, 101)).decode("ascii")
            if re.fullmatch(nonce + r"\.[0-4]{3}\.[a-f0-9]{64}", reply) and hmac.compare_digest(
                    reply[37:], http_mac(key, "link", panel, reply[:36]).hex()):
                return reply[33:36]
            return "invalid"
        except (ClientError, ValueError, TimeoutError, OSError):
            return "unknown"

    async def _offer(self, info, record, host, web_port, code, stage):
        """Send a single offer and retain it only after verified confirmation."""
        configuration = {"http": True, "host": host, "port": PORT, "token": record["key"],
                         "actionPort": ACTION_PORT, "webPort": web_port}
        payload, expected = await self.hass.async_add_executor_job(encrypt_offer, info, code, configuration)
        if stage:
            await stage(record)
        endpoint = f"http://{record['address']}:8081/studio/pair"
        async with self.session.post(endpoint, data=payload, allow_redirects=False,
                                     headers={"Content-Type": CONTENT_TYPE}) as response:
            if response.status != 202:
                raise ValueError("Koppeling geweigerd. Open CONFIG opnieuw en controleer de code.")
            reply = json.loads(await read_limited(response, 1024))
        confirmation = reply.get("confirmation") if isinstance(reply, dict) else None
        if not isinstance(confirmation, str) or not hmac.compare_digest(expected, confirmation):
            raise ValueError("De cryptografische bevestiging van het paneel klopt niet.")
        if not stage:
            self._remember_retry(record, host, web_port)
            # Supersede any failed offer for this address or panel immediately.
            if self.retry_saved:
                self.retry_saved.discard(record["address"])
                await self._sync_retries(force=True)

    async def pair(self, panel_ip, host_ip, code, name, register, expected_id=None, verify=None, expected_mac=None, stage=None):
        """Complete a new pairing or resume its confirmed connection without another CONFIG."""
        panel_ip, host_ip = local_ipv4(panel_ip), local_ipv4(host_ip)
        async with self.pair_lock:
            retry = code == "@retry" and not stage
            web_port = getattr(getattr(self.hass, "http", None), "server_port", None) or 8123
            if retry:
                saved = self.retries.get(panel_ip)
                if not saved or saved[1] != host_ip or saved[4] <= time.time():
                    raise ValueError("Open CONFIG opnieuw en gebruik een nieuwe installatiecode.")
                record, _, _, web_port, _ = saved
                info = record
            else:
                info = await self.pairing_identity(panel_ip)
                record = {"id": info["id"], "mac": info["mac"], "address": panel_ip,
                          "firmware": info["firmware"], "transport": "http",
                          "name": (name.strip() or f"Button+ {info['id']}")[:80], "key": secrets.token_hex(32)}
            panel = info["id"]
            if (expected_id and panel != expected_id) or (expected_mac and info["mac"] != expected_mac):
                raise ValueError("Het IP-adres hoort bij een ander Button+-paneel.")
            if verify:
                await verify(panel)
            async with self.lock(panel):
                if retry and self.retries.get(panel_ip) is not saved:
                    raise ValueError("Open CONFIG opnieuw en gebruik een nieuwe installatiecode.")
                await self.forget(panel, keep_retry=True)
                ready = self.pair_events[panel] = (asyncio.Event(), asyncio.Event())
                self.pending[panel] = record
                try:
                    if not retry:
                        await self._offer(info, record, host_ip, web_port, code, stage)
                    try:
                        async with asyncio.timeout(40):
                            while not all(event.is_set() for event in ready):
                                await asyncio.gather(*(event.wait() for event in ready))
                    except TimeoutError:
                        report = await self._link_report(record)
                        if not all(event.is_set() for event in ready) or panel not in self.peers:
                            if stage:
                                raise ValueError(f"Controleer de verbinding met {host_ip} op TCP {PORT} en {ACTION_PORT}.")
                            self.retry_saved.add(panel_ip)
                            await self._sync_retries()
                            flags = f"{int(ready[0].is_set())}{int(panel in self.peers)}"
                            raise ValueError(f"[BP-LINK {host_ip} {web_port} {PORT} {ACTION_PORT} {report} {flags}]") from None
                    inventory = await self.inventory_locked(panel)
                    record["controllerAddress"] = host_ip
                    await register(record, inventory)
                    self._discard_retry(panel_ip)
                    await self._sync_retries()
                finally:
                    self.pair_events.pop(panel, None)
                    self.pending.pop(panel, None)
                    if self.record(panel) is not record:
                        await self.forget(panel, keep_retry=True)
                self.receive(panel, "probe/availability", b"online")
                return record

    async def request_challenge(self, base, timeout, live=False, with_batch_support=False, with_artwork=False):
        challenge = "live/challenge" if live else "challenge"
        async with self.session.get(f"{base}/{challenge}", timeout=timeout, allow_redirects=False) as response:
            nonce = (await read_limited(response, 32)).decode("ascii", errors="replace")
            if response.status != 200 or not NONCE.fullmatch(nonce):
                raise ValueError("Het paneel gaf geen geldige HTTP-uitdaging.")
            if with_artwork:
                return nonce, response.headers.get("X-ButtonPlus-Artwork") == "1"
            return (nonce, response.headers.get("X-ButtonPlus-Value-Batch") == "1") if with_batch_support else nonce

    @staticmethod
    def endpoint(record):
        return f"http://{record['address']}:{COMMAND_PORT}/buttonplus/v1"

    async def value_batch_locked(self, panel, record, payload, *, live=False, nonce=None, route="core/values/batch"):
        """Require a matching receipt and distinguish atomic value rejection from other failures."""
        base, key = self.endpoint(record), bytes.fromhex(record["key"])
        timeout = ClientTimeout(total=3)
        cached = None if live else self.remote_challenges.pop(panel, None)
        nonce = nonce or cached
        for attempt in range(3):
            try:
                nonce = nonce or await self.request_challenge(base, timeout, live=live)
                direction = "live" if live else "command"
                body = encode_command(key, panel, nonce, route, payload, direction=direction)
                nonce = None
                async with self.session.post(f"{base}/{direction}", data=body, timeout=timeout,
                                             allow_redirects=False) as response:
                    if response.status == 200:
                        receipt = (await read_limited(response, 49)).decode("ascii", errors="replace")
                        parts = receipt.split(".")
                        if len(parts) != 2 or not NONCE.fullmatch(parts[0]) or parts[1] != payload[4:12].hex():
                            raise ValueError("Het paneel gaf geen geldige bevestiging voor het waardepakket.")
                        if not live:
                            self.remote_challenges[panel] = parts[0]
                        return parts[0]
                    if response.status == 422 and route == "core/values/batch":
                        raise RejectedValues()
                    if response.status not in (409, 503):
                        raise ValueError(f"Waardepakket geweigerd (HTTP {response.status}).")
            except (ClientError, TimeoutError) as error:
                nonce = None
                if attempt == 2:
                    raise ReplyTimeout("Geen bevestiging voor het waardepakket.") from error
            if attempt < 2:
                await asyncio.sleep(.05)
        raise ReplyTimeout("Het paneel heeft het waardepakket niet bevestigd.")

    async def send_live_values(self, panel, record, records):
        """Deliver authorized fields, identifying any that remain unconfirmed."""
        if not records:
            return
        local_ipv4(record["address"])
        async with self.lock(panel):
            nonce, supported = await self.request_challenge(
                self.endpoint(record), ClientTimeout(total=3), live=True, with_batch_support=True)
            if supported:
                async def send(payload):
                    """Each rejection consumes the last challenge just like a receipt."""
                    nonlocal nonce
                    current, nonce = nonce, None
                    nonce = await self.value_batch_locked(panel, record, payload, live=True, nonce=current)

                pending = set(range(len(records)))
                async for index in deliver_values(panel, record["token"], records, send, self.rejected_values, direct=True):
                    pending.remove(index)
                if pending:
                    raise RejectedValues({int.from_bytes(records[i][1:3], "little") if not records[i][0]
                                          else records[i][0] for i in pending})
                return
        for payload in records:
            await self.send_live(panel, record, legacy_record(payload))

    async def send_live(self, panel, record, payload):
        if not isinstance(panel, str) or not re.fullmatch(r"[a-f0-9]{6}", panel) or not 0 < len(payload) <= 196:
            raise ValueError("Ongeldige rechtstreekse paneelwaarde.")
        address = local_ipv4(record["address"])
        key, base = bytes.fromhex(record["key"]), self.endpoint({"address": address})
        if len(key) != 32:
            raise ValueError("Ongeldige sleutel voor rechtstreekse paneelwaarden.")
        timeout = ClientTimeout(total=3)
        async with self.lock(panel):
            for attempt in range(3):
                nonce = await self.request_challenge(base, timeout, live=True)
                body = encode_command(key, panel, nonce, "core/values/set", payload, direction="live")
                async with self.session.post(f"{base}/live", data=body, timeout=timeout, allow_redirects=False) as response:
                    if response.status == 202:
                        next_nonce = (await read_limited(response, 32)).decode("ascii", errors="replace")
                        if NONCE.fullmatch(next_nonce) and next_nonce != nonce:
                            return
                        raise ValueError("Het paneel gaf geen geldige bevestiging voor de livewaarde.")
                    if response.status not in (409, 503):
                        raise ValueError(f"Rechtstreekse paneelwaarde geweigerd (HTTP {response.status}).")
                if attempt < 2:
                    await asyncio.sleep(.05)
        raise ValueError("De HTTP-uitdaging van het paneel is verlopen.")

    async def _post_command(self, panel, record, route, payload, address=None):
        key = bytes.fromhex(record["key"])
        base = self.endpoint(record if address is None else {"address": local_ipv4(address)})
        response_timeout = ClientTimeout(total=8 if route == "core/wifi/scan" else 3.5)
        for _ in range(3):
            nonce = self.remote_challenges.pop(panel, None) if address is None else None
            nonce = nonce or await self.request_challenge(base, response_timeout)
            body = encode_command(key, panel, nonce, route, payload)
            async with self.session.post(f"{base}/command", data=body, timeout=response_timeout,
                                         allow_redirects=False) as response:
                if response.status in (409, 503):
                    await asyncio.sleep(.05)
                    continue
                if response.status != 202:
                    raise ValueError(f"Paneelopdracht geweigerd (HTTP {response.status}).")
                nonce = (await read_limited(response, 32)).decode("ascii", errors="replace")
                if address is None and NONCE.fullmatch(nonce):
                    self.remote_challenges[panel] = nonce
            return
        raise ValueError("De HTTP-uitdaging van het paneel is verlopen.")

    async def command(self, panel, route, payload, reply, predicate, timeout=3, *, address=None):
        record = self.record(panel)
        if not record:
            raise ValueError("Koppel het paneel eerst met de vijftekencode.")
        if not ROUTE.fullmatch(route) or not 0 < len(payload) <= MAX_PAYLOAD or panel in self.replies:
            raise ValueError("Ongeldige of gelijktijdige HTTP-paneelopdracht.")
        future = asyncio.get_running_loop().create_future()
        self.replies[panel] = reply, predicate, future
        try:
            await self._post_command(panel, record, route, payload, address)
            return await asyncio.wait_for(future, timeout)
        except (ClientError, TimeoutError) as error:
            if future.done() and not future.cancelled():
                return future.result()
            raise ReplyTimeout(f"Geen paneelantwoord op {route}.") from error
        finally:
            self.replies.pop(panel, None)
            future.cancel()

    async def _standby_clock_loop(self):
        while True:
            await asyncio.sleep(3600)
            await asyncio.gather(*(self._sync_standby_clock(panel) for panel in tuple(self.data["panels"])))

    async def _sync_standby_clock(self, panel):
        lock = self.lock(panel)
        if lock.locked() or not self.available(panel):
            return
        async with lock:
            record = self.record(panel)
            if not record or has_panel_clock(self.data.get("applied", {}).get(panel), panel):
                return
            timezone = self.data.get("settings", {}).get("timeZone") or self.hass.config.time_zone
            try:
                zone = ZoneInfo(timezone)
            except (ValueError, ZoneInfoNotFoundError):
                zone = ZoneInfo(self.hass.config.time_zone)
            now = datetime.now(zone)
            seconds = now.hour * 3600 + now.minute * 60 + now.second
            try:
                await self._post_command(panel, record, "core/sleep/clock", struct.pack("<I", seconds))
            except (ClientError, OSError, ValueError):
                LOGGER.debug("Could not correct the standby clock for Button+ panel %s", panel)

    async def wifi(self, panel, token, payload=None, *, diagnostics=False):
        """Read a cached survey, request a manual scan or change the station."""
        async with self.lock(panel):
            if payload is None:
                reply = await self.command(panel, "core/wifi/scan", token + b"\x01" if diagnostics else token, "core/wifi/networks",
                                           lambda data: data.startswith(token), timeout=8)
                result = json.loads(reply[4:])
                return {"diagnostics": result} if diagnostics else result

            def matches(data):
                return len(data) == 21 and data.startswith(token)

            result = await self.command(panel, "core/wifi/set", payload, "core/wifi/status", matches, timeout=52)
            if result[4] != 1:
                raise ValueError("Wifi kon niet worden gewijzigd. Het paneel probeert het vorige netwerk opnieuw.")
            address = local_ipv4(result[5:].split(b"\0", 1)[0].decode("ascii"))
            result = await self.command(panel, "core/wifi/confirm", token, "core/wifi/status",
                                        lambda data: matches(data) and data[4] > 1, timeout=52, address=address)
            if result[4] != 2 or result[5:].split(b"\0", 1)[0].decode("ascii") != address:
                raise ValueError("Wifi kon niet worden gewijzigd. Het paneel probeert het vorige netwerk opnieuw.")
            return {"address": address}

    async def status(self, panel):
        for attempt in range(2):
            try:
                return await self.command(panel, "core/design/get", b"\0", "core/design/state", lambda data: len(data) == 8)
            except ReplyTimeout:
                if attempt:
                    raise

    async def probe_info_locked(self, panel, *, address=None):
        request_id = secrets.token_hex(8)
        payload = json.dumps({"requestId": request_id}).encode()

        def matches(data):
            try:
                return json.loads(data).get("requestId") == request_id
            except (AttributeError, ValueError, UnicodeError):
                return False

        data = await self.command(panel, "probe/info/get", payload, "probe/info/result", matches, address=address)
        return json.loads(data)

    async def ethernet(self, panel, action, mode, token):
        """Query or try an Ethernet mode through the paired owner's command channel."""
        async with self.lock(panel):
            if action == "ethernet-status":
                diagnostics = await self.probe_info_locked(panel)
                diagnostics.pop("requestId", None)
                diagnostics.pop("ok", None)
                return diagnostics
            confirm = action == "ethernet-confirm"
            if type(token) is not int or not 1 <= token <= 0xffffffff or (
                    not confirm and (action != "ethernet-set" or type(mode) is not int or not 0 <= mode <= 4)):
                raise ValueError("Ongeldige Ethernet-instelling.")
            record = self.record(panel)
            if not record:
                raise ValueError("Het paneel moet rechtstreeks gekoppeld zijn.")
            payload = struct.pack("<I", token)
            if not confirm:
                payload += bytes([mode])
            await self._post_command(panel, record, "core/ethernet/confirm" if confirm else "core/ethernet/set", payload)
            return {"accepted": True}

    async def firmware_version(self, panel):
        async with self.lock(panel):
            firmware = (await self.probe_info_locked(panel)).get("firmware")
        if not isinstance(firmware, str) or not re.fullmatch(r"0\.3\.\d+", firmware):
            raise ValueError("Het paneel gaf geen geldige firmwareversie terug.")
        return firmware

    async def inventory(self, panel):
        async with self.lock(panel):
            return await self.inventory_locked(panel)

    async def hardware_state_locked(self, panel):
        return await self.command(panel, "core/hardware/get", b"\0", "core/hardware/state",
                                  lambda data: len(data) in (6, 8) and data[0] == 1)

    async def hardware_report(self, panel):
        async with self.lock(panel):
            diagnostics = await self.probe_info_locked(panel)
            hardware = await self.hardware_state_locked(panel)
        diagnostics.pop("requestId", None)
        diagnostics.pop("ok", None)
        return {"id": panel, "firmware": diagnostics.get("firmware"), "slotCount": len(hardware) - 2,
                "initializedDisplays": hardware[1], "diagnostics": diagnostics,
                "connectors": [{"id": index, "type": kind} for index, kind in enumerate(hardware[2:]) if kind]}

    async def inventory_locked(self, panel):
        hardware = await self.hardware_state_locked(panel)
        status = await self.status(panel)
        return {"connectors": [{"id": index, "type": kind} for index, kind in enumerate(hardware[2:]) if kind],
                "designToken": status[:4].hex(), "designSize": struct.unpack_from("<I", status, 4)[0]}

    async def archive(self, panel, *, kind=0, limit=ARCHIVE_MAX):
        nonce = secrets.token_bytes(4)
        data = bytearray()
        total = None
        while total is None or len(data) < total:
            request = bytes([kind]) + nonce + struct.pack("<I", len(data))
            reply = await self.command(panel, "core/design/archive/get", request, "core/design/archive/state",
                                       lambda packet: len(packet) >= 13 and packet[:9] == request)
            size = struct.unpack_from("<I", reply, 9)[0]
            if size > limit or total not in (None, size) or len(data) + len(reply) - 13 > size or (
                len(reply) == 13 and len(data) < size
            ):
                raise ValueError("Het paneel gaf een ongeldig ontwerp-archief terug.")
            total = size
            data.extend(reply[13:])
        return data

    async def upload(self, panel, token, wire):
        await self.upload_bulk(panel, "design", token + wire)

    async def upload_bulk(self, panel, kind, payload, *, writer=None, nonce=None):
        """Use one authenticated body per image, preserving separate owner and live permissions."""
        live = kind == "live-art"
        artwork = live or kind == "artwork"
        if artwork and (not 21 < len(payload) <= 230421 or not writer):
            raise ValueError("Ongeldige media-afbeelding.")
        record = writer if live else self.record(panel)
        key, base = bytes.fromhex(record["key"]), self.endpoint(record)
        if not live:
            cached = self.remote_challenges.pop(panel, None)
            nonce = cached if artwork else None
        for attempt in range(2):
            if attempt and not artwork:
                await asyncio.sleep(1.5)
            try:
                if not nonce or attempt:
                    nonce = await self.request_challenge(base, ClientTimeout(total=5), live=True) if live else (
                        await self.request_challenge(base, ClientTimeout(total=5)))
                iv = secrets.token_bytes(12)
                size = len(payload)
                bound = f"BP-BULK/1 {panel}{nonce}.{kind}.{iv.hex()}.{size}".encode()
                headers = {"Content-Type": CONTENT_TYPE, "X-BP-Kind": kind, "X-BP-Challenge": nonce,
                           "X-BP-IV": iv.hex(), "X-BP-Authorization": sign(key, bound).hex()}
                async with self.session.post(f"{base}/upload", headers=headers, data=aes(key).encrypt(iv, payload, None),
                                             timeout=ClientTimeout(total=12 if artwork else 85), allow_redirects=False) as response:
                    if response.status != 202:
                        try:
                            reason = (await read_limited(response, 256)).decode("ascii")
                        except (ValueError, OSError, TimeoutError, ClientError):
                            reason = ""
                        if attempt == 0 and response.status == 408 and reason == "upload_idle_timeout":
                            continue
                        if artwork and not attempt and response.status in (409, 503):
                            continue
                        detail = BULK_ERRORS.get(reason)
                        message = f"Het paneel weigerde de {kind}-upload (HTTP {response.status})."
                        raise ValueError(f"{message} {detail}" if detail else message)
                    receipt = json.loads(await read_limited(response, 256))
                if (not isinstance(receipt, dict) or receipt.get("bytes") != size or
                        not isinstance(receipt.get("challenge"), str) or not NONCE.fullmatch(receipt["challenge"])):
                    raise ValueError("Het paneel gaf een ongeldige ontvangstbevestiging.")
            except (ClientError, TimeoutError, OSError):
                if not artwork or attempt:
                    raise
                continue
            if not live:
                self.remote_challenges[panel] = receipt["challenge"]
            return

    async def deploy_locked(self, panel, wire, before_commit):
        """Wait for the exact active token and size, including a slow flash activation."""
        wire_size = len(wire)
        if not 0 < wire_size <= DESIGN_MAX:
            raise ValueError("Ongeldige ontwerpgrootte.")
        token = struct.pack("<I", secrets.randbelow(0xFFFFFFFF) + 1)
        await self.upload(panel, token, wire)
        del wire
        await before_commit(token.hex())
        async def attempt_commit():
            try:
                ack = await self.command(panel, "core/design/commit", token, "core/design/ack",
                                         lambda data: len(data) == 5 and data[:4] == token, 8)
            except ReplyTimeout:
                return False
            if ack[4]:
                raise ValueError("Het paneel kon het ontwerp niet opslaan.")
            return True

        expected = token + struct.pack("<I", wire_size)
        slow_activation = wire_size >= 128 * 1024
        deadline = asyncio.get_running_loop().time() + 90
        commit_timed_out = not await attempt_commit()
        may_retry_commit = commit_timed_out
        read_timed_out = False
        check = 0
        while True:
            try:
                state = await self.status(panel)
            except ReplyTimeout:
                state = None
                read_timed_out = True
            if state is not None and state[:4] == token:
                if state != expected:
                    raise ValueError("De actieve ontwerpversie is niet bevestigd door het paneel.")
                return token.hex()
            if asyncio.get_running_loop().time() >= deadline or (not slow_activation and check >= 3):
                break
            if state is not None and may_retry_commit:
                may_retry_commit = False
                commit_timed_out = not await attempt_commit()
            await asyncio.sleep(1 if slow_activation else .5)
            check += 1
        if read_timed_out or commit_timed_out:
            raise ValueError("Studio kon de plaatsing nog niet bevestigen. Controleer de actieve configuratie op het paneel.")
        raise ValueError("De actieve ontwerpversie is niet bevestigd door het paneel.")

"""Expose compatible registered rooms and use the native media group services."""
import asyncio
from math import isfinite
from urllib.parse import unquote

from . import sonos_group_mute
from homeassistant.components.media_player.const import MediaPlayerEntityFeature

from .catalogue import source_parts
from . import bluos_favorites, media_favorites

PLATFORMS = {"bluesound", "sonos", "heos", "linkplay", "music_assistant"}
MAX_PEERS = 30
JOIN_EVENT = 32
LEAVE_EVENT = 192


def group_event(kind):
    return JOIN_EVENT <= kind < JOIN_EVENT + MAX_PEERS or LEAVE_EVENT <= kind < LEAVE_EVENT + MAX_PEERS


def group_numbers(players):
    members = {}
    for player, peers in players.items():
        for peer in peers:
            if peer == player:
                continue
            group = members.get(player, {player})
            for member in members.get(peer, {peer}):
                group.add(member)
                members[member] = group
            members[player] = group
    groups, numbers = {}, {}
    for player in players:
        if player in members:
            group = id(members[player])
            numbers[player] = groups.setdefault(group, len(groups) + 1)
    return numbers


class MediaGroups:
    def __init__(self, hass, registry):
        self.hass, self.registry = hass, registry
        self.lock = asyncio.Lock()

    def player(self, entity):
        entry = self.registry.async_get(entity)
        state = self.hass.states.get(entity)
        if (not entry or entry.disabled_by or entry.platform not in PLATFORMS or not state or
                state.state in {"unknown", "unavailable"} or
                not int(state.attributes.get("supported_features") or 0) & MediaPlayerEntityFeature.GROUPING):
            return None, state
        return entry.platform, state

    @staticmethod
    def members(state):
        items = state.attributes.get("group_members")
        return tuple(items) if isinstance(items, (list, tuple)) and state.entity_id in items else (state.entity_id,)

    def catalogue(self):
        systems = {}
        for state in self.hass.states.async_all("media_player"):
            if platform := self.player(state.entity_id)[0]:
                systems.setdefault(platform, []).append({"id": state.entity_id, "name": state.name[:120]})
        return {player["id"]: [peer for peer in players if peer["id"] != player["id"]][:MAX_PEERS]
                for players in systems.values() for player in players}

    def snapshot(self, entity, peers=None):
        platform, state = self.player(entity)
        options = self.catalogue().get(entity, []) if peers is None else peers
        members = self.members(state) if platform else ()
        return [{**peer, "linked": peer["id"] in members if platform and self.player(peer["id"])[0] == platform else None}
                for peer in options]

    def linked_peers(self, entity):
        platform, state = self.player(entity)
        if not platform:
            return []
        return [peer for peer in self.members(state)
                if peer != entity and self.player(peer)[0] == platform]

    def preview_values(self, sources):
        """Project linked peers in the existing editor capability format."""
        result = []
        for source in sources:
            encoded = source.split("|", 1)[1]
            parts = source_parts(unquote(encoded))
            if parts and parts[1].startswith("state.media_player."):
                result.append({"id": encoded, "value": self.linked_peers(parts[2])})
        return result

    async def mute(self, entity, action):
        """Recheck the current membership under the shared group lock before issuing one service call."""
        async with self.lock:
            state = self.hass.states.get(entity)
            if not state or action not in {"on", "off", "toggle"}:
                raise ValueError("Ongeldige Sonos-groepsactie.")
            members, muted = sonos_group_mute.snapshot(self.hass, self.registry, state)
            if muted is None:
                raise ValueError("De Sonos-groep is niet beschikbaar.")
            target = not muted if action == "toggle" else action == "on"
            await self.hass.services.async_call("media_player", "volume_mute",
                {"entity_id": members, "is_volume_muted": target}, blocking=True)

    async def control(self, entity, operation, value, allowed=None, adjust=None):
        """Apply one action to the group confirmed by its current coordinator and members."""
        if operation == "volume-repeat" and self.lock.locked():
            return {}
        async with self.lock:
            platform, state = self.player(entity)
            members = self.members(state) if platform else ()
            if len(members) < 2:
                raise ValueError("Deze speler is niet meer gekoppeld aan een groep.")
            coordinator = members[0]
            current = [self.player(member) for member in members]
            if any(owner != platform for owner, _ in current) or allowed is not None and not set(members) <= allowed:
                raise ValueError("Een of meer spelers van deze groep zijn niet beschikbaar voor dit paneel.")
            if operation == "favorite" and value:
                await media_favorites.play_group(self.hass, self.registry, entity, coordinator, value)
                return {"favoriteStarted": True}
            if operation in ("volume", "volume-repeat"):
                try:
                    step = int(value)
                except (TypeError, ValueError):
                    step = 0
                if not step or abs(step) > 100:
                    raise ValueError("Ongeldige volumestap.")
                await self.adjust_volume(platform, coordinator, members, current, step, adjust)
                return {}
            service = {"play": "media_play", "pause": "media_pause", "playback": "media_play_pause", "previous": "media_previous_track",
                       "next": "media_next_track"}.get(operation)
            if service is None:
                raise ValueError("Ongeldige groepsbediening.")
            await self.hass.services.async_call("media_player", service, {"entity_id": coordinator}, blocking=True)
            return {}

    async def adjust_volume(self, platform, coordinator, members, current, step, adjust):
        """Use the native group adjustment when available, otherwise adjust verified members."""
        _, player = media_favorites.registered_player(self.hass, self.registry, coordinator)
        if player and platform == "sonos" and (soco := getattr(getattr(player, "speaker", None), "soco", None)):
            def sonos_volume():
                group = soco.group
                if not group or len(group.members) != len(members) or group.coordinator != soco:
                    raise ValueError("De Sonos-groep is gewijzigd.")
                return group.set_relative_volume(step)
            return await self.hass.async_add_executor_job(sonos_volume)
        if player and platform == "bluesound" and (origin := media_favorites.bluos_origin(player)):
            reported = await bluos_favorites.xml(self.hass, f"{origin}/Volume")
            try:
                level = int(reported.text)
            except (TypeError, ValueError):
                level = -1
            if reported.tag != "volume" or not 0 <= level <= 100:
                raise ValueError("Het actuele groepsvolume is niet beschikbaar.")
            target = min(100, max(0, level + step))
            return await bluos_favorites.set_volume(self.hass, origin, target, grouped=True)
        if not adjust:
            raise ValueError("Het groepsvolume is niet beschikbaar.")
        for _, state in current:
            level = state.attributes.get("volume_level")
            features = int(state.attributes.get("supported_features") or 0)
            if not isinstance(level, (int, float)) or not isfinite(level) or not features & MediaPlayerEntityFeature.VOLUME_SET:
                raise ValueError("Het actuele groepsvolume is niet beschikbaar.")
        results = await asyncio.gather(*(
            adjust(f"adjust|ha-entity:{member}|volume_set.{member}|{step}") for member in members
        ), return_exceptions=True)
        if any(isinstance(result, Exception) for result in results):
            raise ValueError("Een of meer spelers hebben het groepsvolume niet bevestigd.")

    async def change(self, entity, peer, join):
        async with self.lock:
            platform, state = self.player(entity)
            peer_platform, peer_state = self.player(peer)
            if not platform or peer_platform != platform or entity == peer:
                raise ValueError("Kies een compatibele kamer.")
            members = self.members(state)
            if (peer in members) == join:
                return
            coordinator = members[0]
            if join:
                other = self.members(peer_state)
                if other[0] == peer and len(other) > 1:
                    raise ValueError("Deze kamer is de hoofdspeler van een andere groep.")
                # Only use a coordinator the same controller recognizes as a compatible entity.
                if self.player(coordinator)[0] != platform:
                    raise ValueError("De hoofdspeler van deze groep is niet beschikbaar.")
                await self.hass.services.async_call("media_player", "join", {
                    "entity_id": coordinator, "group_members": [peer],
                }, blocking=True)
            else:
                await self.hass.services.async_call("media_player", "unjoin", {
                    "entity_id": entity if peer == coordinator else peer,
                }, blocking=True)

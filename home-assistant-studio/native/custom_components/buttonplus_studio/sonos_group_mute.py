"""Resolve a Sonos group from registered Home Assistant entities at the time of use."""
from homeassistant.components.media_player.const import MediaPlayerEntityFeature

KIND = "sonos_group_mute"


def supports(entry, state):
    """Offer group mute only on Sonos players with mute control."""
    return bool(entry and getattr(entry, "platform", None) == "sonos" and state and
                int(state.attributes.get("supported_features") or 0) & MediaPlayerEntityFeature.VOLUME_MUTE)


def members_of(state):
    """Reject malformed member lists before using them as service targets."""
    members = state.attributes.get("group_members") or [state.entity_id]
    if (not isinstance(members, (list, tuple)) or state.entity_id not in members or
            not all(isinstance(item, str) and item.startswith("media_player.") for item in members)):
        return ()
    return tuple(dict.fromkeys(members))


def snapshot(hass, registry, state):
    """Return all visible members and their combined mute flag, or unknown during regrouping."""
    members = members_of(state)
    if not members:
        return (), None
    expected = set(members)
    values = []
    for entity in members:
        entry, item = registry.async_get(entity), hass.states.get(entity)
        if (not supports(entry, item) or entry.disabled_by or entry.hidden_by or
                item.state in {"unavailable", "unknown"} or
                set(members_of(item)) != expected or
                not isinstance(item.attributes.get("is_volume_muted"), bool)):
            return (), None
        values.append(item.attributes["is_volume_muted"])
    return list(members), all(values)


def anchors(entity, before, after):
    """Refresh a group's sources when any member changes its mute state or membership."""
    if not entity.startswith("media_player."):
        return set()
    def signature(state):
        """Limit invalidations to fields that determine the combined flag."""
        if not state:
            return None
        attrs = state.attributes
        return (attrs.get("group_members"), attrs.get("is_volume_muted"),
                attrs.get("supported_features"), state.state in {"unknown", "unavailable"})
    if signature(before) == signature(after):
        return set()
    return {entity} | {peer for state in (before, after) if state
                       for peer in members_of(state)}

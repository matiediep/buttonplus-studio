"""Read and update a single locally owned panel without changing other designs."""

from copy import deepcopy
from hashlib import sha256
import json

LIBRARY = ("screens", "modules", "pageTemplates", "backgroundAssets", "palette")
OWNER_FIELDS = ("id", "name", "demo", "dirty", "lastSave", "initialDeployPending",
                "initialDesignSignature", "starterBase", "controller")


def wire(state):
    return json.dumps(state, separators=(",", ":"), ensure_ascii=False, sort_keys=True).encode()


def revision(state):
    return sha256(wire(state)).hexdigest()


def project(source, panel_id, archive_state):
    """Project the panel design and PIN templates available for a new connection."""
    panel = next((entry for entry in source["panels"]
                  if entry["id"] == panel_id and not entry.get("demo")), None)
    if panel is None:
        raise ValueError("Paneel niet gevonden.")
    reachable = archive_state(source, panel)
    editing = {key: value for key, value in panel.items()
               if key not in OWNER_FIELDS[3:]}
    state = {"version": 1, "panels": [editing], "globalElements": reachable.get("globalElements", []),
             **{field: reachable.get(field, []) for field in LIBRARY}}
    used_templates = {template["id"] for template in state["pageTemplates"]}
    state["pageTemplates"] = [*state["pageTemplates"], *(template for template in source.get("pageTemplates", [])
                              if template["kind"] == "pin" and template["id"] not in used_templates)]
    return state


def read(source, panel_id, owner, archive_state, known_revision=None):
    state = project(source, panel_id, archive_state)
    version = revision(state)
    metadata = {"panelId": panel_id, "owner": owner, "revision": version}
    return {**metadata, "unchanged": True} if version == known_revision else {**metadata, "state": state}


def merge(source, panel_id, incoming, expected_revision, archive_state):
    previous = project(source, panel_id, archive_state)
    if expected_revision != revision(previous):
        raise ValueError("Dit paneelontwerp is elders gewijzigd. Open de nieuwste versie.")
    if (not isinstance(incoming, dict) or incoming.get("version") != 1
            or set(incoming) - {"version", "panels", "globalElements", *LIBRARY}
            or not isinstance(incoming.get("panels"), list) or len(incoming["panels"]) != 1
            or not isinstance(incoming["panels"][0], dict) or incoming["panels"][0].get("id") != panel_id
            or incoming.get("globalElements", []) != previous["globalElements"]
            or len(wire(incoming)) > 4 * 1024 * 1024):
        raise ValueError("Ongeldig ontwerp voor dit paneel.")

    others = [archive_state(source, panel) for panel in source["panels"]
              if panel["id"] != panel_id and not panel.get("demo")]
    result = deepcopy(source)
    index = next(i for i, panel in enumerate(result["panels"]) if panel["id"] == panel_id)
    original = result["panels"][index]
    editing = {key: deepcopy(value) for key, value in incoming["panels"][0].items()
               if key not in OWNER_FIELDS}
    editing.update({key: original[key] for key in OWNER_FIELDS if key in original})
    result["panels"][index] = editing
    for field in LIBRARY:
        if not isinstance(incoming.get(field), list) or len(incoming[field]) > 100:
            raise ValueError("Ongeldige ontwerpbibliotheek.")
        editable = {item["id"] for item in previous[field]}
        shared = {item["id"] for state in others for item in state.get(field, [])}
        entries = {item["id"]: item for item in result.get(field, [])}
        seen = set()
        for item in incoming[field]:
            if not isinstance(item, dict) or not isinstance(item.get("id"), str) or item["id"] in seen:
                raise ValueError("Ongeldig of dubbel ontwerp-ID.")
            identifier = item["id"]
            seen.add(identifier)
            if identifier in entries and entries[identifier] == item:
                continue
            if identifier in entries and (identifier not in editable or identifier in shared):
                raise ValueError("Dit onderdeel wordt gedeeld. Maak eerst een kopie voor dit paneel.")
            entries[identifier] = deepcopy(item)
        if entries or field in source:
            result[field] = list(entries.values())
    return result

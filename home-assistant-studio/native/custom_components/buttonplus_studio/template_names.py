"""Names are unique within a library. Template and page references use IDs."""

import re
from unicodedata import normalize

NAME_LIMIT = 80
NAME_CONFLICT = "Er bestaat al een paginasjabloon met deze naam."
# Match the shared editor's ECMAScript whitespace, including a leading BOM.
SPACE = re.compile(r"[\u0009-\u000D\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF]+")


def name_key(name):
    return normalize("NFC", SPACE.sub(" ", normalize("NFC", name)).strip(" ").lower())


def name_prefix(name, length):
    units = name.encode("utf-16-le")
    return units[:length * 2].decode("utf-16-le", errors="ignore")


def unique_name(name, reserved):
    number = 2
    while True:
        suffix = f" ({number})"
        candidate = re.sub(SPACE.pattern + r"$", "", name_prefix(name, NAME_LIMIT - len(suffix))) + suffix
        if name_key(candidate) not in reserved:
            return candidate
        number += 1


def templates_in(state):
    templates = state.get("pageTemplates", [])
    if not isinstance(templates, list) or len(templates) > 100:
        raise ValueError("Ongeldige paginasjablonen.")
    identifiers = set()
    for template in templates:
        if (not isinstance(template, dict)
                or not isinstance(identifier := template.get("id"), str) or not identifier.strip()
                or identifier in identifiers or len(identifier.encode("utf-16-le")) > 198
                or not isinstance(name := template.get("name"), str) or not name_key(name)
                or len(name.encode("utf-16-le")) > NAME_LIMIT * 2):
            raise ValueError("Ongeldig of dubbel paginasjabloon.")
        identifiers.add(identifier)
    return templates


def require_unique_template_names(state):
    templates = templates_in(state)
    if len({name_key(template["name"]) for template in templates}) != len(templates):
        raise ValueError(NAME_CONFLICT)


def normalize_template_names(state, preferred_ids=(), existing=()):
    templates = templates_in(state)
    linked = {page.get("templateId") for panel in state.get("panels", [])
              for page in panel.get("pages", [])}
    linked.update(item.get("detail") for item in templates
                  if item["id"] in linked and item.get("kind") == "list")
    preferred = set(preferred_ids)
    taken = {name_key(template["name"]) for template in existing if isinstance(template.get("name"), str)}
    reserved = taken | {name_key(template["name"]) for template in templates}
    changed = False
    for template in sorted(templates, key=lambda item: (
            0 if item["id"] in preferred else 1 if item["id"] in linked else 2)):
        key = name_key(template["name"])
        if key in taken:
            template["name"] = unique_name(template["name"], reserved)
            key = name_key(template["name"])
            reserved.add(key)
            changed = True
        taken.add(key)
    return changed

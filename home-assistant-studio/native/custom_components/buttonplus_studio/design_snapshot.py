"""Design snapshots and panel configuration archives shared by Studio features."""
import hashlib
import json
import re
import struct
import zlib

ACTION_FIELDS = {
    "click": "actions",
    "double": "doubleActions",
    "triple": "tripleActions",
    "longpress": "longpressActions",
}


def compact(value):
    """Encode a Studio document as compact UTF-8 JSON."""
    return json.dumps(value,ensure_ascii=False,separators=(",",":")).encode()



def screen_routes(face):
    """Yield the screen destinations declared by a button face."""
    for field in ACTION_FIELDS.values():
        for action in face.get(field, []):
            if isinstance(action, str) and (match := re.fullmatch(r"screen\|([^|]+)(?:\|(current|screen))?", action)):
                yield match.groups()



def linked_screens(face):
    """Return the screens referenced by a button face."""
    return {target for target, _mode in screen_routes(face)}



def contextual_screen_faces(state):
    """Return the faces eligible for screen-specific button actions."""
    screens = {screen["id"]: screen.get("mainButtons") for screen in state["screens"]}
    faces = [*state["modules"], *(face for face in screens.values() if face is not None)]
    return [screens[target] or {"actions": ["none", "none"]}
            for target, mode in {route for face in faces for route in screen_routes(face)}
            if target in screens and (mode == "screen" or
                                       mode is None and (screens[target] or {}).get("useOnAlternate") is True)]



def prune_unused_starter(state, panel):
    """Remove generated starter items that no other layout uses."""
    prefix = f"starter-{panel}-"
    roles = r"(?:x-)*(?:(?:fixed-)?(?:home|media|lamp|heat|weather|energy|menu-[0-3])|bar-[1-3]|energy-back)"

    def generated(identifier):
        """Identify generated starter items for this panel."""
        return identifier.startswith(prefix) and re.fullmatch(roles, identifier[len(prefix):])

    pages = [page for item in state["panels"] if item["id"] != panel for page in item["pages"]]
    templates = state.get("pageTemplates", [])
    template_ids = {page.get("templateId") for page in pages}
    template_ids.update(item.get("detail") for item in templates if item.get("kind") == "list")
    templates = [item for item in templates if not generated(item["id"]) or item["id"] in template_ids]
    layouts = [*pages, *(item for item in templates if item.get("kind") in ("fixed", "switch"))]
    module_ids = {identifier for layout in layouts
                  for identifier in [*layout.get("modules", []), *layout.get("parkedModules", {}).values()]}
    module_ids.update(identifier for group in state.get("moduleGroups", []) for identifier in group["moduleIds"])
    modules = [item for item in state["modules"] if not generated(item["id"]) or item["id"] in module_ids]
    screens = {item["id"]: item for item in state["screens"]}
    screen_ids = {identifier for identifier in screens if not generated(identifier)}
    screen_ids.update(layout.get("screen") for layout in layouts)
    screen_ids.update(identifier for group in state.get("screenGroups", []) for identifier in group["screenIds"])
    screen_ids.update(identifier for element in state.get("globalElements", [])
                      for identifier in element.get("hiddenOnScreens", []))
    for module in modules:
        screen_ids.update(linked_screens(module))
    pending = list(screen_ids)
    while pending:
        targets = linked_screens(screens.get(pending.pop(), {}).get("mainButtons") or {}) - screen_ids
        screen_ids.update(targets)
        pending.extend(targets)
    state.update(screens=[item for item in screens.values() if item["id"] in screen_ids],
                 modules=modules, pageTemplates=templates)



def panel_template_ids(state, panel_id):
    """Find the page templates used by pages, list details and PIN routes."""
    panel = next((entry for entry in state.get("panels", []) if entry["id"] == panel_id), {})
    identifiers = {page["templateId"] for page in panel.get("pages", []) if page.get("templateId")}
    for page in panel.get("pages", []):
        for link in page.get("navigation", {}).values():
            pin = link.get("pin") if isinstance(link, dict) else None
            if pin and pin.get("templateId"):
                identifiers.add(pin["templateId"])
    identifiers.update(template["detail"] for template in state.get("pageTemplates", [])
                       if template["id"] in identifiers and template.get("kind") == "list" and template.get("detail"))
    return identifiers



def panel_archive_state(state, panel):
    """Project a design onto the panel and its required library assets."""
    screens={page.get("screen") for page in panel["pages"]}
    modules={item for page in panel["pages"] for item in page["modules"]+list(page.get("parkedModules",{}).values())}
    requested=panel_template_ids(state, panel["id"])
    templates=state.get("pageTemplates", [])
    templates=[item for item in templates if item["id"] in requested]
    for template in templates:
        if template["kind"] in ("fixed", "switch"):
            screens.add(template.get("screen"))
            modules.update(template.get("modules", []))
    faces={item["id"]:(item.get("mainButtons") or {}) for item in state["screens"]}
    queue=[*screens]

    for module in state["modules"]:
        if module["id"] in modules:
            queue.extend(linked_screens(module) - screens)
    for identifier in queue:
        screens.add(identifier)
        queue.extend(linked_screens(faces.get(identifier, {})) - set(queue))
    filtered={**state,"panels":[panel],"screens":[item for item in state["screens"] if item["id"] in screens],
              "modules":[item for item in state["modules"] if item["id"] in modules]}
    filtered.pop("moduleGroups", None)
    if "backgroundAssets" in state:
        backgrounds = {screen.get("backgroundId") for screen in filtered["screens"]}
        backgrounds.update(item for module in filtered["modules"] for item in module.get("backgroundIds", []))
        elements = [*state.get("globalElements", []),
                    *(item for screen in filtered["screens"] for item in screen.get("elements", []))]
        backgrounds.update(element.get("imageAssetId") for element in elements)
        filtered["backgroundAssets"] = [asset for asset in state["backgroundAssets"] if asset["id"] in backgrounds]
    if "pageTemplates" in state:
        filtered["pageTemplates"]=templates
    return filtered



def encode_archive(state, panel, icons, values, revision, base, local_page_routes=False, context_buttons=None, controller_id=None, switches=(), sorted_presets=False):
    """Encode the panel configuration and bindings as a firmware archive record."""
    filtered = panel_archive_state(state, panel)
    controller = {"kind": "desktop", "host": "home-assistant"}
    if controller_id:
        controller["id"] = controller_id
    plain=compact({"format":"buttonplus-panel-config","version":1,"panelId":panel["id"],"state":filtered,
                   "controller":controller,"customIcons":icons,
                   "bindings":{"values":values,"switches":list(switches),"sortedCoverPresets":sorted_presets,"localPageRoutes":local_page_routes,"contextButtons":context_buttons or {},"pageCount":sum(bool(page["enabled"]) for page in panel["pages"])}})
    encoded=zlib.compress(plain)
    if len(plain)>4*1024*1024 or len(encoded)+45>512*1024:
        raise ValueError("Het herstelarchief is te groot.")
    archive=b"\x01"+struct.pack("<I",revision)+base+struct.pack("<I",len(plain))+hashlib.sha256(plain).digest()+encoded
    return b"\x08\0\0"+struct.pack("<I",len(archive))+archive



def read_desktop_archive(archive, panel):
    """Read a verified configuration archive owned by Desktop."""
    if len(archive) < 46 or archive[0] != 1 or not struct.unpack_from("<I", archive, 1)[0]:
        return False
    expected = struct.unpack_from("<I", archive, 9)[0]
    if not 0 < expected <= 4 * 1024 * 1024:
        return False
    try:
        decoder = zlib.decompressobj()
        plain = decoder.decompress(archive[45:], expected + 1)
        if (len(plain) != expected or not decoder.eof or decoder.unused_data
                or hashlib.sha256(plain).digest() != archive[13:45]):
            return False
        value = json.loads(plain)
    except (ValueError, zlib.error):
        return False
    if (isinstance(value, dict) and value.get("format") == "buttonplus-panel-config"
            and value.get("version") == 1 and value.get("panelId") == panel
            and value.get("controller") == {"kind": "desktop"}):
        return value
    return False

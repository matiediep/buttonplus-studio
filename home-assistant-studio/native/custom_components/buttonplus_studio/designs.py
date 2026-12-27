"""Home Assistant draft, revision and shared workspace management."""
from copy import deepcopy

from . import panel_workspace
from .design_compiler import separate_legacy_pages, validate_draft
from .design_snapshot import ACTION_FIELDS, compact, panel_archive_state, panel_template_ids
from .energy_prices import PRICE_FIELDS, price_template_id, tariffs
from .template_names import normalize_template_names, require_unique_template_names


def remove_retired_page_group_data(state):
    """Remove unsupported page group data from a Studio design."""
    for panel in state.get("panels", []):
        panel.pop("pageGroups", None)
    main_buttons = (screen.get("mainButtons") for screen in state.get("screens", []))
    for buttons in (*state.get("modules", []), *main_buttons):
        if not isinstance(buttons, dict):
            continue
        for field in ACTION_FIELDS.values():
            actions = buttons.get(field)
            if isinstance(actions, list) and any(isinstance(action, str) and action.startswith("group|") for action in actions):
                buttons[field] = ["none" if isinstance(action, str) and action.startswith("group|") else action for action in actions]



class Designs:
    """Own editing and consistency of Home Assistant's stored Studio designs."""

    def __init__(self, studio):
        """Use the Studio controller's existing lock, persistence and placement ports."""
        self.studio = studio

    def normalize_loaded(self):
        """Normalize the existing format after loading it and indicate a revised draft."""
        data = self.studio.data
        remove_retired_page_group_data(data["state"])
        data.setdefault("placements", {})
        preferred = {identifier for panel, snapshot in data["applied"].items()
                     for identifier in panel_template_ids(snapshot.get("state") or {}, panel)}
        if normalize_template_names(data["state"], preferred):
            data["revision"] += 1
            return True
        return False

    async def upgrade_pages(self):
        """Keep the original workspace in the previous-backup slot alongside the new draft."""
        data = self.studio.data
        if data.get("independentPagesV1"):
            return False
        state = data["state"]
        if any(panel.get("pages") for panel in state["panels"]):
            state = await separate_legacy_pages(state, data["icons"])
        previous = self.studio.backups.export()
        if state != data["state"]:
            data["revision"] += 1
        data.update(state=state, beforeConfigurationImport=previous, independentPagesV1=True)
        return True

    def check(self, body):
        """Reject a stale Studio revision before mutating live state."""
        if str(body.get("expectedRevision")) != str(self.studio.data["revision"]):
            raise ValueError("De configuratie is elders gewijzigd. Herlaad Button+ Studio voordat je opnieuw opslaat.")

    def placed_template_ids(self, panel):
        """Find templates referenced by confirmed and pending placements."""
        return set().union(*(panel_template_ids(self.studio.data.get(key, {}).get(panel, {}).get("state", {}), panel)
                             for key in ("applied", "placements")))

    def read_workspace(self, panel_id, known_revision=None):
        """Return the local draft projection for a shared workspace."""
        state = self.studio.data["state"]
        owner = {"kind": "home-assistant", "id": self.studio.entry.entry_id}
        result = panel_workspace.read(state, panel_id, owner, panel_archive_state, known_revision)
        result["designSupport"] = self.studio.design_support()
        result["deviceChoices"] = True
        if not result.get("unchanged"):
            result["panelStatus"] = next(panel for panel in self.studio.public_panels() if panel["id"] == panel_id)
            result["customIcons"] = self.studio.data["icons"]
        return result

    async def save(self, body, *, workspace):
        """Validate and save an editor revision or a shared panel workspace."""
        data = self.studio.data
        async with self.studio.edit:
            if self.studio.placement.resetting_panel():
                raise ValueError("Wacht tot de paneelbewerking klaar is.")
            if workspace:
                if body.get("expectedOwner") != {"kind": "home-assistant", "id": self.studio.entry.entry_id}:
                    raise ValueError("Het ontwerp van dit paneel staat op een andere installatie. Open het ontwerp opnieuw.")
                state = panel_workspace.merge(data["state"], body["panelId"],
                                              body["state"], body.get("expectedRevision"), panel_archive_state)
            else:
                self.check(body)
                state = body["state"]
            if (not isinstance(state, dict) or state.get("version") != 1 or len(compact(state)) > 4 * 1024 * 1024
                or any(not isinstance(state.get(key),list) for key in ("screens","modules","panels","palette"))):
                raise ValueError("Ongeldig Button+ Studio-ontwerp.")
            ids = {panel["id"] for panel in data["state"]["panels"]}
            if any(panel["id"] not in ids for panel in state["panels"]):
                raise ValueError("Koppel fysieke panelen eerst.")
            for panel in state["panels"]:
                delay = panel.get("homeReturnSeconds", 0)
                if type(delay) is not int or not 0 <= delay <= 86400:
                    raise ValueError("Vul een heel aantal seconden tussen 0 en 86400 in.")
            remove_retired_page_group_data(state)
            if workspace:
                panel_workspace.project(state, body["panelId"], panel_archive_state)
            require_unique_template_names(state)
            checked_revision = data["revision"]
            checked_icons = data["icons"]
            async with self.studio.compiler_slot:
                state = await validate_draft(state, checked_icons)
            if data["revision"] != checked_revision or data["icons"] is not checked_icons:
                raise ValueError("Het ontwerp of de iconen zijn intussen gewijzigd. Probeer opnieuw.")
            previous = data["state"]
            remaining_templates = {template["id"] for template in state.get("pageTemplates", [])}
            removed_templates = {template["id"] for template in previous.get("pageTemplates", [])} - remaining_templates
            if removed_templates and any(removed_templates & self.placed_template_ids(panel["id"])
                                         for panel in previous["panels"]):
                raise ValueError("Dit paginasjabloon staat nog op een paneel. Plaats eerst een ontwerp zonder dit sjabloon.")
            old_prices = {template["id"]: tariffs(template) for template in previous.get("pageTemplates", [])
                          if template.get("kind") == "energy"}
            live_changes = {template["id"] for template in state.get("pageTemplates", [])
                            if template.get("kind") == "energy"
                            and old_prices.get(template["id"], (None,) * len(PRICE_FIELDS)) != tariffs(template)}
            previous_applied = deepcopy(data["applied"])
            previous_validation = data.get("validatedDesignRevision")
            data["state"] = state
            revision = data["revision"]
            data["revision"] += 1
            data["validatedDesignRevision"] = data["revision"]
            affected = []
            previous_templates = {template["id"]: template for template in previous.get("pageTemplates", [])}
            next_templates = {template["id"]: template for template in state.get("pageTemplates", [])}
            changed_templates = {key for key in previous_templates.keys() | next_templates.keys()
                                 if previous_templates.get(key) != next_templates.get(key)}

            def draft_without_templates(draft):
                """Compare designs while accounting for the changed template references."""
                return {**draft, "pageTemplates": [],
                        "panels": [{**{key: value for key, value in panel.items() if key != "dirty"},
                                    "pages": [{key: value for key, value in page.items()
                                               if key not in ("screen", "modules") or page.get("templateId") not in changed_templates}
                                              for page in panel["pages"]]}
                                   for panel in draft["panels"]]}

            if changed_templates and draft_without_templates(state) == draft_without_templates(previous):
                for panel in state["panels"]:
                    identifier = panel["id"]
                    applied = data["applied"].get(identifier, {})
                    if (applied.get("revision") == revision
                            and not changed_templates & panel_template_ids(state, identifier)):
                        applied["revision"] = data["revision"]
            if live_changes:
                def layout(design):
                    """Compare the layout independently of live price settings."""
                    return {**design,
                            "panels": [{key: value for key, value in panel.items() if key != "dirty"}
                                       for panel in design["panels"]],
                            "pageTemplates": [{key: value for key, value in template.items()
                                               if key not in PRICE_FIELDS}
                                              for template in design.get("pageTemplates", [])]}

                only_prices = layout(state) == layout(previous)
                for panel in state["panels"]:
                    applied = data["applied"].get(panel["id"], {})
                    template_ids = {price_template_id(binding.get("source"))
                                    for binding in applied.get("values", [])}
                    if live_changes & template_ids:
                        affected.append(panel["id"])
                    used = {page.get("templateId") for page in panel.get("pages", [])}
                    if (only_prices and applied.get("revision") == revision
                            and live_changes & used <= template_ids):
                        applied["revision"] = data["revision"]
            try:
                await self.studio.save()
            except BaseException:
                data["state"] = previous
                data["revision"] = revision
                data["applied"] = previous_applied
                if previous_validation is None:
                    data.pop("validatedDesignRevision", None)
                else:
                    data["validatedDesignRevision"] = previous_validation
                raise
            response = self.read_workspace(body["panelId"]) if workspace else None
        for panel in affected:
            self.studio.queue_values(panel)
        if workspace:
            return response
        return {"saved": True, "syncRevision": str(data["revision"]), "publication": self.studio.public_panels()}

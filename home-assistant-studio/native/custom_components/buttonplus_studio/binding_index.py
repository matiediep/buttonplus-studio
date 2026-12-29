"""A projection of the source dependencies of one deployed design."""
from collections import defaultdict

from .catalogue import room_id
from .panel_clock import has_panel_clock
from .values import BATTERY_SOURCES, CLOCK_SOURCES


class BindingIndex:
    """Map Home Assistant state events and source changes to displayed bindings."""

    def __init__(self, studio, panel, design, dependencies):
        """Project the non-local bindings of the given design snapshot."""
        self.design = design
        self.rows = []
        self.cameras = []
        self.dependencies = set()
        self.row_dependencies = {}
        self.by_source = defaultdict(set)
        self.by_entity = defaultdict(set)
        self.by_area = defaultdict(set)
        self.battery = set()
        local_clock = has_panel_clock(design, panel)
        for row in design.get("values", ()):
            if row.get("mediaArt"):
                if row["mediaArt"].get("preference") == "camera" and not row.get("peerId"):
                    self.cameras.append(row)
                continue
            if row.get("panelLocal") or (local_clock and row.get("source") in CLOCK_SOURCES):
                continue
            position = len(self.rows)
            self.rows.append(row)
            self.row_dependencies[id(row)] = sources = dependencies(row)
            for source in sources:
                self.by_source[source].add(position)
                self.dependencies.add(source)
        for source in self.dependencies:
            if entity := studio.entity_for(source):
                self.by_entity[entity].add(source)
            if area := room_id(source.split("|")[0]):
                self.by_area[area].add(source)
            if source in BATTERY_SOURCES:
                self.battery.add(source)

    def sources_for(self, rows):
        """Return the memoized source dependencies of the selected rows."""
        return {source for row in rows for source in self.row_dependencies[id(row)]}

    def select(self, fields, sources):
        """Return affected rows in their original design order."""
        if sources is None:
            rows = self.rows
        else:
            positions = {position for source in sources for position in self.by_source.get(source, ())}
            rows = [self.rows[position] for position in sorted(positions)]
        return rows if fields is None else [row for row in rows if row["id"] in fields]

"""Persist design content separately from controller and placement metadata."""
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import re
from tempfile import NamedTemporaryFile


VERSION = re.compile(r"[a-f0-9]{64}")
COLLECTIONS = ("applied", "placements", "previousDesigns")


def is_reference(value):
    return isinstance(value, dict) and isinstance(value.get("designVersion"), str) and VERSION.fullmatch(value["designVersion"])


class DesignVersions:
    def __init__(self, storage_path):
        self.storage = Path(storage_path)
        self.directory = self.storage.with_name(self.storage.name + ".designs")
        self.retained = None

    @staticmethod
    def map_states(data, convert):
        mapped = {**data, "state": convert(data["state"])}
        for key in COLLECTIONS:
            if key in data:
                mapped[key] = {panel: {**entry, "state": convert(entry["state"])} if "state" in entry else entry
                               for panel, entry in data[key].items()}
        return mapped

    def file(self, revision):
        return self.directory / (revision + ".json")

    def load(self, data):
        loaded = {}

        def expand(reference):
            if not is_reference(reference):
                return reference
            revision = reference["designVersion"]
            if revision not in loaded:
                loaded[revision] = json.loads(self.file(revision).read_text(encoding="utf-8"))
            state = deepcopy(loaded[revision])
            metadata = reference.get("panelMetadata", {})
            for panel in state["panels"]:
                panel.update(metadata.get(panel["id"], {}))
            return state

        return self.map_states(data, expand)

    def prepare(self, data):
        self.directory.mkdir(mode=0o700, parents=True, exist_ok=True)

        def store(state):
            if not isinstance(state, dict) or not isinstance(state.get("panels"), list):
                return state
            fields = ("dirty", "lastSave")
            metadata = {}
            panels = []
            for panel in state["panels"]:
                panels.append({key: value for key, value in panel.items() if key not in fields})
                current = {key: panel[key] for key in fields if key in panel}
                if current:
                    metadata[panel["id"]] = current
            encoded = json.dumps({**state, "panels": panels}, ensure_ascii=False, separators=(",", ":")).encode()
            revision = sha256(encoded).hexdigest()
            path = self.file(revision)
            if not path.exists():
                with NamedTemporaryFile(dir=self.directory, delete=False) as temporary:
                    name = Path(temporary.name)
                    try:
                        temporary.write(encoded)
                        temporary.close()
                        name.replace(path)
                    finally:
                        name.unlink(missing_ok=True)
            return {"designVersion": revision, **({"panelMetadata": metadata} if metadata else {})}

        return self.map_states(data, store)

    def collect(self, encoded):
        retained = set()

        def remember(reference):
            if is_reference(reference):
                retained.add(reference["designVersion"])
            return reference

        self.map_states(encoded, remember)
        if self.retained == retained:
            return
        # Home Assistant's Store can report write failures via its logger. Inspect the
        # persisted index before deleting any version the previous index might reference.
        try:
            persisted = json.loads(self.storage.read_text(encoding="utf-8"))["data"]
            actual = set()

            def read_reference(reference):
                if is_reference(reference):
                    actual.add(reference["designVersion"])
                return reference

            self.map_states(persisted, read_reference)
            if actual != retained:
                return
            for path in self.directory.glob("*.json"):
                if VERSION.fullmatch(path.stem) and path.stem not in retained:
                    path.unlink(missing_ok=True)
        except (OSError, ValueError, KeyError):
            return
        self.retained = retained

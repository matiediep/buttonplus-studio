"""Home Assistant energy dashboard sources for the editor and panels."""
from functools import cache

from .catalogue import numeric
from .values import (
    BATTERY_DEVICE, BATTERY_SOURCES, ENERGY_FLOW_DEVICE, SOLAR_FACTORS, battery_inputs, battery_readings,
    energy_flow_reading, energy_flow_source, solar_reading, solar_source,
)


class EnergySources:
    """Resolve energy dashboard configuration and editor energy projections."""

    def __init__(self, studio):
        """Use the active Home Assistant runtime's energy manager and readers."""
        self.studio = studio

    def entries(self):
        """Read the current energy configuration from the loaded manager."""
        return (self.studio.energy_manager.data or {}).get("energy_sources", [])

    def starter_suggestions(self, devices):
        """Return energy suggestions for a starter layout from one configuration read."""
        entries = self.entries()
        return {"gridPower": self.grid_power_sources(devices, entries),
                "solar": self.starter_solar_sources(devices, entries),
                "automaticBattery": bool(battery_inputs(entries))}

    def battery_inputs(self):
        """Return battery inputs from the energy dashboard."""
        return battery_inputs(self.entries())

    def battery_readings(self):
        """Read and aggregate the configured Home Assistant batteries."""
        def read(entity):
            """Read the value and units of one battery entity."""
            if state := self.studio.hass.states.get(entity):
                return {"value": numeric(state.state), "units": state.attributes.get("unit_of_measurement")}
            return {}

        return battery_readings(self.battery_inputs(), read)

    @staticmethod
    def grid_power_sources(devices, entries):
        """Resolve the single unambiguous grid power source in the catalogue."""
        sensors = {
            cap["id"].split(".", 1)[1]: device["id"] + "|" + cap["id"]
            for device in devices for cap in device["capabilities"]
            if "." in cap["id"] and cap["type"] == "number"
            and (cap.get("units") or "").lower() in {"w", "kw", "mw"}
        }
        choices = []
        for entry in entries:
            if entry["type"] != "grid":
                continue
            config = entry.get("power_config") or {}
            if direct := sensors.get(config.get("stat_rate") or config.get("stat_rate_inverted") or entry.get("stat_rate")):
                choice = {"gridSource": direct, "reverseGrid": bool(config.get("stat_rate_inverted"))}
            elif imported := sensors.get(config.get("stat_rate_from")):
                exported = sensors.get(config.get("stat_rate_to"))
                if not exported or imported == exported:
                    continue
                choice = {"gridSource": imported, "exportSource": exported}
            else:
                continue
            if choice not in choices:
                choices.append(choice)
        return choices[0] if len(choices) == 1 else None

    @staticmethod
    def starter_solar_sources(devices, entries):
        """Select configured solar installations that expose live power."""
        sensors = {
            cap["id"].split(".", 1)[1]: (device["id"] + "|" + cap["id"], cap, device)
            for device in devices for cap in device["capabilities"]
            if "." in cap["id"] and cap["type"] == "number" and cap.get("getable")
            and (cap.get("units") or "").lower() in SOLAR_FACTORS["power"]
        }
        installations = []
        for entry in entries:
            if entry["type"] != "solar" or entry.get("stat_rate") not in sensors:
                continue
            power, cap, device = sensors[entry["stat_rate"]]
            name = (entry.get("name") or cap.get("title") or device["name"]).strip()[:60]
            if name:
                installations.append({"name": name, "power": power})
        return installations

    def preview_devices(self, sources):
        """Project the requested energy values with one read per shared input."""
        @cache
        def read(source):
            """Reuse a source reading across derived capabilities in this response."""
            return self.studio.reading(source, None)

        devices = []
        solar = [{**solar_reading(spec, read), "id": source.split("|", 1)[1], "getable": True}
                 for source in sources if (spec := solar_source(source))]
        if solar:
            devices.append({"id": "studio-solar", "capabilities": solar})

        flows = {source: spec for source in sources if (spec := energy_flow_source(source))}
        requested = {BATTERY_SOURCES[source] for source in sources
                     if isinstance(source, str) and source in BATTERY_SOURCES}
        flow_inputs = {key for _, terms in flows.values() for key, _, _ in terms or ()}
        battery = self.studio.battery_readings() if requested or flow_inputs & BATTERY_SOURCES.keys() else {}
        if requested:
            devices.append({"id": BATTERY_DEVICE, "capabilities": [battery[key] for key in sorted(requested)]})
        if flows:
            def read_flow(source):
                """Resolve a flow input against the battery aggregate or cached readings."""
                return battery[BATTERY_SOURCES[source]] if source in BATTERY_SOURCES else read(source)

            devices.append({"id": ENERGY_FLOW_DEVICE, "capabilities": [
                {**energy_flow_reading(spec, read_flow), "id": source.split("|", 1)[1]}
                for source, spec in flows.items()
            ]})
        return devices

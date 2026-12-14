"""MQTT sources and actions through Home Assistant's configured broker."""

import asyncio
from datetime import datetime, timezone
import json
import math
import re
from urllib.parse import unquote

from homeassistant.components import mqtt
from homeassistant.core import callback
from homeassistant.exceptions import HomeAssistantError

BROKER = "home-assistant-mqtt"
PATH = re.compile(r"[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*")
TOPIC = re.compile(r"[^\x00+#]{1,500}")
INVALID_PATHS = {"__proto__", "prototype", "constructor"}
MAX_PAYLOAD = 16384


def source_config(encoded, *, action=False):
    if not isinstance(encoded, str) or not encoded.startswith("mqtt|") or len(encoded) > 30000:
        return None
    try:
        config = json.loads(unquote(encoded[5:]))
    except ValueError:
        return None
    if not isinstance(config, dict) or config.get("broker") != BROKER:
        return None
    topic = config.get("topic")
    if not isinstance(topic, str) or not topic.strip() or not TOPIC.fullmatch(topic):
        return None
    if action:
        payload = config.get("payload")
        return config if isinstance(payload, str) and len(payload) <= 2000 and config.get("event") in ("click", "longpress") else None
    path = config.get("path")
    fmt = config.get("format")
    if (config.get("type") not in ("number", "text") or not isinstance(path, str) or len(path) > 200
            or fmt not in (None, "plain", "json") or fmt == "json" and not path or fmt == "plain" and path
            or path and (not PATH.fullmatch(path) or INVALID_PATHS.intersection(path.split(".")))):
        return None
    return config


def extract(config, payload):
    try:
        value = payload
        if config["path"]:
            value = json.loads(payload)
            for key in config["path"].split("."):
                if isinstance(value, list) and key.isdecimal():
                    value = value[int(key)]
                else:
                    value = value[key]
        if not isinstance(value, (str, int, float)):
            raise ValueError
        if config["type"] == "number":
            if isinstance(value, bool):
                raise ValueError
            value = float(value)
            if not math.isfinite(value):
                raise ValueError
        else:
            value = (str(value).lower() if isinstance(value, bool) else str(value))[:250]
        return {"value": value}
    except (ValueError, KeyError, TypeError, IndexError, OverflowError):
        return {"value": None, "error": "Het MQTT-bericht bevat geen geldige waarde voor dit veld."}


class MqttSources:
    def __init__(self, hass, changed, incident_changed=None):
        """Connect the existing per-panel and optional incident consumers."""
        self.hass = hass
        self.changed = changed
        self.incident_changed = incident_changed
        self.lock = asyncio.Lock()
        self.listeners = {}
        self.samples = {}
        self.targets = {}

    def connected(self):
        try:
            return mqtt.is_connected(self.hass)
        except (KeyError, AttributeError):
            return False

    def close(self):
        for unsubscribe in self.listeners.values():
            unsubscribe()
        self.listeners.clear()
        self.samples.clear()

    async def sync(self, targets):
        async with self.lock:
            self.targets = targets
            for topic in self.listeners.keys() - targets.keys():
                self.listeners.pop(topic)()
                self.samples.pop(topic, None)
            if not self.connected():
                for topic, panels in targets.items():
                    if None in panels:
                        self.samples.pop(topic, None)
                return
            for topic in sorted(targets.keys() - self.listeners.keys()):
                try:
                    self.listeners[topic] = await mqtt.async_subscribe(self.hass, topic, self.receive)
                except HomeAssistantError:
                    break

    @callback
    def receive(self, message):
        """Routes a broker reading to dependent panels and incident topics."""
        if message.topic in self.targets and isinstance(message.payload, str) and len(message.payload) <= MAX_PAYLOAD:
            sample = (message.payload, datetime.now(timezone.utc).isoformat())
            self.samples[message.topic] = sample
            for panel in self.targets[message.topic]:
                if panel is None and self.incident_changed:
                    self.incident_changed(message.topic, sample)
                elif panel is not None:
                    self.changed(panel)

    def reading(self, config):
        if sample := self.samples.get(config["topic"]):
            return {**extract(config, sample[0]), "at": sample[1]}
        return {"value": None}

    async def preview(self, config):
        if not self.connected():
            return {"connected": False, "value": None}
        result = self.reading(config)
        if "at" in result:
            return {"connected": True, **result}
        received = asyncio.get_running_loop().create_future()

        @callback
        def on_message(message):
            if not received.done() and isinstance(message.payload, str) and len(message.payload) <= MAX_PAYLOAD:
                received.set_result(message.payload)

        unsub = await mqtt.async_subscribe(self.hass, config["topic"], on_message)
        try:
            payload = await asyncio.wait_for(received, 2)
            return {"connected": True, **extract(config, payload), "at": datetime.now(timezone.utc).isoformat()}
        except TimeoutError:
            return {"connected": True, "value": None}
        finally:
            unsub()

    async def publish(self, config):
        if not self.connected():
            raise ValueError("Verbind eerst de MQTT-integratie van Home Assistant met een broker.")
        await mqtt.async_publish(self.hass, config["topic"], config["payload"])

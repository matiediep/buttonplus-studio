"""Set up a Button+ Studio controller in Home Assistant."""
import voluptuous as vol
from homeassistant import config_entries
from .controller_network import _choices, _mode, _lan

DOMAIN = "buttonplus_studio"


class StudioConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Select an automatic, fixed or forwarded callback address."""
    VERSION = 1

    async def async_step_user(self, user_input=None):
        """Create a single controller without prompting for an obvious LAN."""
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()
        choices = await _choices(self.hass)
        if len(choices) == 1 and user_input is None:
            return self._finish(next(iter(choices)), _mode_auto())
        return await self._select(choices, user_input)

    async def async_step_reconfigure(self, user_input=None):
        """Allow explicit changes without deleting panels or designs."""
        return await self._select(await _choices(self.hass), user_input)

    async def _select(self, choices, user_input):
        """Offer the recommended network and a separate manual path."""
        changing = self.source == "reconfigure"
        current = self._get_reconfigure_entry().data if changing else {}
        if not choices or (user_input and user_input["network"] == "manual"):
            return await self.async_step_manual()
        if user_input and user_input["network"] in choices:
            address = user_input["network"]
            if len(choices) == 1:
                return self._finish(address, _mode_auto())
            return self._finish(address, "adapter", choices[address])
        recommended = next(iter(choices))
        labels = {ip: f"{name} · {ip}" for ip, name in choices.items()}
        labels["manual"] = "✎ …"
        default = current.get("address", recommended)
        if default not in choices or (changing and _mode(current) in ("manual", "forward")):
            default = "manual"
        return self.async_show_form(
            step_id="reconfigure" if changing else "user",
            description_placeholders={"recommended": labels[recommended]},
            data_schema=vol.Schema({vol.Required("network", default=default): vol.In(labels)}),
        )

    async def async_step_manual(self, user_input=None):
        """Require deliberate confirmation for NAT and forwarded ports."""
        current = self._get_reconfigure_entry().data if self.source == "reconfigure" else {}
        errors = {}
        if user_input:
            try:
                address = _lan(user_input["address"].strip())
            except ValueError:
                errors["address"] = "invalid_address"
            else:
                return self._finish(address, "forward" if user_input.get("forward") else "manual")
        return self.async_show_form(step_id="manual", errors=errors, data_schema=vol.Schema({
            vol.Required("address", default=current.get("address", "")): str,
            vol.Required("forward", default=_mode(current) == "forward"): bool,
        }))

    def _finish(self, address, mode, adapter=None):
        """Persist the choice and reload only on explicit reconfiguration."""
        data = {"address": address, "network_mode": mode}
        if adapter:
            data["adapter"] = adapter
        if self.source == "reconfigure":
            entry = self._get_reconfigure_entry()
            if entry.data["address"] != address:
                data["previous_address"] = entry.data.get("previous_address", entry.data["address"])
            return self.async_update_reload_and_abort(entry, data_updates=data)
        self._abort_if_unique_id_configured()
        return self.async_create_entry(title="Button+ Studio", data=data)


def _mode_auto():
    """Record whether automatic selection uses HA or the host feed."""
    return "file" if _mode({}) == "file" else "auto"

"""Set up a Button+ Studio controller in Home Assistant."""
import voluptuous as vol
from homeassistant import config_entries
from .pairing import local_ipv4

DOMAIN = "buttonplus_studio"


class StudioConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input=None):
        errors = {}
        if user_input is not None:
            await self.async_set_unique_id(DOMAIN)
            self._abort_if_unique_id_configured()
            try:
                address = local_ipv4(user_input["address"])
            except ValueError:
                errors["address"] = "invalid_address"
            else:
                return self.async_create_entry(title="Button+ Studio",data={"address":address})
        return self.async_show_form(
            step_id="user",
            data_schema=vol.Schema({vol.Required("address"):str}),
            errors=errors,
        )

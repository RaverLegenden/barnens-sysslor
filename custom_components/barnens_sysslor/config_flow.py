"""Config flow – installera via Inställningar → Enheter & tjänster."""
from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import CONF_CHILDREN, CONF_PIN, DEFAULT_PIN, DOMAIN

TITLE = "Barnens Sysslor"


class BarnensSysslorConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            names = [n.strip() for n in user_input[CONF_CHILDREN].replace(";", ",").split(",") if n.strip()]
            pin = user_input[CONF_PIN].strip()
            if not names:
                errors[CONF_CHILDREN] = "no_children"
            elif len({n.lower() for n in names}) != len(names):
                errors[CONF_CHILDREN] = "duplicate_children"
            if not (pin.isdigit() and 4 <= len(pin) <= 8):
                errors[CONF_PIN] = "invalid_pin"
            if not errors:
                return self.async_create_entry(title=TITLE, data={CONF_CHILDREN: names, CONF_PIN: pin})
        return self.async_show_form(
            step_id="user",
            data_schema=vol.Schema({
                vol.Required(CONF_CHILDREN, default=(user_input or {}).get(CONF_CHILDREN, "")): str,
                vol.Required(CONF_PIN, default=(user_input or {}).get(CONF_PIN, DEFAULT_PIN)): str,
            }),
            errors=errors,
        )

    async def async_step_import(self, import_data: dict[str, Any]) -> ConfigFlowResult:
        """Gammal installation via `barnens_sysslor:` i configuration.yaml – befintlig data behålls."""
        return self.async_create_entry(title=TITLE, data={})

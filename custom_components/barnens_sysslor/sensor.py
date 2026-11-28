"""En sparbössa-sensor per barn. Barn som läggs till/tas bort i appen dyker upp/försvinner direkt."""
from __future__ import annotations

from homeassistant.components.sensor import SensorEntity, SensorStateClass
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import payout_open
from .const import (
    DEFAULT_WEEKLY_AMOUNT, DOMAIN, PAYOUT_WEEKDAY, SIGNAL_CHILDREN_CHANGED, SIGNAL_UPDATE,
    WEEKDAY_LONG_SV, WEEKLY_RESET_WEEKDAY,
)


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback) -> None:
    rt = hass.data[DOMAIN]
    known: dict[str, BarnSparbossaSensor] = {}

    @callback
    def sync_children() -> None:
        new = [BarnSparbossaSensor(hass, cid) for cid in rt.children if cid not in known]
        for ent in new:
            known[ent.child_id] = ent
        if new:
            async_add_entities(new)
        registry = er.async_get(hass)
        for cid in [c for c in known if c not in rt.children]:
            ent = known.pop(cid)
            if ent.entity_id and registry.async_get(ent.entity_id):
                registry.async_remove(ent.entity_id)
            else:
                hass.async_create_task(ent.async_remove())

    sync_children()
    entry.async_on_unload(async_dispatcher_connect(hass, SIGNAL_CHILDREN_CHANGED, sync_children))


class BarnSparbossaSensor(SensorEntity):
    _attr_should_poll = False
    _attr_native_unit_of_measurement = "kr"
    _attr_state_class = SensorStateClass.TOTAL
    _attr_icon = "mdi:piggy-bank"

    def __init__(self, hass: HomeAssistant, child_id: str) -> None:
        self.hass = hass
        self.child_id = child_id
        self._attr_unique_id = f"{DOMAIN}_{child_id}_sparbossa"
        # Ger entity_id sensor.<barn>_sparbossa
        self._attr_suggested_object_id = f"{child_id}_sparbossa"

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(async_dispatcher_connect(self.hass, SIGNAL_UPDATE, self._update))

    @callback
    def _update(self) -> None:
        if self.child_id in self.hass.data[DOMAIN].children:
            self.async_write_ha_state()

    @property
    def _child(self) -> dict:
        return self.hass.data[DOMAIN].children[self.child_id]

    @property
    def name(self) -> str:
        return f"{self._child['name']} Sparbössa"

    @property
    def native_value(self) -> int:
        return int(self._child["balance"])

    @property
    def extra_state_attributes(self) -> dict:
        rt = self.hass.data[DOMAIN]
        child = self._child
        target = max(1, int(child.get("goal_target", 1)))
        balance = int(child["balance"])
        chores = [dict(c) for c in rt.chores]
        return {
            "child_id": self.child_id,
            "child_name": child["name"],
            "child_color": child.get("color"),
            "child_icon": child.get("icon"),
            "child_order": list(rt.children).index(self.child_id),
            "goal_name": child.get("goal_name", "Sparmål"),
            "goal_target": child.get("goal_target", 200),
            "progress_percent": max(0, min(100, round(balance / target * 100))),
            "completed_today": list(child.get("completed_today", [])),
            "earned_today": sum(int(v) for v in child.get("paid_today", {}).values()),
            "weekly_tasks": dict(child.get("weekly_tasks", {})),
            "weekly_task_names": rt.task_names,
            "weekly_task_icons": {t["id"]: t["icon"] for t in rt.weekly_tasks},
            "weekly_amount": int(child.get("weekly_amount", DEFAULT_WEEKLY_AMOUNT)),
            "weekly_paid": bool(child.get("weekly_paid")),
            "payout_open": payout_open(),
            "payout_day": WEEKDAY_LONG_SV[PAYOUT_WEEKDAY],
            "weekly_reset_day": WEEKDAY_LONG_SV[WEEKLY_RESET_WEEKDAY],
            "history": list(child.get("history", [])),
            "chores": chores,
            "categories": {k: dict(v) for k, v in rt.categories.items()},
        }

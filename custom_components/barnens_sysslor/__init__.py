"""Barnens Sysslor & Sparbössa – sysslor, veckopeng och sparmål för barn."""
from __future__ import annotations

import asyncio
import copy
from datetime import timedelta
import hashlib
import hmac
import logging
from pathlib import Path
import secrets

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.components.lovelace.const import LOVELACE_DATA
from homeassistant.config_entries import SOURCE_IMPORT, ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_track_time_change
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util
from homeassistant.util import slugify

from .const import (
    CARD_FILE, DEFAULT_CATEGORIES, CHILD_COLORS, CHILD_ICONS, CONF_CHILDREN, CONF_PIN, DEFAULT_CHORES, DEFAULT_PIN,
    DEFAULT_WEEKLY_AMOUNT, DOMAIN, HISTORY_LENGTH, LOCAL_CARD_URL, PAYOUT_WEEKDAY, RESET_HOUR,
    SIGNAL_CHILDREN_CHANGED, SIGNAL_UPDATE, STORAGE_KEY, STORAGE_VERSION, VERSION, WEEKDAY_LONG_SV, WEEKDAY_SV,
    WEEKLY_RESET_WEEKDAY, DEFAULT_WEEKLY_TASKS,
)

_LOGGER = logging.getLogger(__name__)
PLATFORMS = [Platform.SENSOR]
CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)


# ---------------------------------------------------------------------------
# Tidshjälp
# ---------------------------------------------------------------------------

def _logical_date():
    """Dagen byts kl. RESET_HOUR, inte vid midnatt."""
    now = dt_util.now()
    if now.hour < RESET_HOUR:
        now -= timedelta(days=1)
    return now.date()


def _logical_today() -> str:
    return _logical_date().isoformat()


def _current_week_start() -> str:
    """Senaste WEEKLY_RESET_WEEKDAY (idag inräknat) – början på veckopengsveckan."""
    today = _logical_date()
    return (today - timedelta(days=(today.weekday() - WEEKLY_RESET_WEEKDAY) % 7)).isoformat()


def payout_open() -> bool:
    """Veckopengen kan hämtas från PAYOUT_WEEKDAY fram till veckans nollställning."""
    wd = _logical_date().weekday()
    return (wd - WEEKLY_RESET_WEEKDAY) % 7 >= (PAYOUT_WEEKDAY - WEEKLY_RESET_WEEKDAY) % 7


def _add_history(child: dict, text: str, amount: int | None) -> None:
    now = dt_util.now()
    entry = f"{WEEKDAY_SV[now.weekday()]} {now.strftime('%d/%m %H:%M')} – {text}"
    if amount is not None:
        entry += f" ({'+' if amount > 0 else ''}{amount} kr)"
    history = child.setdefault("history", [])
    history.insert(0, entry)
    del history[HISTORY_LENGTH:]


def _hash_pin(pin: str, salt: str) -> str:
    return hashlib.sha256(f"{salt}:{pin}".encode()).hexdigest()


def _valid_pin(pin: str) -> bool:
    return pin.isdigit() and 4 <= len(pin) <= 8


# ---------------------------------------------------------------------------
# Data
# ---------------------------------------------------------------------------

def _new_child(name: str, index: int, task_ids: list[str] | None = None) -> dict:
    return {
        "name": name,
        "color": CHILD_COLORS[index % len(CHILD_COLORS)],
        "icon": CHILD_ICONS[index % len(CHILD_ICONS)],
        "balance": 0,
        "goal_name": "Sparmål",
        "goal_target": 200,
        "completed_today": [],
        "paid_today": {},
        "weekly_tasks": {k: False for k in (task_ids if task_ids is not None else [t["id"] for t in DEFAULT_WEEKLY_TASKS])},
        "weekly_amount": DEFAULT_WEEKLY_AMOUNT,
        "weekly_paid": False,
        "history": [],
    }


def _migrate(data: dict) -> dict:
    """Fyll i saknade fält utan att röra saldo eller egna sysslor."""
    if not data.get("chores"):
        data["chores"] = copy.deepcopy(DEFAULT_CHORES)
    if not data.get("categories"):
        data["categories"] = copy.deepcopy(DEFAULT_CATEGORIES)
    first_cat = next(iter(data["categories"]))
    for chore in data["chores"]:
        if chore.get("category") not in data["categories"]:
            chore["category"] = first_cat
        chore["icon"] = (str(chore.get("icon") or "").strip()
                         or data["categories"][chore["category"]].get("icon", "mdi:check-circle"))
        chore["reward"] = int(chore.get("reward", 10))
        if chore["icon"] == "mdi:sock":  # finns inte i Material Design Icons
            chore["icon"] = "mdi:shoe-print"
    if not data.get("weekly_tasks"):
        data["weekly_tasks"] = copy.deepcopy(DEFAULT_WEEKLY_TASKS)
    task_ids = [t["id"] for t in data["weekly_tasks"]]
    for index, (cid, child) in enumerate(data.setdefault("children", {}).items()):
        for key, value in _new_child(child.get("name") or cid.capitalize(), index, task_ids).items():
            child.setdefault(key, value)
        _sync_tasks(child, task_ids)
    data.setdefault("last_reset", _logical_today())
    data.setdefault("last_weekly_reset", _current_week_start())
    return data


def _sync_tasks(child: dict, task_ids: list[str]) -> None:
    """Barnets veckokrav = exakt de krav som finns, i rätt ordning."""
    old = child.get("weekly_tasks", {})
    child["weekly_tasks"] = {k: bool(old.get(k, False)) for k in task_ids}


class Sysslor:
    """All data och logik för integrationen."""

    def __init__(self, hass: HomeAssistant, store: Store, data: dict) -> None:
        self.hass = hass
        self.store = store
        self.data = data

    @property
    def children(self) -> dict[str, dict]:
        return self.data["children"]

    @property
    def chores(self) -> list[dict]:
        return self.data["chores"]

    @property
    def weekly_tasks(self) -> list[dict]:
        return self.data["weekly_tasks"]

    @property
    def task_ids(self) -> list[str]:
        return [t["id"] for t in self.weekly_tasks]

    @property
    def task_names(self) -> dict[str, str]:
        return {t["id"]: t["title"] for t in self.weekly_tasks}

    async def save(self, children_changed: bool = False) -> None:
        await self.store.async_save(self.data)
        if children_changed:
            async_dispatcher_send(self.hass, SIGNAL_CHILDREN_CHANGED)
        async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    # ---- uppslag ----
    def child(self, child_id: str) -> dict:
        cid = str(child_id).lower().strip()
        if cid not in self.children:
            raise ServiceValidationError(f"Okänt barn: {child_id}")
        return self.children[cid]

    def chore(self, chore_id: str) -> dict:
        chore = next((c for c in self.chores if c["id"] == chore_id), None)
        if chore is None:
            raise ServiceValidationError(f"Okänd syssla: {chore_id}")
        return chore

    @property
    def categories(self) -> dict[str, dict]:
        return self.data["categories"]

    def check_category(self, category: str | None) -> str:
        if not category:
            return next(iter(self.categories))
        if category not in self.categories:
            raise ServiceValidationError(f"Okänd kategori: {category}")
        return category

    # ---- kategorier ----
    async def add_category(self, name: str, icon: str | None) -> str:
        name = name.strip()
        if len(name) < 2:
            raise ServiceValidationError("Skriv ett namn på kategorin")
        if any(c["name"].lower() == name.lower() for c in self.categories.values()):
            raise ServiceValidationError(f"Det finns redan en kategori som heter \"{name}\"")
        base = slugify(name) or "kategori"
        cat_id, n = base, 2
        while cat_id in self.categories:
            cat_id, n = f"{base}_{n}", n + 1
        self.categories[cat_id] = {"name": name, "icon": (icon or "").strip() or "mdi:shape"}
        await self.save()
        return cat_id

    async def update_category(self, category_id: str, name: str | None, icon: str | None) -> None:
        cat = self.categories.get(category_id)
        if cat is None:
            raise ServiceValidationError(f"Okänd kategori: {category_id}")
        if (name or "").strip():
            name = name.strip()
            if any(k != category_id and c["name"].lower() == name.lower() for k, c in self.categories.items()):
                raise ServiceValidationError(f"Det finns redan en kategori som heter \"{name}\"")
            cat["name"] = name
        if (icon or "").strip():
            cat["icon"] = icon.strip()
        await self.save()

    async def delete_category(self, category_id: str) -> None:
        """Tar bort kategorin och dess sysslor."""
        if category_id not in self.categories:
            raise ServiceValidationError(f"Okänd kategori: {category_id}")
        if len(self.categories) <= 1:
            raise ServiceValidationError("Det måste finnas minst en kategori")
        gone = {c["id"] for c in self.chores if c["category"] == category_id}
        self.data["chores"] = [c for c in self.chores if c["category"] != category_id]
        for child in self.children.values():
            child["completed_today"] = [c for c in child["completed_today"] if c not in gone]
        del self.categories[category_id]
        await self.save()

    # ---- PIN ----
    def set_pin(self, pin: str) -> None:
        if not _valid_pin(pin):
            raise ServiceValidationError("PIN-koden måste vara 4–8 siffror")
        salt = secrets.token_hex(8)
        self.data["pin_salt"] = salt
        self.data["pin_hash"] = _hash_pin(pin, salt)

    def check_pin(self, pin: str) -> bool:
        if "pin_hash" not in self.data:
            return False
        return hmac.compare_digest(_hash_pin(str(pin), self.data["pin_salt"]), self.data["pin_hash"])

    # ---- barn ----
    async def add_child(self, name: str, color: str | None = None, icon: str | None = None) -> str:
        name = name.strip()
        if len(name) < 1:
            raise ServiceValidationError("Skriv ett namn")
        if any(c["name"].lower() == name.lower() for c in self.children.values()):
            raise ServiceValidationError(f"Det finns redan ett barn som heter {name}")
        base = slugify(name) or "barn"
        cid, n = base, 2
        while cid in self.children:
            cid, n = f"{base}_{n}", n + 1
        child = _new_child(name, len(self.children), self.task_ids)
        if color:
            child["color"] = color
        if icon:
            child["icon"] = icon
        self.children[cid] = child
        await self.save(children_changed=True)
        return cid

    async def remove_child(self, child_id: str) -> None:
        self.child(child_id)
        if len(self.children) <= 1:
            raise ServiceValidationError("Det måste finnas minst ett barn")
        del self.children[child_id]
        await self.save(children_changed=True)

    # ---- veckokrav ----
    def weekly_task(self, task_id: str) -> dict:
        task = next((t for t in self.weekly_tasks if t["id"] == task_id), None)
        if task is None:
            raise ServiceValidationError(f"Okänt veckokrav: {task_id}")
        return task

    async def add_weekly_task(self, title: str, icon: str | None) -> None:
        title = title.strip()
        if len(title) < 2:
            raise ServiceValidationError("Skriv ett namn på kravet")
        if any(t["title"].lower() == title.lower() for t in self.weekly_tasks):
            raise ServiceValidationError(f"Det finns redan ett krav som heter \"{title}\"")
        base = slugify(title) or "krav"
        task_id, n = base, 2
        while task_id in self.task_ids:
            task_id, n = f"{base}_{n}", n + 1
        self.weekly_tasks.append({"id": task_id, "title": title, "icon": (icon or "").strip() or "mdi:star"})
        for child in self.children.values():
            _sync_tasks(child, self.task_ids)
        await self.save()

    async def update_weekly_task(self, task_id: str, title: str | None, icon: str | None) -> None:
        task = self.weekly_task(task_id)
        if (title or "").strip():
            title = title.strip()
            if any(t is not task and t["title"].lower() == title.lower() for t in self.weekly_tasks):
                raise ServiceValidationError(f"Det finns redan ett krav som heter \"{title}\"")
            task["title"] = title
        if (icon or "").strip():
            task["icon"] = icon.strip()
        await self.save()

    async def delete_weekly_task(self, task_id: str) -> None:
        task = self.weekly_task(task_id)
        if len(self.weekly_tasks) <= 1:
            raise ServiceValidationError("Det måste finnas minst ett krav för veckopengen")
        self.weekly_tasks.remove(task)
        for child in self.children.values():
            _sync_tasks(child, self.task_ids)
        await self.save()

    # ---- sysslor ----
    async def add_chore(self, title: str, category: str, reward: int, icon: str | None) -> None:
        title = title.strip()
        if len(title) < 2:
            raise ServiceValidationError("Skriv ett namn på sysslan")
        category = self.check_category(category)
        if any(c["title"].lower() == title.lower() for c in self.chores):
            raise ServiceValidationError(f"Det finns redan en syssla som heter \"{title}\"")
        base = slugify(title) or "syssla"
        existing = {c["id"] for c in self.chores}
        chore_id, n = base, 2
        while chore_id in existing:
            chore_id, n = f"{base}_{n}", n + 1
        self.chores.append({
            "id": chore_id, "category": category, "title": title, "reward": int(reward),
            "icon": (icon or "").strip() or self.categories[category]["icon"],
        })
        await self.save()

    async def update_chore(self, chore_id: str, fields: dict) -> None:
        chore = self.chore(chore_id)
        if (fields.get("title") or "").strip():
            chore["title"] = fields["title"].strip()
        if "category" in fields:
            chore["category"] = self.check_category(fields["category"])
        if "reward" in fields:
            chore["reward"] = int(fields["reward"])
        if (fields.get("icon") or "").strip():
            chore["icon"] = fields["icon"].strip()
        await self.save()

    async def delete_chore(self, chore_id: str) -> None:
        chore = self.chore(chore_id)
        self.chores.remove(chore)
        for child in self.children.values():
            if chore_id in child["completed_today"]:
                child["completed_today"].remove(chore_id)
        await self.save()

    # ---- nollställning ----
    def _reset_weekly(self) -> None:
        for child in self.children.values():
            tasks = child["weekly_tasks"]
            if not child.get("weekly_paid") and any(tasks.values()):
                _add_history(child, f"Ny vecka – veckopengen uteblev ({sum(tasks.values())}/{len(tasks)} krav klara)", None)
            for k in tasks:
                tasks[k] = False
            child["weekly_paid"] = False
        self.data["last_weekly_reset"] = _current_week_start()

    async def reset_daily(self) -> None:
        for child in self.children.values():
            child["completed_today"] = []
            child["paid_today"] = {}
        self.data["last_reset"] = _logical_today()
        if self.data.get("last_weekly_reset") != _current_week_start():
            self._reset_weekly()
        await self.save()

    async def reset_weekly(self) -> None:
        self._reset_weekly()
        await self.save()


def _rt(hass: HomeAssistant) -> Sysslor:
    rt = hass.data.get(DOMAIN)
    if rt is None:
        raise ServiceValidationError("Barnens Sysslor är inte igång")
    return rt


# ---------------------------------------------------------------------------
# Lovelace-kortet
# ---------------------------------------------------------------------------

def _copy_card(src: Path, dst: Path) -> None:
    data = src.read_bytes()
    if not dst.exists() or dst.read_bytes() != data:
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(data)


async def _async_install_card(hass: HomeAssistant) -> None:
    """Lägg kortet i www/ och registrera det som Lovelace-resurs.

    /local/ serveras av HA direkt vid start och resurser laddas av Lovelace själv,
    så kortet finns även om surfplattan laddar om innan integrationen startat.
    """
    src = Path(__file__).parent / "frontend" / CARD_FILE
    www_existed = await hass.async_add_executor_job(Path(hass.config.path("www")).is_dir)
    await hass.async_add_executor_job(_copy_card, src, Path(hass.config.path("www", DOMAIN, CARD_FILE)))
    if not www_existed and not hass.data.get(f"{DOMAIN}_card_route"):
        # HA serverar /local/ bara om www/ fanns vid start. På en ny installation skapar vi mappen nu,
        # så tills HA startats om serverar vi själva kortfilen på samma adress.
        await hass.http.async_register_static_paths([StaticPathConfig(LOCAL_CARD_URL, str(src), False)])
        hass.data[f"{DOMAIN}_card_route"] = True
    url = f"{LOCAL_CARD_URL}?v={VERSION}"
    try:
        resources = hass.data[LOVELACE_DATA].resources
        await resources.async_get_info()  # säkerställer att listan är laddad
        existing = [r for r in resources.async_items() if LOCAL_CARD_URL in r.get("url", "")]
        if not existing:
            await resources.async_create_item({"res_type": "module", "url": url})
            _LOGGER.info("Lade till Lovelace-resurs %s", url)
        elif existing[0]["url"] != url:
            await resources.async_update_item(existing[0]["id"], {"res_type": "module", "url": url})
            _LOGGER.info("Uppdaterade Lovelace-resurs till %s", url)
    except Exception:  # noqa: BLE001 – t.ex. Lovelace i YAML-läge
        _LOGGER.warning("Kunde inte registrera Lovelace-resursen – lägg till %s (JavaScript-modul) manuellt", url,
                        exc_info=True)


# ---------------------------------------------------------------------------
# Setup
# ---------------------------------------------------------------------------

async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    """Tjänster och websocket registreras en gång; gammal YAML-rad importeras."""
    if DOMAIN in config:
        hass.async_create_task(
            hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_IMPORT}, data={})
        )
    _register_services(hass)
    websocket_api.async_register_command(hass, ws_verify_pin)
    websocket_api.async_register_command(hass, ws_change_pin)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    store = Store(hass, STORAGE_VERSION, STORAGE_KEY)
    stored = await store.async_load()
    if stored:
        data = _migrate(stored)
    else:
        data = _migrate({"children": {}, "chores": copy.deepcopy(DEFAULT_CHORES)})
        task_ids = [t["id"] for t in data["weekly_tasks"]]
        for index, name in enumerate(entry.data.get(CONF_CHILDREN) or ["Barn 1"]):
            cid = slugify(name) or f"barn_{index + 1}"
            data["children"].setdefault(cid, _new_child(name, index, task_ids))
    rt = Sysslor(hass, store, data)
    if "pin_hash" not in data:
        rt.set_pin(str(entry.data.get(CONF_PIN) or DEFAULT_PIN))
    if entry.data:
        # PIN och namn behövs bara första gången – ta bort klartext ur config entry
        hass.config_entries.async_update_entry(entry, data={})
    await store.async_save(data)
    hass.data[DOMAIN] = rt

    await _async_install_card(hass)

    async def _scheduled_reset(now) -> None:
        await rt.reset_daily()

    entry.async_on_unload(async_track_time_change(hass, _scheduled_reset, hour=RESET_HOUR, minute=0, second=0))

    # Var HA avstängd vid nollställningstiden? Ta igen det nu.
    if data.get("last_reset") != _logical_today() or data.get("last_weekly_reset") != _current_week_start():
        await rt.reset_daily()

    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if ok:
        hass.data.pop(DOMAIN, None)
    return ok


# ---------------------------------------------------------------------------
# Websocket: PIN kontrolleras på servern, aldrig i webbläsaren
# ---------------------------------------------------------------------------

@websocket_api.websocket_command({vol.Required("type"): f"{DOMAIN}/verify_pin", vol.Required("pin"): str})
@websocket_api.async_response
async def ws_verify_pin(hass: HomeAssistant, connection, msg: dict) -> None:
    rt = hass.data.get(DOMAIN)
    valid = bool(rt and rt.check_pin(msg["pin"]))
    if not valid:
        await asyncio.sleep(0.8)  # bromsa gissningar
    connection.send_result(msg["id"], {"valid": valid})


@websocket_api.websocket_command({
    vol.Required("type"): f"{DOMAIN}/change_pin",
    vol.Required("current_pin"): str,
    vol.Required("new_pin"): str,
})
@websocket_api.async_response
async def ws_change_pin(hass: HomeAssistant, connection, msg: dict) -> None:
    rt = hass.data.get(DOMAIN)
    if rt is None:
        connection.send_error(msg["id"], "not_loaded", "Integrationen är inte igång")
        return
    if not rt.check_pin(msg["current_pin"]):
        await asyncio.sleep(0.8)
        connection.send_error(msg["id"], "wrong_pin", "Nuvarande PIN-kod stämmer inte")
        return
    if not _valid_pin(msg["new_pin"]):
        connection.send_error(msg["id"], "invalid_pin", "Ny PIN-kod måste vara 4–8 siffror")
        return
    rt.set_pin(msg["new_pin"])
    await rt.save()
    connection.send_result(msg["id"], {"ok": True})


# ---------------------------------------------------------------------------
# Tjänster
# ---------------------------------------------------------------------------

@callback
def _register_services(hass: HomeAssistant) -> None:  # noqa: C901 – en handler per tjänst
    async def complete_chore(call: ServiceCall) -> None:
        rt = _rt(hass)
        child, chore = rt.child(call.data["child_id"]), rt.chore(call.data["chore_id"])
        if chore["id"] in child["completed_today"]:
            raise ServiceValidationError(f"\"{chore['title']}\" är redan gjord idag")
        reward = int(chore["reward"])
        child["completed_today"].append(chore["id"])
        child["paid_today"][chore["id"]] = reward
        child["balance"] = int(child["balance"]) + reward
        _add_history(child, chore["title"], reward)
        await rt.save()

    async def undo_chore(call: ServiceCall) -> None:
        rt = _rt(hass)
        child, chore = rt.child(call.data["child_id"]), rt.chore(call.data["chore_id"])
        if chore["id"] not in child["completed_today"]:
            raise ServiceValidationError(f"\"{chore['title']}\" är inte markerad idag")
        # Dra tillbaka det som faktiskt betalades ut, även om priset ändrats sedan dess
        reward = int(child["paid_today"].pop(chore["id"], chore["reward"]))
        child["completed_today"].remove(chore["id"])
        child["balance"] = int(child["balance"]) - reward
        _add_history(child, f"Ångrade: {chore['title']}", -reward)
        await rt.save()

    async def adjust_balance(call: ServiceCall) -> None:
        rt = _rt(hass)
        child = rt.child(call.data["child_id"])
        amount = int(call.data["amount"])
        if amount == 0:
            raise ServiceValidationError("Beloppet kan inte vara 0")
        child["balance"] = int(child["balance"]) + amount
        _add_history(child, call.data.get("note") or "Manuell justering", amount)
        await rt.save()

    async def toggle_weekly_task(call: ServiceCall) -> None:
        rt = _rt(hass)
        child = rt.child(call.data["child_id"])
        task_id = call.data["task_id"]
        if task_id not in child["weekly_tasks"]:
            raise ServiceValidationError(f"Okänt veckokrav: {task_id}")
        if child.get("weekly_paid"):
            raise ServiceValidationError("Veckopengen är redan utbetald – kraven nollställs på söndag")
        child["weekly_tasks"][task_id] = not child["weekly_tasks"][task_id]
        await rt.save()

    async def payout_weekly(call: ServiceCall) -> None:
        rt = _rt(hass)
        child = rt.child(call.data["child_id"])
        amount = int(call.data.get("amount") or child.get("weekly_amount", DEFAULT_WEEKLY_AMOUNT))
        tasks = child["weekly_tasks"]
        if child.get("weekly_paid"):
            raise ServiceValidationError("Veckopengen är redan utbetald den här veckan")
        missing = [rt.task_names.get(k, k) for k, v in tasks.items() if not v]
        if missing:
            raise ServiceValidationError("Veckopengen kräver även: " + ", ".join(missing))
        if not payout_open() and not call.data.get("force"):
            raise ServiceValidationError(f"Veckopengen betalas ut på {WEEKDAY_LONG_SV[PAYOUT_WEEKDAY]}")
        child["balance"] = int(child["balance"]) + amount
        child["weekly_paid"] = True  # kraven ligger kvar (låsta) tills söndagens nollställning
        _add_history(child, "Veckopeng utbetald", amount)
        await rt.save()

    async def add_child(call: ServiceCall) -> None:
        await _rt(hass).add_child(call.data["name"], call.data.get("color"), call.data.get("icon"))

    async def update_child(call: ServiceCall) -> None:
        rt = _rt(hass)
        child = rt.child(call.data["child_id"])
        renamed = False
        if (name := (call.data.get("name") or "").strip()) and name != child["name"]:
            if any(c is not child and c["name"].lower() == name.lower() for c in rt.children.values()):
                raise ServiceValidationError(f"Det finns redan ett barn som heter {name}")
            child["name"], renamed = name, True
        for key in ("color", "icon"):
            if (val := (call.data.get(key) or "").strip()):
                child[key] = val
        if "weekly_amount" in call.data:
            child["weekly_amount"] = int(call.data["weekly_amount"])
        if (goal := (call.data.get("goal_name") or "").strip()):
            child["goal_name"] = goal
        if "goal_target" in call.data:
            child["goal_target"] = max(1, int(call.data["goal_target"]))
        await rt.save(children_changed=renamed)

    async def add_weekly_task(call: ServiceCall) -> None:
        await _rt(hass).add_weekly_task(call.data["title"], call.data.get("icon"))

    async def update_weekly_task(call: ServiceCall) -> None:
        await _rt(hass).update_weekly_task(call.data["task_id"], call.data.get("title"), call.data.get("icon"))

    async def delete_weekly_task(call: ServiceCall) -> None:
        await _rt(hass).delete_weekly_task(call.data["task_id"])

    async def remove_child(call: ServiceCall) -> None:
        await _rt(hass).remove_child(call.data["child_id"])

    async def add_chore(call: ServiceCall) -> None:
        await _rt(hass).add_chore(call.data["title"], call.data.get("category"), call.data["reward"], call.data.get("icon"))

    async def add_category(call: ServiceCall) -> None:
        await _rt(hass).add_category(call.data["name"], call.data.get("icon"))

    async def update_category(call: ServiceCall) -> None:
        await _rt(hass).update_category(call.data["category_id"], call.data.get("name"), call.data.get("icon"))

    async def delete_category(call: ServiceCall) -> None:
        await _rt(hass).delete_category(call.data["category_id"])

    async def update_chore(call: ServiceCall) -> None:
        await _rt(hass).update_chore(call.data["chore_id"], dict(call.data))

    async def delete_chore(call: ServiceCall) -> None:
        await _rt(hass).delete_chore(call.data["chore_id"])

    async def manage_chore(call: ServiceCall) -> None:
        """Bakåtkompatibel variant (action: save/delete)."""
        rt = _rt(hass)
        chore_id = call.data.get("chore_id", "")
        if call.data["action"] == "delete":
            await rt.delete_chore(chore_id)
        elif any(c["id"] == chore_id for c in rt.chores):
            await rt.update_chore(chore_id, dict(call.data))
        else:
            await rt.add_chore(call.data.get("title") or chore_id, call.data.get("category"),
                               call.data.get("reward", 10), call.data.get("icon"))

    async def set_goal(call: ServiceCall) -> None:
        rt = _rt(hass)
        child = rt.child(call.data["child_id"])
        child["goal_name"] = call.data["goal_name"]
        child["goal_target"] = int(call.data["goal_target"])
        await rt.save()

    async def reset_daily(call: ServiceCall) -> None:
        await _rt(hass).reset_daily()

    async def reset_weekly(call: ServiceCall) -> None:
        await _rt(hass).reset_weekly()

    async def clear_history(call: ServiceCall) -> None:
        rt = _rt(hass)
        cid = str(call.data.get("child_id", "all")).lower()
        for child in ([rt.children[cid]] if cid in rt.children else rt.children.values()):
            child["history"] = []
        await rt.save()

    child_id = {vol.Required("child_id"): cv.string}
    money = vol.All(vol.Coerce(int), vol.Range(min=0, max=100000))
    services = {
        "complete_chore": (complete_chore, {**child_id, vol.Required("chore_id"): cv.string,
                                            vol.Optional("auto_approve"): cv.boolean}),
        "undo_chore": (undo_chore, {**child_id, vol.Required("chore_id"): cv.string}),
        "adjust_balance": (adjust_balance, {**child_id, vol.Required("amount"): vol.Coerce(int),
                                            vol.Optional("note"): cv.string}),
        "toggle_weekly_task": (toggle_weekly_task, {**child_id, vol.Required("task_id"): cv.string}),
        "payout_weekly": (payout_weekly, {**child_id, vol.Optional("amount"): vol.Coerce(int),
                                          vol.Optional("force", default=False): cv.boolean}),
        "add_child": (add_child, {vol.Required("name"): cv.string, vol.Optional("color"): cv.string,
                                  vol.Optional("icon"): cv.string}),
        "update_child": (update_child, {**child_id, vol.Optional("name"): cv.string,
                                        vol.Optional("color"): cv.string, vol.Optional("icon"): cv.string,
                                        vol.Optional("weekly_amount"): money, vol.Optional("goal_name"): cv.string,
                                        vol.Optional("goal_target"): money}),
        "remove_child": (remove_child, child_id),
        "add_weekly_task": (add_weekly_task, {vol.Required("title"): cv.string, vol.Optional("icon"): cv.string}),
        "update_weekly_task": (update_weekly_task, {vol.Required("task_id"): cv.string, vol.Optional("title"): cv.string,
                                                    vol.Optional("icon"): cv.string}),
        "delete_weekly_task": (delete_weekly_task, {vol.Required("task_id"): cv.string}),
        "add_category": (add_category, {vol.Required("name"): cv.string, vol.Optional("icon"): cv.string}),
        "update_category": (update_category, {vol.Required("category_id"): cv.string, vol.Optional("name"): cv.string,
                                              vol.Optional("icon"): cv.string}),
        "delete_category": (delete_category, {vol.Required("category_id"): cv.string}),
        "add_chore": (add_chore, {vol.Required("title"): cv.string, vol.Optional("category"): cv.string,
                                  vol.Required("reward"): money, vol.Optional("icon"): cv.string}),
        "update_chore": (update_chore, {vol.Required("chore_id"): cv.string, vol.Optional("title"): cv.string,
                                        vol.Optional("category"): cv.string, vol.Optional("reward"): money,
                                        vol.Optional("icon"): cv.string}),
        "delete_chore": (delete_chore, {vol.Required("chore_id"): cv.string}),
        "manage_chore": (manage_chore, {vol.Required("action"): vol.In(["save", "delete"]),
                                        vol.Optional("chore_id", default=""): cv.string,
                                        vol.Optional("category"): cv.string, vol.Optional("title"): cv.string,
                                        vol.Optional("reward"): money, vol.Optional("icon"): cv.string}),
        "set_goal": (set_goal, {**child_id, vol.Required("goal_name"): cv.string,
                                vol.Required("goal_target"): vol.Coerce(int)}),
        "reset_daily": (reset_daily, {}),
        "reset_weekly": (reset_weekly, {}),
        "clear_history": (clear_history, {vol.Optional("child_id", default="all"): cv.string}),
    }
    for name, (handler, schema) in services.items():
        hass.services.async_register(DOMAIN, name, handler, schema=vol.Schema(schema))

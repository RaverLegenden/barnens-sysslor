/*
 * Barnens Sysslor – Lovelace-kort
 *
 *   type: custom:barnens-sysslor-card
 *   mode: kids | categories | chores | weekly | goal | history | admin   (default: chores)
 *
 *   Valfritt:
 *   child:           alva      – lås kortet till ett visst barn (annars följer det valt barn)
 *   category:        kok       – lås chores-kortet till en kategori
 *   history_rows:    8         – (history)
 *   relock_seconds:  180       – (admin) autolås efter så här lång inaktivitet
 *   parent_timeout:  120       – (admin) ångra-läget stängs av efter så här många sekunder
 *
 * Valt barn, vald kategori och ångra-läge delas mellan alla kort på samma skärm.
 */
const VERSION = "3.3.1";
const DOMAIN = "barnens_sysslor";

// ---------------------------------------------------------------------------
// Delat UI-läge (per enhet)
// ---------------------------------------------------------------------------
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* privat läge */ } },
};
const UI = {
  child: ls.get("barnens_sysslor.child"),
  category: ls.get("barnens_sysslor.category") || "kok",
  parentUntil: 0,
  unlockUntil: 0,
  listeners: new Set(),
};
const setUI = (patch) => {
  Object.assign(UI, patch);
  if ("child" in patch) ls.set("barnens_sysslor.child", UI.child);
  if ("category" in patch) ls.set("barnens_sysslor.category", UI.category);
  UI.listeners.forEach((fn) => fn());
};
// Stäng av ångra-läget när tiden gått ut, och meddela alla kort
let _parentWasOn = false;
setInterval(() => {
  const on = Date.now() < UI.parentUntil;
  if (_parentWasOn && !on) UI.listeners.forEach((fn) => fn());
  _parentWasOn = on;
}, 1000);

// Sparbössorna letas fram en gång per hass-uppdatering och delas av alla kort
let _kidsCache = { states: null, kids: [] };
const kidsOf = (states) => {
  if (!states) return [];
  if (_kidsCache.states !== states) {
    const kids = [];
    for (const id in states) {
      if (id.startsWith("sensor.")) {
        const a = states[id].attributes;
        if (a.child_id && a.chores) kids.push(states[id]);
      }
    }
    kids.sort((a, b) => (a.attributes.child_order ?? 0) - (b.attributes.child_order ?? 0));
    _kidsCache = { states, kids };
  }
  return _kidsCache.kids;
};

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Autolåsets nedräkning: hela minuter tills de sista 30 sekunderna (färre omritningar på surfplattor)
const lockText = (sec) => (sec > 30 ? `${Math.ceil(sec / 60)} min` : `0:${String(Math.max(0, sec)).padStart(2, "0")}`);
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(Math.max(0, sec % 60)).padStart(2, "0")}`;
const rgba = (hex, a) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || "");
  return m ? `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${a})` : `rgba(129, 199, 132, ${a})`;
};

const CHILD_COLORS = ["#f48fb1", "#ce93d8", "#90caf9", "#ffcc80", "#80cbc4", "#a5d6a7", "#ef9a9a", "#fff59d"];
const CHILD_ICONS = [
  "mdi:face-woman-shimmer", "mdi:face-woman", "mdi:face-man-shimmer", "mdi:face-man", "mdi:baby-face-outline",
  "mdi:robot-happy", "mdi:cat", "mdi:dog", "mdi:unicorn-variant", "mdi:rocket-launch", "mdi:soccer", "mdi:star-face",
];
const ICON_SUGGESTIONS = [
  "mdi:bed", "mdi:broom", "mdi:vacuum", "mdi:spray-bottle", "mdi:silverware-fork-knife", "mdi:dishwasher",
  "mdi:trash-can", "mdi:washing-machine", "mdi:tshirt-crew", "mdi:shoe-print", "mdi:hanger", "mdi:toy-brick",
  "mdi:book-open-variant", "mdi:chef-hat", "mdi:cart", "mdi:shoe-sneaker", "mdi:dog-side", "mdi:cat",
  "mdi:fish", "mdi:flower", "mdi:watering-can", "mdi:mower", "mdi:snowflake", "mdi:leaf",
  "mdi:car-wash", "mdi:toilet", "mdi:window-closed-variant", "mdi:baby-carriage", "mdi:music", "mdi:star",
  "mdi:school", "mdi:home-heart", "mdi:tree", "mdi:run", "mdi:toothbrush", "mdi:shape",
];
// Gissa en ikon utifrån namnet på sysslan
const ICON_KEYWORDS = [
  [/tand|tänder/, "mdi:toothbrush"], [/trevlig|snäll|vänlig/, "mdi:emoticon-happy"], [/hjälp/, "mdi:hand-heart"],
  [/skärm|mobil|ipad|surfplatta/, "mdi:cellphone-off"], [/sov|läggdags/, "mdi:sleep"], [/träna|idrott|fotboll/, "mdi:run"],
  [/bädd|säng/, "mdi:bed"], [/diskmask/, "mdi:dishwasher"], [/disk/, "mdi:hand-wash"], [/duka|bord/, "mdi:silverware-fork-knife"],
  [/sop|återvinn|pant/, "mdi:trash-can"], [/dammsug/, "mdi:vacuum"], [/damm/, "mdi:feather"], [/strump/, "mdi:shoe-print"],
  [/vik|kläd|garderob/, "mdi:tshirt-crew"], [/häng/, "mdi:hanger"], [/tvätt/, "mdi:washing-machine"], [/hund|rasta/, "mdi:dog-side"],
  [/katt/, "mdi:cat"], [/fisk|akvari/, "mdi:fish"], [/kanin|marsvin|hamster/, "mdi:rabbit"], [/häst/, "mdi:horse"],
  [/vattn|blomm|växt/, "mdi:watering-can"], [/gräs|klipp/, "mdi:mower"], [/snö|skott/, "mdi:snowflake"], [/löv|kratt/, "mdi:leaf"],
  [/ogräs|rabatt|trädgård/, "mdi:sprout"], [/bil/, "mdi:car-wash"], [/cykel/, "mdi:bicycle"], [/fönster/, "mdi:window-closed-variant"],
  [/toalett|wc/, "mdi:toilet"], [/badrum|dusch|badkar/, "mdi:shower"], [/spegel/, "mdi:mirror"], [/golv|mopp|våttork/, "mdi:pail"],
  [/leksak|lego/, "mdi:toy-brick"], [/läx|läs|bok/, "mdi:book-open-variant"], [/skola/, "mdi:school"], [/baka|kaka|bulle/, "mdi:cupcake"],
  [/laga|middag|mat|frukost|lunch/, "mdi:chef-hat"], [/handla|affär/, "mdi:cart"], [/sko|hall/, "mdi:shoe-sneaker"],
  [/kyl/, "mdi:fridge"], [/ugn|spis/, "mdi:stove"], [/syskon|barnvakt/, "mdi:baby-face-outline"], [/städ|rum|ordning/, "mdi:broom"],
  [/potatis|grönsak|skala/, "mdi:carrot"], [/torka/, "mdi:spray-bottle"], [/instrument|piano|gitarr|öva/, "mdi:music"],
];
const guessIcon = (title) => {
  const t = String(title || "").toLowerCase();
  return ICON_KEYWORDS.find(([re]) => re.test(t))?.[1] || null;
};

const BASE_CSS = `
  :host { display: block; }
  .wrap { display: flex; flex-direction: column; gap: 8px; }
  .row {
    display: flex; align-items: center; gap: 10px; min-height: 50px; padding: 0 8px 0 6px;
    border-radius: var(--bubble-border-radius, 32px); box-sizing: border-box;
    background: var(--bubble-main-background-color, var(--card-background-color, var(--ha-card-background)));
    box-shadow: var(--ha-card-box-shadow, none),
      inset 0 0 0 var(--ha-card-border-width, 1px) var(--ha-card-border-color, var(--divider-color, rgba(127,127,127,.25)));
    border: 2px solid transparent;
    cursor: pointer; user-select: none; -webkit-tap-highlight-color: transparent;
    transition: background .2s, transform .1s, opacity .2s, border-color .2s;
  }
  .row:active { transform: scale(.98); }
  .row.done { background: rgba(46,125,50,.55); border-color: #81c784; }
  .row.done.undo { border-color: #e57373; border-style: dashed; }
  .row.pending { opacity: .5; pointer-events: none; }
  .row.danger { background: rgba(198,40,40,.45); border-color: #e57373; }
  .row.dim { opacity: .45; }
  .ico {
    flex: none; width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center;
    background: var(--bubble-icon-background-color, rgba(var(--rgb-primary-text-color, 255,255,255), .08));
    --mdc-icon-size: 22px;
  }
  .row.done .ico { background: rgba(129,199,132,.35); }
  .title { flex: 1; min-width: 0; font-size: 14px; font-weight: 600; line-height: 1.2; }
  .title small { display: block; font-weight: 400; opacity: .8; font-size: 12px; margin-top: 2px; }
  .pill {
    flex: none; padding: 4px 10px; border-radius: 16px; font-size: 13px; font-weight: 700;
    background: rgba(var(--rgb-primary-text-color, 255,255,255), .1);
  }
  .row.done .pill { background: #2e7d32; color: #fff; }
  .rbtn {
    flex: none; width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; padding: 0;
    background: rgba(var(--rgb-primary-text-color, 255,255,255), .1); color: var(--primary-text-color); --mdc-icon-size: 20px;
  }
  .rbtn.del { color: #ef5350; }
  .row.danger .rbtn.del { background: #c62828; color: #fff; }
  .head { display: flex; justify-content: space-between; align-items: baseline; padding: 2px 8px; font-size: 13px; opacity: .85; gap: 8px; }
  .empty { padding: 14px; text-align: center; opacity: .7; font-size: 14px; }
  .hint { font-size: 12px; opacity: .7; padding: 0 6px 8px; }
  .card {
    padding: 12px; border-radius: var(--ha-card-border-radius, 16px);
    background: var(--card-background-color, var(--ha-card-background));
    box-shadow: var(--ha-card-box-shadow, none),
      inset 0 0 0 var(--ha-card-border-width, 1px) var(--ha-card-border-color, var(--divider-color, rgba(127,127,127,.25)));
  }
  h3 { margin: 0 0 10px; font-size: 15px; display: flex; align-items: center; gap: 6px; }
  h4 { margin: 4px 0 8px; font-size: 14px; display: flex; align-items: center; gap: 6px; }
  label { font-size: 12px; opacity: .8; display: block; margin: 0 0 3px 4px; }
  input, select {
    width: 100%; box-sizing: border-box; height: 42px; padding: 0 14px; font: inherit; font-size: 15px;
    color: var(--primary-text-color); background: var(--secondary-background-color, rgba(127,127,127,.15));
    border: 1px solid var(--divider-color, rgba(127,127,127,.3)); border-radius: 21px; outline: none;
  }
  input:focus, select:focus { border-color: var(--primary-color); }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .grid .full { grid-column: 1 / -1; }
  .iconin { display: flex; gap: 8px; align-items: center; }
  .iconin .ico { width: 42px; height: 42px; }
  .icons { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
  .pickbtn { flex: none; height: 42px; padding: 0 14px; font-size: 13px; }
  .icons button {
    width: 36px; height: 36px; padding: 0; border-radius: 50%; --mdc-icon-size: 20px;
    background: rgba(var(--rgb-primary-text-color, 255,255,255), .08); color: var(--primary-text-color);
  }
  .icons button.on { background: #2e7d32; color: #fff; outline: 2px solid #81c784; }
  .swatch { width: 32px; height: 32px; padding: 0; border-radius: 50%; border: 2px solid transparent; }
  .swatch.on { border-color: var(--primary-text-color); transform: scale(1.1); }
  button {
    height: 44px; border: none; border-radius: 22px; padding: 0 18px; font: inherit; font-weight: 700; font-size: 15px;
    cursor: pointer; color: #fff; background: var(--primary-color); display: inline-flex; align-items: center; gap: 6px;
    justify-content: center; -webkit-tap-highlight-color: transparent;
  }
  button.sec { background: rgba(var(--rgb-primary-text-color, 255,255,255), .12); color: var(--primary-text-color); }
  button.danger { background: #c62828; }
  button.ok { background: #2e7d32; }
  button:disabled { opacity: .5; }
  .actions { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
  .actions button { flex: 1; }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; }
  .chip {
    height: 34px; padding: 0 12px; border-radius: 17px; font-size: 13px; font-weight: 600;
    background: rgba(var(--rgb-primary-text-color, 255,255,255), .1); color: var(--primary-text-color); border: 2px solid transparent;
  }
  .chip.on { background: rgba(46,125,50,.45); border-color: #81c784; color: var(--primary-text-color); }
  .tabs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 10px; }
  .tabs .chip { height: 40px; padding: 0 6px; font-size: 12px; gap: 4px; --mdc-icon-size: 18px; }
  .editor { padding: 10px; margin: -2px 0 4px; border-radius: 20px; background: rgba(var(--rgb-primary-text-color, 255,255,255), .05); }
  .msg { font-size: 13px; margin-top: 8px; padding-left: 4px; }
  .msg.err { color: #ef5350; } .msg.ok { color: #81c784; }
  .tasks { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .tasks .row { min-height: 54px; }
  .bar { height: 14px; border-radius: 7px; overflow: hidden; background: rgba(var(--rgb-primary-text-color, 255,255,255), .12); }
  .bar > div { height: 100%; border-radius: 7px; background: linear-gradient(90deg, #66bb6a, #2e7d32); transition: width .6s; }
  .goal {
    padding: 10px 14px; border-radius: 20px; background: var(--bubble-main-background-color, var(--card-background-color));
    box-shadow: var(--ha-card-box-shadow, none),
      inset 0 0 0 var(--ha-card-border-width, 1px) var(--ha-card-border-color, var(--divider-color, rgba(127,127,127,.25)));
  }
  .goal .top { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 8px; gap: 8px; }
  .goal .name { font-weight: 700; font-size: 15px; display: flex; align-items: center; gap: 6px; }
  .goal .sum { font-size: 13px; opacity: .85; white-space: nowrap; }
  .goal .sub { font-size: 12px; opacity: .75; margin-top: 6px; }
  .hist { display: flex; flex-direction: column; gap: 2px; font-size: 13px; padding: 4px 6px; }
  .hist div { display: flex; gap: 8px; justify-content: space-between; padding: 5px 4px; border-bottom: 1px solid rgba(127,127,127,.15); }
  .hist div:last-child { border-bottom: none; }
  .hist .when { opacity: .65; white-space: nowrap; }
  .hist .what { flex: 1; min-width: 0; }
  .hist .amt { font-weight: 700; white-space: nowrap; }
  .amt.plus { color: #81c784; } .amt.minus { color: #ef5350; }
  .kid { padding: 10px; border-radius: 16px; background: rgba(var(--rgb-primary-text-color, 255,255,255), .05); margin-bottom: 10px; border-left: 4px solid transparent; }
  .btngrid { display: grid; gap: 8px; }
  .btngrid .row { min-height: 56px; }
  .lockbar { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
  .lockbar .lt { flex: 1; font-weight: 700; font-size: 15px; display: flex; align-items: center; gap: 6px; }
  .timer {
    font-variant-numeric: tabular-nums; font-size: 13px; font-weight: 600; padding: 4px 10px; border-radius: 14px;
    background: rgba(var(--rgb-primary-text-color, 255,255,255), .08); display: inline-flex; align-items: center; gap: 4px; --mdc-icon-size: 15px;
  }
  .timer.low { background: rgba(239,108,0,.35); }
  .lockbtn { height: 36px; padding: 0 14px; border-radius: 18px; font-size: 14px; background: rgba(198,40,40,.85); --mdc-icon-size: 18px; }
  .row.parent.on { background: rgba(211,47,47,.40); border-color: #e57373; }
  .switch {
    flex: none; min-width: 48px; height: 28px; border-radius: 14px; font-size: 12px; font-weight: 800; display: grid; place-items: center;
    background: rgba(var(--rgb-primary-text-color, 255,255,255), .15);
  }
  .row.parent.on .switch { background: #c62828; color: #fff; }
  .locked { display: grid; gap: 12px; justify-items: center; padding: 6px 0 2px; }
  .locked .lt { font-weight: 700; font-size: 15px; display: flex; align-items: center; gap: 6px; }
  .pin {
    width: 100%; max-width: 320px; height: 46px; border-radius: 23px; display: grid; place-items: center; font-size: 22px; letter-spacing: 10px;
    background: rgba(var(--rgb-primary-text-color, 255,255,255), .08);
  }
  .pin .ph { font-size: 14px; letter-spacing: normal; opacity: .6; }
  .pin.shake { animation: shake .35s; background: rgba(198,40,40,.35); }
  .pin.busy { opacity: .5; }
  @keyframes shake { 25% { transform: translateX(-6px); } 50% { transform: translateX(6px); } 75% { transform: translateX(-3px); } }
  .keypad { width: 100%; max-width: 320px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .keypad button {
    height: 52px; border-radius: 26px; font-size: 20px; background: rgba(var(--rgb-primary-text-color, 255,255,255), .1); color: var(--primary-text-color);
  }
  .keypad button:active { background: rgba(46,125,50,.5); }
  .keypad button.okk { background: #2e7d32; color: #fff; font-size: 16px; }
`;

class BarnensSysslorCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._sig = null;
    this._pending = new Set();
    this._onUI = () => this._rerender();
    // admin-state
    this._tab = "chores";
    this._form = { title: "", category: "kok", reward: 10, icon: "" };
    this._filter = "kok";
    this._editing = null;
    this._edit = {};
    this._confirmDel = null;
    this._msg = null;
    this._kids = {};
    this._newKid = "";
    this._newTask = { title: "", icon: "", kind: "task" };
    this._newCat = { title: "", icon: "", kind: "cat" };
    this._catEdit = null;
    this._pendingCat = null;
    this._confirmRemoveKid = null;
    this._money = { amount: "", note: "" };
    this._confirmClear = null;
    this._pinForm = { current: "", next: "", repeat: "" };
  }

  setConfig(config) {
    this._config = { mode: "chores", history_rows: 8, relock_seconds: 180, parent_timeout: 120, ...config };
    this._sig = null;
  }

  connectedCallback() {
    UI.listeners.add(this._onUI);
    if (this._config?.mode === "admin" && !this._tick) this._tick = setInterval(() => this._onTick(), 1000);
    this._rerender();
  }
  disconnectedCallback() {
    UI.listeners.delete(this._onUI);
    clearInterval(this._tick);
    this._tick = null;
  }

  set hass(hass) {
    // Home Assistant skickar ett nytt hass-objekt varje gång NÅGON entitet ändras (elmätare m.m.).
    // Om ingen sparbössa ändrats behåller HA samma state-objekt – då finns inget att göra.
    const kids = kidsOf(hass.states);
    const unchanged = this._sig !== null && this._lastKids && kids.length === this._lastKids.length
      && kids.every((k, i) => k === this._lastKids[i]);
    this._hass = hass;
    if (unchanged) return;
    this._lastKids = kids;
    const sig = this._signature();
    if (sig !== this._sig) {
      this._sig = sig;
      this._render();
    }
  }

  // ---------- gemensamt ----------
  get mode() { return this._config.mode; }
  get allKids() { return kidsOf(this._hass?.states); }
  get sensor() {
    const kids = this.allKids;
    const want = this._config.child || UI.child;
    return kids.find((k) => k.attributes.child_id === want) || kids[0];
  }
  get childId() { return this.sensor?.attributes.child_id; }
  get attrs() { return this.sensor?.attributes || {}; }
  get chores() { return this.attrs.chores || []; }
  get categories() { return this.attrs.categories || {}; }
  get parentMode() { return Date.now() < UI.parentUntil; }
  get category() {
    const c = this._config.category || UI.category;
    return this.categories[c] ? c : Object.keys(this.categories)[0] || "kok";
  }

  async _call(service, data) {
    try {
      await this._hass.callService(DOMAIN, service, data);
      return true;
    } catch (err) {
      this._toast(err?.message || String(err));
      return false;
    }
  }
  _toast(message) {
    this.dispatchEvent(new CustomEvent("hass-notification", { detail: { message }, bubbles: true, composed: true }));
  }
  _rerender() { this._sig = null; if (this._hass) this.hass = this._hass; }

  _signature() {
    const a = this.attrs;
    const kidsSig = () => this.allKids.map((k) => [k.state, k.attributes.child_id, k.attributes.child_name, k.attributes.child_color,
      k.attributes.child_icon, k.attributes.weekly_amount, k.attributes.goal_name, k.attributes.goal_target, k.attributes.weekly_paid]);
    switch (this.mode) {
      case "kids": return JSON.stringify([this.childId, kidsSig()]);
      case "categories": return JSON.stringify([this.category, a.categories, (a.chores || []).length]);
      case "weekly": return JSON.stringify([this.childId, this.parentMode, a.weekly_tasks, a.weekly_paid, a.weekly_amount, a.payout_open, [...this._pending]]);
      case "goal": return JSON.stringify([this.childId, this.sensor?.state, a.goal_name, a.goal_target, a.child_name, a.child_icon]);
      case "history": return JSON.stringify([this.childId, a.history]);
      case "admin": return this.locked ? "locked" : JSON.stringify([
        this.parentMode, this.chores, a.categories, a.weekly_task_names, a.weekly_task_icons, this._tab, this._filter, this._catEdit?.id, this._openPicker, this._editing, this._confirmDel, this._msg, this._confirmClear,
        this._confirmRemoveKid, ["kids", "money"].includes(this._tab) ? kidsSig() : null,
      ]);
      default: return JSON.stringify([this.childId, this.category, this.parentMode, a.completed_today, a.chores, [...this._pending]]);
    }
  }

  _render() {
    if (!this.sensor) {
      this.shadowRoot.innerHTML = `<style>${BASE_CSS}</style><div class="empty">Barnens Sysslor: hittar inga sparbössor – är integrationen installerad?</div>`;
      return;
    }
    const fn = {
      kids: this._renderKids, categories: this._renderCategories, weekly: this._renderWeekly, goal: this._renderGoal,
      history: this._renderHistory, admin: this._renderAdmin,
    }[this.mode] || this._renderChores;
    fn.call(this);
  }
  async _withPending(key, fn) {
    this._pending.add(key); this._rerender();
    await fn();
    this._pending.delete(key); this._rerender();
  }

  // ---------- välj barn ----------
  _renderKids() {
    const kids = this.allKids;
    const cols = Math.min(kids.length, this._config.columns || 3);
    const sel = this.childId;
    this.shadowRoot.innerHTML = `<style>${BASE_CSS}</style>
      <div class="btngrid" style="grid-template-columns: repeat(${cols}, 1fr)">
        ${kids.map((k) => {
          const a = k.attributes, on = a.child_id === sel, c = a.child_color;
          return `<div class="row" data-kid="${esc(a.child_id)}" style="${on ? `background:${rgba(c, 0.35)};border-color:${esc(c)}` : ""}">
            <div class="ico" style="${on ? `background:${rgba(c, 0.45)}` : ""}"><ha-icon icon="${esc(a.child_icon || "mdi:account")}"></ha-icon></div>
            <div class="title">${esc(a.child_name)}<small>${esc(k.state)} kr</small></div>
          </div>`;
        }).join("")}
      </div>`;
    this.shadowRoot.querySelectorAll("[data-kid]").forEach((el) => el.addEventListener("click", () => setUI({ child: el.dataset.kid })));
  }

  // ---------- välj kategori ----------
  _renderCategories() {
    const sel = this.category;
    const cols = this._config.columns || 3;
    this.shadowRoot.innerHTML = `<style>${BASE_CSS}</style>
      <div class="btngrid" style="grid-template-columns: repeat(${cols}, 1fr)">
        ${Object.entries(this.categories).map(([k, v]) => `<div class="row ${k === sel ? "done" : ""}" data-cat="${k}" style="${k === sel ? "background:rgba(46,125,50,.35)" : ""}">
            <div class="ico"><ha-icon icon="${esc(v.icon)}"></ha-icon></div>
            <div class="title">${esc(v.name)}</div>
          </div>`).join("")}
      </div>`;
    this.shadowRoot.querySelectorAll("[data-cat]").forEach((el) => el.addEventListener("click", () => setUI({ category: el.dataset.cat })));
  }

  // ---------- sysslor (barnläge) ----------
  _renderChores() {
    const a = this.attrs;
    const done = new Set(a.completed_today || []);
    const list = this.chores.filter((c) => c.category === this.category);
    const catName = this.categories[this.category]?.name || this.category;
    const parent = this.parentMode;
    const rows = list.map((c) => {
      const isDone = done.has(c.id);
      const cls = ["row", isDone && "done", isDone && parent && "undo", this._pending.has(c.id) && "pending"].filter(Boolean).join(" ");
      const sub = isDone ? (parent ? "✓ Klar – tryck för att ångra" : "✓ Klar!") : "";
      return `<div class="${cls}" data-id="${esc(c.id)}">
          <div class="ico"><ha-icon icon="${esc(c.icon)}"></ha-icon></div>
          <div class="title">${esc(c.title)}${sub ? `<small>${sub}</small>` : ""}</div>
          <div class="pill">${esc(c.reward)} kr</div>
        </div>`;
    }).join("");
    this.shadowRoot.innerHTML = `<style>${BASE_CSS}</style>
      <div class="wrap">
        <div class="head"><span>${esc(catName)} · ${esc(a.child_name)}</span><span>Idag: +${esc(a.earned_today ?? 0)} kr</span></div>
        ${rows || `<div class="empty">Inga sysslor i ${esc(catName)} ännu</div>`}
      </div>`;
    this.shadowRoot.querySelectorAll(".row").forEach((el) =>
      el.addEventListener("click", () => this._tapChore(el.dataset.id, done.has(el.dataset.id))));
  }
  async _tapChore(choreId, isDone) {
    if (isDone && !this.parentMode) { this._toast("Redan gjord idag 👍"); return; }
    const cid = this.childId;
    await this._withPending(choreId, () => this._call(isDone ? "undo_chore" : "complete_chore", { child_id: cid, chore_id: choreId }));
  }

  // ---------- veckopeng ----------
  _renderWeekly() {
    const a = this.attrs;
    const tasks = a.weekly_tasks || {};
    const names = a.weekly_task_names || {};
    const icons = a.weekly_task_icons || {};
    const paid = !!a.weekly_paid;
    const doneCount = Object.values(tasks).filter(Boolean).length;
    const total = Object.keys(tasks).length;
    const all = doneCount === total && total > 0;
    const amount = a.weekly_amount ?? 50;
    const parent = this.parentMode;

    const rows = Object.keys(tasks).map((k) => {
      const cls = ["row", tasks[k] && "done", paid && "dim", this._pending.has(k) && "pending"].filter(Boolean).join(" ");
      return `<div class="${cls}" data-task="${esc(k)}">
          <div class="ico"><ha-icon icon="${icons[k] || "mdi:star"}"></ha-icon></div>
          <div class="title">${esc(names[k] || k)}${tasks[k] ? "<small>✓</small>" : ""}</div>
        </div>`;
    }).join("");

    let btnCls = "row", btnText, btnSub, btnIcon = "mdi:cash-plus";
    if (paid) {
      btnCls += " done"; btnIcon = "mdi:check-decagram";
      btnText = `Veckopeng utbetald (+${amount} kr)`; btnSub = `Nya krav från ${a.weekly_reset_day || "söndag"}`;
    } else if (all && a.payout_open) {
      btnCls += " done"; btnText = `Hämta veckopeng (+${amount} kr)`; btnSub = "Alla krav klara – tryck!";
    } else if (all) {
      btnCls += parent ? "" : " dim";
      btnText = "Alla krav klara! 🎉";
      btnSub = parent ? `Ångra-läge: tryck för att betala ut ${amount} kr nu` : `Veckopengen (${amount} kr) kan hämtas på ${a.payout_day || "fredag"}`;
    } else {
      btnCls += " dim"; btnText = `Hämta veckopeng (+${amount} kr)`; btnSub = `${doneCount}/${total} krav klara`;
    }
    if (this._pending.has("__payout")) btnCls += " pending";

    this.shadowRoot.innerHTML = `<style>${BASE_CSS}</style>
      <div class="wrap">
        <div class="tasks">${rows}</div>
        <div class="${btnCls}" id="payout">
          <div class="ico"><ha-icon icon="${btnIcon}"></ha-icon></div>
          <div class="title">${esc(btnText)}<small>${esc(btnSub)}</small></div>
        </div>
        <div class="hint">Veckopeng ${esc(amount)} kr betalas ut på ${esc(a.payout_day || "fredag")} · kraven nollställs på ${esc(a.weekly_reset_day || "söndag")}</div>
      </div>`;
    const cid = this.childId;
    this.shadowRoot.querySelectorAll("[data-task]").forEach((el) => el.addEventListener("click", () => {
      if (paid) { this._toast(`Veckopengen är redan utbetald – nya krav på ${a.weekly_reset_day || "söndag"}`); return; }
      const k = el.dataset.task;
      this._withPending(k, () => this._call("toggle_weekly_task", { child_id: cid, task_id: k }));
    }));
    this.shadowRoot.getElementById("payout").addEventListener("click", () => {
      if (paid) return;
      if (!all) { this._toast(`${total - doneCount} krav kvar innan veckopengen`); return; }
      if (!a.payout_open && !parent) { this._toast(`Veckopengen kan hämtas på ${a.payout_day || "fredag"}`); return; }
      this._withPending("__payout", () => this._call("payout_weekly", { child_id: cid, force: parent }));
    });
  }

  // ---------- sparmål ----------
  _renderGoal() {
    const a = this.attrs;
    const bal = parseInt(this.sensor.state, 10) || 0;
    const target = Math.max(1, parseInt(a.goal_target, 10) || 1);
    const pct = Math.max(0, Math.min(100, Math.round((bal / target) * 100)));
    const left = Math.max(0, target - bal);
    this.shadowRoot.innerHTML = `<style>${BASE_CSS}</style>
      <div class="goal">
        <div class="top">
          <div class="name"><ha-icon icon="mdi:piggy-bank"></ha-icon>${esc(a.child_name || "")} · ${esc(a.goal_name || "Sparmål")}</div>
          <div class="sum"><b>${bal}</b> / ${target} kr</div>
        </div>
        <div class="bar"><div style="width:${pct}%"></div></div>
        <div class="sub">${pct >= 100 ? "🎉 Sparmålet är nått!" : `${pct}% · ${left} kr kvar`}</div>
      </div>`;
  }

  // ---------- historik ----------
  _renderHistory() {
    const hist = (this.attrs.history || []).slice(0, this._config.history_rows);
    const rows = hist.map((h) => {
      const m = String(h).match(/^(\S+ (?:\d\d\/\d\d )?\d\d:\d\d) – (.*?)(?: \(([+-]?\d+) kr\))?$/);
      if (!m) return `<div><span class="what">${esc(h)}</span></div>`;
      const amt = m[3] != null ? parseInt(m[3], 10) : null;
      const amtHtml = amt == null ? "" : `<span class="amt ${amt >= 0 ? "plus" : "minus"}">${amt > 0 ? "+" : ""}${amt} kr</span>`;
      return `<div><span class="when">${esc(m[1])}</span><span class="what">${esc(m[2])}</span>${amtHtml}</div>`;
    }).join("");
    this.shadowRoot.innerHTML = `<style>${BASE_CSS}</style>
      <div class="hist">${rows || `<div class="empty">Ingen historik ännu</div>`}</div>`;
  }

  // ---------- admin: lås ----------
  get locked() { return Date.now() >= UI.unlockUntil; }
  get relockLeft() { return Math.max(0, Math.ceil((UI.unlockUntil - Date.now()) / 1000)); }
  get parentLeft() { return this.parentMode ? Math.ceil((UI.parentUntil - Date.now()) / 1000) : null; }
  _onTick() {
    if (!this._hass) return;
    if (this._wasUnlocked && this.locked) { this._lockNow(); return; }
    const t = this.shadowRoot.getElementById("relock");
    if (t) {
      const left = this.relockLeft, text = lockText(left);
      // Rör bara DOM:en när texten faktiskt ändras
      if (t.lastChild.textContent !== text) t.lastChild.textContent = text;
      if (t.classList.contains("low") !== left <= 30) t.classList.toggle("low", left <= 30);
    }
    const p = this.shadowRoot.getElementById("parentleft");
    const pl = this.parentLeft;
    if (p && pl != null) {
      const text = ` · stängs av om ${mmss(pl)}`;
      if (p.textContent !== text) p.textContent = text;
    }
  }
  _lockNow() {
    this._wasUnlocked = false;
    this._editing = null;
    this._confirmDel = null;
    this._pinForm = { current: "", next: "", repeat: "" };
    setUI({ unlockUntil: 0, parentUntil: 0 });
  }
  _renderLocked() {
    const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "←", "0", "OK"];
    this.shadowRoot.innerHTML = `<style>${BASE_CSS}</style>
      <div class="card"><div class="locked">
        <div class="lt"><ha-icon icon="mdi:shield-lock"></ha-icon>Föräldrakontroll</div>
        <div class="pin" id="pin"><span class="ph">Ange PIN-kod</span></div>
        <div class="keypad">${keys.map((k) => `<button data-key="${k}" class="${k === "OK" ? "okk" : ""}">${k}</button>`).join("")}</div>
      </div></div>`;
    this._entered = "";
    const pin = this.shadowRoot.getElementById("pin");
    const show = () => { pin.innerHTML = this._entered ? "•".repeat(this._entered.length) : `<span class="ph">Ange PIN-kod</span>`; };
    const tryUnlock = async () => {
      if (!this._entered || pin.classList.contains("busy")) return;
      pin.classList.add("busy");
      let valid = false;
      try {
        valid = (await this._hass.callWS({ type: `${DOMAIN}/verify_pin`, pin: this._entered })).valid;
      } catch (e) { this._toast(`Kunde inte kontrollera PIN: ${e.message || e}`); }
      pin.classList.remove("busy");
      if (valid) {
        this._wasUnlocked = true;
        setUI({ unlockUntil: Date.now() + this._config.relock_seconds * 1000 });
      } else {
        this._entered = ""; show();
        pin.classList.remove("shake"); void pin.offsetWidth; pin.classList.add("shake");
      }
    };
    this.shadowRoot.querySelectorAll("[data-key]").forEach((b) => b.addEventListener("click", () => {
      const k = b.dataset.key;
      if (k === "←") this._entered = this._entered.slice(0, -1);
      else if (k === "OK") return tryUnlock();
      else if (this._entered.length < 8) this._entered += k;
      show();
    }));
  }

  // ---------- admin ----------
  _renderAdmin() {
    if (!this._tick && this.isConnected) this._tick = setInterval(() => this._onTick(), 1000);
    if (this.locked) return this._renderLocked();
    this._wasUnlocked = true;
    const tabs = [["chores", "Sysslor", "mdi:format-list-checks"], ["kids", "Barn", "mdi:account-child"],
      ["money", "Pengar", "mdi:cash"], ["pin", "PIN", "mdi:dialpad"]];
    const body = { chores: this._adminChores, kids: this._adminKids, money: this._adminMoney, pin: this._adminPin }[this._tab].call(this);
    const pOn = this.parentMode, pl = this.parentLeft;
    this.shadowRoot.innerHTML = `<style>${BASE_CSS}</style>
      <div class="card" id="admincard">
        <div class="lockbar">
          <div class="lt"><ha-icon icon="mdi:shield-account"></ha-icon>Föräldrakontroll</div>
          <span class="timer ${this.relockLeft <= 30 ? "low" : ""}" id="relock" title="Låses efter ${Math.round(this._config.relock_seconds / 60)} min utan aktivitet"><ha-icon icon="mdi:timer-outline"></ha-icon>${lockText(this.relockLeft)}</span>
          <button class="lockbtn" data-act="lock"><ha-icon icon="mdi:lock"></ha-icon>Lås</button>
        </div>
        <div class="row parent ${pOn ? "on" : ""}" id="parent" style="margin-bottom:10px">
          <div class="ico"><ha-icon icon="${pOn ? "mdi:undo-variant" : "mdi:shield-account"}"></ha-icon></div>
          <div class="title">Ångra-läge<small>${pOn
            ? `Tryck på en gjord syssla för att ångra<span id="parentleft">${pl != null ? ` · stängs av om ${mmss(pl)}` : ""}</span>`
            : "Slå på för att kunna ångra bockar"}</small></div>
          <div class="switch">${pOn ? "PÅ" : "AV"}</div>
        </div>
        <div class="tabs">${tabs.map(([k, n, i]) => `<button class="chip ${this._tab === k ? "on" : ""}" data-tab="${k}"><ha-icon icon="${i}"></ha-icon>${n}</button>`).join("")}</div>
        ${body}
      </div>`;
    const root = this.shadowRoot;
    // All aktivitet i kortet skjuter upp autolåset
    root.getElementById("admincard").addEventListener("pointerdown", () => {
      if (!this.locked) UI.unlockUntil = Date.now() + this._config.relock_seconds * 1000;
    }, true);
    root.querySelector('[data-act="lock"]').addEventListener("click", () => this._lockNow());
    root.getElementById("parent").addEventListener("click", () =>
      setUI({ parentUntil: this.parentMode ? 0 : Date.now() + this._config.parent_timeout * 1000 }));
    root.querySelectorAll("[data-tab]").forEach((el) => el.addEventListener("click", () => {
      this._tab = el.dataset.tab; this._msg = null; this._editing = null; this._rerender();
    }));
    ({ chores: this._bindChores, kids: this._bindKids, money: this._bindMoney, pin: this._bindPin })[this._tab].call(this);
  }

  _catOptions(sel) {
    return Object.entries(this.categories).map(([k, v]) => `<option value="${k}" ${k === sel ? "selected" : ""}>${esc(v.name)}</option>`).join("");
  }
  _effectiveIcon(obj) {
    return (obj.icon || "").trim() || guessIcon(obj.title)
      || ({ task: "mdi:star", cat: "mdi:shape" }[obj.kind] || this.categories[obj.category]?.icon) || "mdi:check-circle";
  }
  _catEditor(prefix, obj, saveAct, saveLabel) {
    return `<div class="editor" style="margin-bottom:8px">
        <div class="grid">
          <div class="full"><label>Namn på kategorin</label><input data-${prefix}="title" placeholder="t.ex. Läxor & skola" value="${esc(obj.title)}" enterkeyhint="done"></div>
          <div class="full">${this._iconPicker(prefix, obj)}</div>
        </div>
        <div class="actions">
          <button class="sec" data-act="catcancel">Avbryt</button>
          <button class="ok" data-act="${saveAct}"><ha-icon icon="mdi:content-save"></ha-icon>${saveLabel}</button>
        </div>
      </div>`;
  }
  get weeklyTasks() {
    const a = this.attrs, names = a.weekly_task_names || {}, icons = a.weekly_task_icons || {};
    return Object.keys(names).map((tid) => ({ id: `task:${tid}`, tid, title: names[tid], icon: icons[tid] || "mdi:star", kind: "task" }));
  }
  _adminItems() {
    return this._filter === "__weekly" ? this.weeklyTasks : this.chores.filter((c) => c.category === this._filter);
  }
  _iconPicker(prefix, obj) {
    const cur = this._effectiveIcon(obj);
    const open = this._openPicker === prefix;
    // Rutnätet med ikoner ritas bara när det är utfällt – det håller kortet lätt på surfplattor
    return `<label>Ikon – välj en, eller skriv ett mdi-namn</label>
      <div class="iconin"><div class="ico"><ha-icon data-preview="${prefix}" icon="${esc(cur)}"></ha-icon></div>
        <input data-${prefix}="icon" placeholder="Automatisk: ${esc(cur)}" value="${esc(obj.icon || "")}">
        <button class="sec pickbtn" data-toggleicons="${prefix}">${open ? "Klar" : "Välj ikon"}</button></div>
      ${open ? `<div class="icons">${ICON_SUGGESTIONS.map((i) => `<button data-pick="${prefix}" data-icon="${i}" class="${i === cur ? "on" : ""}"><ha-icon icon="${i}"></ha-icon></button>`).join("")}</div>` : ""}`;
  }
  _msgHtml() { return this._msg ? `<div class="msg ${this._msg.ok ? "ok" : "err"}">${esc(this._msg.text)}</div>` : ""; }

  // ---- flik: sysslor ----
  _adminChores() {
    const f = this._form;
    const cats = this.categories, firstCat = Object.keys(cats)[0];
    if (!cats[f.category]) f.category = firstCat;
    if (this._pendingCat) {
      const found = Object.entries(cats).find(([, v]) => v.name === this._pendingCat);
      if (found) { this._filter = found[0]; this._pendingCat = null; }
    }
    if (!["__weekly", "__newcat"].includes(this._filter) && !cats[this._filter]) this._filter = firstCat;
    const weekly = this._filter === "__weekly";
    const newCat = this._filter === "__newcat";
    const cat = cats[this._filter];
    const list = this._adminItems();
    const rows = list.map((c) => {
      const confirming = this._confirmDel === c.id;
      const row = `<div class="row ${confirming ? "danger" : ""}" data-edit="${esc(c.id)}">
          <div class="ico"><ha-icon icon="${esc(c.icon)}"></ha-icon></div>
          <div class="title">${esc(c.title)}${confirming ? "<small>Tryck på 🗑 igen för att ta bort</small>" : ""}</div>
          ${weekly ? "" : `<div class="pill">${esc(c.reward)} kr</div>`}
          <button class="rbtn" data-edit="${esc(c.id)}" title="Ändra"><ha-icon icon="mdi:pencil"></ha-icon></button>
          <button class="rbtn del" data-del="${esc(c.id)}" title="Ta bort"><ha-icon icon="mdi:trash-can-outline"></ha-icon></button>
        </div>`;
      if (c.id !== this._editing) return row;
      const e = this._edit;
      if (weekly) return row + `<div class="editor">
          <div class="grid">
            <div class="full"><label>Namn på kravet</label><input data-e="title" value="${esc(e.title)}"></div>
            <div class="full">${this._iconPicker("e", e)}</div>
          </div>
          <div class="actions">
            <button class="sec" data-act="cancel">Avbryt</button>
            <button class="ok" data-act="save"><ha-icon icon="mdi:content-save"></ha-icon>Spara</button>
          </div>
        </div>`;
      return row + `<div class="editor">
          <div class="grid">
            <div class="full"><label>Namn</label><input data-e="title" value="${esc(e.title)}"></div>
            <div><label>Pris (kr)</label><input data-e="reward" type="number" inputmode="numeric" min="0" step="5" value="${esc(e.reward)}"></div>
            <div><label>Kategori</label><select data-e="category">${this._catOptions(e.category)}</select></div>
            <div class="full">${this._iconPicker("e", e)}</div>
          </div>
          <div class="actions">
            <button class="sec" data-act="cancel">Avbryt</button>
            <button class="ok" data-act="save"><ha-icon icon="mdi:content-save"></ha-icon>Spara</button>
          </div>
        </div>`;
    }).join("");
    return `
      <h3><ha-icon icon="mdi:plus-circle"></ha-icon> Lägg till syssla</h3>
      <div class="grid">
        <div class="full"><label>Namn</label><input data-f="title" placeholder="t.ex. Bädda sängen" value="${esc(f.title)}" enterkeyhint="done"></div>
        <div><label>Pris (kr)</label><input data-f="reward" type="number" inputmode="numeric" min="0" step="5" value="${esc(f.reward)}"></div>
        <div><label>Kategori</label><select data-f="category">${this._catOptions(f.category)}</select></div>
        <div class="full">${this._iconPicker("f", f)}</div>
      </div>
      <div class="actions"><button class="ok" data-act="add"><ha-icon icon="mdi:plus"></ha-icon> Lägg till</button></div>
      ${this._tab === "chores" ? this._msgHtml() : ""}
      <h3 style="margin-top:18px"><ha-icon icon="mdi:pencil"></ha-icon> Ändra eller ta bort</h3>
      <div class="hint">${weekly
        ? "Kraven för veckopengen gäller alla barn. Tryck ✏️ för att byta namn eller ikon – tryck 🗑 två gånger för att ta bort."
        : newCat ? "Skapa en egen kategori – den dyker upp bland kategoriknapparna direkt."
        : "Välj kategori. Tryck ✏️ för att ändra namn, pris, kategori eller ikon – tryck 🗑 två gånger för att ta bort."}</div>
      <div class="chips">${Object.entries(cats).map(([k, v]) => `<button class="chip ${k === this._filter ? "on" : ""}" data-cat="${k}">${esc(v.name)} (${this.chores.filter((c) => c.category === k).length})</button>`).join("")}<button class="chip ${weekly ? "on" : ""}" data-cat="__weekly"><ha-icon icon="mdi:star-circle" style="--mdc-icon-size:16px"></ha-icon>&nbsp;Veckopeng (${this.weeklyTasks.length})</button><button class="chip ${newCat ? "on" : ""}" data-cat="__newcat"><ha-icon icon="mdi:plus" style="--mdc-icon-size:16px"></ha-icon>&nbsp;Ny kategori</button></div>
      ${newCat ? this._catEditor("c", this._newCat, "addcat", "Skapa kategori") + this._msgHtml() : ""}
      ${cat ? (() => {
        const n = this.chores.filter((c) => c.category === this._filter).length;
        const confirming = this._confirmDel === `cat:${this._filter}`;
        const header = `<div class="row ${confirming ? "danger" : ""}" style="margin-bottom:8px;background:rgba(46,125,50,.18);border-color:rgba(129,199,132,.5)">
            <div class="ico"><ha-icon icon="${esc(cat.icon)}"></ha-icon></div>
            <div class="title">Kategori: ${esc(cat.name)}<small>${confirming
              ? (n ? `Tryck på 🗑 igen – tar även bort ${n} ${n === 1 ? "syssla" : "sysslor"}!` : "Tryck på 🗑 igen för att ta bort")
              : `${n} ${n === 1 ? "syssla" : "sysslor"}`}</small></div>
            <button class="rbtn" data-act="catedit" title="Ändra kategori"><ha-icon icon="mdi:pencil"></ha-icon></button>
            ${Object.keys(cats).length > 1 ? `<button class="rbtn del" data-act="catdel" title="Ta bort kategori"><ha-icon icon="mdi:trash-can-outline"></ha-icon></button>` : ""}
          </div>`;
        return header + (this._catEdit?.id === this._filter ? this._catEditor("c", this._catEdit, "catsave", "Spara") : "");
      })() : ""}
      ${weekly ? `<div class="editor" style="margin-bottom:8px">
          <label>Nytt krav</label>
          <div class="iconin"><input data-t="title" placeholder="t.ex. Borstat tänderna" value="${esc(this._newTask.title)}" enterkeyhint="done"><button class="ok" data-act="addtask"><ha-icon icon="mdi:plus"></ha-icon>Lägg till</button></div>
          <div style="margin-top:8px">${this._iconPicker("t", this._newTask)}</div>
        </div>` : ""}
      ${newCat ? "" : `<div class="wrap">${rows || `<div class="empty">Inga sysslor här ännu – lägg till en ovanför</div>`}</div>`}`;
  }
  _bindIconPicker(prefix, obj) {
    const root = this.shadowRoot;
    const update = () => {
      const cur = this._effectiveIcon(obj);
      root.querySelector(`[data-preview="${prefix}"]`)?.setAttribute("icon", cur);
      const inp = root.querySelector(`input[data-${prefix}="icon"]`);
      if (inp) inp.placeholder = `Automatisk: ${cur}`;
      root.querySelectorAll(`[data-pick="${prefix}"]`).forEach((b) => b.classList.toggle("on", b.dataset.icon === cur));
    };
    root.querySelector(`[data-toggleicons="${prefix}"]`)?.addEventListener("click", () => {
      this._openPicker = this._openPicker === prefix ? null : prefix;
      this._rerender();
    });
    root.querySelectorAll(`[data-pick="${prefix}"]`).forEach((b) => b.addEventListener("click", () => {
      obj.icon = b.dataset.icon;
      const inp = root.querySelector(`input[data-${prefix}="icon"]`);
      if (inp) inp.value = obj.icon;
      update();
    }));
    root.querySelectorAll(`[data-${prefix}]`).forEach((el) => {
      el.addEventListener(el.tagName === "SELECT" ? "change" : "input", () => {
        obj[el.dataset[prefix]] = el.value;
        update();
      });
    });
  }
  _bindChores() {
    const root = this.shadowRoot;
    this._bindIconPicker("f", this._form);
    if (this._editing) this._bindIconPicker("e", this._edit);
    const catObj = this._filter === "__newcat" ? this._newCat : (this._catEdit?.id === this._filter ? this._catEdit : null);
    if (catObj) {
      this._bindIconPicker("c", catObj);
      root.querySelector('input[data-c="title"]')?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") (this._filter === "__newcat" ? this._addCat() : this._saveCat());
      });
    }
    root.querySelector('[data-act="addcat"]')?.addEventListener("click", () => this._addCat());
    root.querySelector('[data-act="catsave"]')?.addEventListener("click", () => this._saveCat());
    root.querySelector('[data-act="catcancel"]')?.addEventListener("click", () => {
      this._catEdit = null;
      if (this._filter === "__newcat") this._filter = Object.keys(this.categories)[0];
      this._rerender();
    });
    root.querySelector('[data-act="catedit"]')?.addEventListener("click", () => {
      const c = this.categories[this._filter];
      this._catEdit = this._catEdit?.id === this._filter ? null : { id: this._filter, title: c.name, icon: c.icon, kind: "cat" };
      this._confirmDel = null;
      this._rerender();
    });
    root.querySelector('[data-act="catdel"]')?.addEventListener("click", () => this._delete(`cat:${this._filter}`));
    if (this._filter === "__weekly") {
      this._bindIconPicker("t", this._newTask);
      root.querySelector('input[data-t="title"]')?.addEventListener("keydown", (e) => { if (e.key === "Enter") this._addTask(); });
      root.querySelector('[data-act="addtask"]')?.addEventListener("click", () => this._addTask());
    }
    root.querySelector('input[data-f="title"]')?.addEventListener("keydown", (e) => { if (e.key === "Enter") this._add(); });
    root.querySelectorAll("[data-cat]").forEach((el) => el.addEventListener("click", () => {
      this._filter = el.dataset.cat; this._editing = null; this._confirmDel = null; this._catEdit = null; this._msg = null; this._rerender();
    }));
    root.querySelectorAll("[data-edit]").forEach((el) => el.addEventListener("click", (ev) => {
      if (ev.target.closest("[data-del]")) return;
      ev.stopPropagation();
      const c = this._adminItems().find((x) => x.id === el.dataset.edit);
      if (!c) return;
      this._editing = this._editing === c.id ? null : c.id;
      this._edit = { ...c };
      this._confirmDel = null;
      this._rerender();
    }));
    root.querySelectorAll("[data-del]").forEach((el) => el.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this._delete(el.dataset.del);
    }));
    root.querySelector('[data-act="add"]')?.addEventListener("click", () => this._add());
    root.querySelector('[data-act="cancel"]')?.addEventListener("click", () => { this._editing = null; this._rerender(); });
    root.querySelector('[data-act="save"]')?.addEventListener("click", () => this._save());
  }
  async _add() {
    const f = this._form;
    const title = (f.title || "").trim();
    if (title.length < 2) { this._msg = { ok: false, text: "Skriv ett namn på sysslan" }; return this._rerender(); }
    const data = { title, category: f.category, reward: parseInt(f.reward, 10) || 0, icon: this._effectiveIcon(f) };
    const btn = this.shadowRoot.querySelector('[data-act="add"]');
    if (btn) btn.disabled = true;
    if (await this._call("add_chore", data)) {
      this._msg = { ok: true, text: `"${title}" tillagd i ${this.categories[f.category]?.name || f.category}` };
      this._form = { ...f, title: "", icon: "" };
      this._filter = f.category;
    } else {
      this._msg = { ok: false, text: "Kunde inte lägga till – se felmeddelandet" };
    }
    this._rerender();
  }
  async _addCat() {
    const c = this._newCat;
    const name = (c.title || "").trim();
    if (name.length < 2) { this._msg = { ok: false, text: "Skriv ett namn på kategorin" }; return this._rerender(); }
    if (await this._call("add_category", { name, icon: this._effectiveIcon(c) })) {
      this._msg = { ok: true, text: `Kategorin "${name}" skapad` };
      this._newCat = { title: "", icon: "", kind: "cat" };
      this._pendingCat = name;   // väljs när den dyker upp i sensorn
    }
    this._rerender();
  }
  async _saveCat() {
    const c = this._catEdit;
    if (!c) return;
    if (await this._call("update_category", { category_id: c.id, name: String(c.title || "").trim(), icon: this._effectiveIcon(c) })) {
      this._catEdit = null;
    }
    this._rerender();
  }
  async _addTask() {
    const t = this._newTask;
    const title = (t.title || "").trim();
    if (title.length < 2) { this._msg = { ok: false, text: "Skriv ett namn på kravet" }; return this._rerender(); }
    if (await this._call("add_weekly_task", { title, icon: this._effectiveIcon({ ...t, kind: "task" }) })) {
      this._msg = { ok: true, text: `Kravet "${title}" tillagt` };
      this._newTask = { title: "", icon: "", kind: "task" };
    }
    this._rerender();
  }
  async _save() {
    const e = this._edit;
    if (e.kind === "task") {
      if (await this._call("update_weekly_task", { task_id: e.tid, title: String(e.title || "").trim(), icon: this._effectiveIcon(e) })) {
        this._editing = null;
      }
      return this._rerender();
    }
    const ok = await this._call("update_chore", {
      chore_id: e.id, title: String(e.title || "").trim(), category: e.category,
      reward: parseInt(e.reward, 10) || 0, icon: this._effectiveIcon(e),
    });
    if (ok) { this._editing = null; this._filter = e.category; }
    this._rerender();
  }
  async _delete(id) {
    if (this._confirmDel !== id) {
      this._confirmDel = id;
      clearTimeout(this._delTimer);
      this._delTimer = setTimeout(() => { this._confirmDel = null; this._rerender(); }, 5000);
      return this._rerender();
    }
    clearTimeout(this._delTimer);
    if (id.startsWith("cat:")) {
      const catId = id.slice(4), name = this.categories[catId]?.name || catId;
      if (await this._call("delete_category", { category_id: catId })) {
        this._msg = { ok: true, text: `Kategorin "${name}" borttagen` };
        this._catEdit = null;
        this._filter = Object.keys(this.categories).find((k) => k !== catId) || "__weekly";
      }
      this._confirmDel = null;
      return this._rerender();
    }
    const item = this._adminItems().find((c) => c.id === id);
    const title = item?.title || id;
    const ok = item?.kind === "task"
      ? await this._call("delete_weekly_task", { task_id: item.tid })
      : await this._call("delete_chore", { chore_id: id });
    if (ok) {
      this._msg = { ok: true, text: `"${title}" borttagen` };
      if (this._editing === id) this._editing = null;
    }
    this._confirmDel = null;
    this._rerender();
  }

  // ---- flik: barn & veckopeng ----
  _kidForm(k) {
    const a = k.attributes;
    const cur = this._kids[a.child_id];
    const fresh = {
      name: a.child_name, color: a.child_color || CHILD_COLORS[0], icon: a.child_icon || CHILD_ICONS[0],
      weekly_amount: a.weekly_amount ?? 50, goal_name: a.goal_name || "", goal_target: a.goal_target ?? 200,
    };
    if (!cur || !cur.dirty) this._kids[a.child_id] = { ...fresh, dirty: false };
    return this._kids[a.child_id];
  }
  _adminKids() {
    const kids = this.allKids;
    const blocks = kids.map((k) => {
      const a = k.attributes, f = this._kidForm(k), id = a.child_id;
      const removing = this._confirmRemoveKid === id;
      return `<div class="kid" style="border-left-color:${esc(f.color)}">
        <h4><ha-icon icon="${esc(f.icon)}"></ha-icon>${esc(a.child_name)} <span style="opacity:.6;font-weight:400">· ${esc(k.state)} kr · ${a.weekly_paid ? "veckopeng utbetald ✓" : `${Object.values(a.weekly_tasks || {}).filter(Boolean).length}/${Object.keys(a.weekly_tasks || {}).length} krav`}</span></h4>
        <div class="grid">
          <div class="full"><label>Namn</label><input data-k="${id}" data-field="name" value="${esc(f.name)}"></div>
          <div class="full"><label>Färg</label><div class="icons">${CHILD_COLORS.map((c) => `<button class="swatch ${c === f.color ? "on" : ""}" data-k="${id}" data-color="${c}" style="background:${c}"></button>`).join("")}</div></div>
          <div class="full"><label>Ikon</label><div class="icons">${CHILD_ICONS.map((i) => `<button class="${i === f.icon ? "on" : ""}" data-k="${id}" data-kicon="${i}"><ha-icon icon="${i}"></ha-icon></button>`).join("")}</div></div>
          <div><label>Veckopeng (kr)</label><input data-k="${id}" data-field="weekly_amount" type="number" inputmode="numeric" min="0" step="5" value="${esc(f.weekly_amount)}"></div>
          <div><label>Målbelopp (kr)</label><input data-k="${id}" data-field="goal_target" type="number" inputmode="numeric" min="1" step="10" value="${esc(f.goal_target)}"></div>
          <div class="full"><label>Sparmål</label><input data-k="${id}" data-field="goal_name" value="${esc(f.goal_name)}"></div>
        </div>
        <div class="actions">
          ${kids.length > 1 ? `<button class="${removing ? "danger" : "sec"}" data-removekid="${id}"><ha-icon icon="mdi:account-remove"></ha-icon>${removing ? "Säker? Saldo och historik försvinner" : "Ta bort"}</button>` : ""}
          <button class="ok" data-savekid="${id}"><ha-icon icon="mdi:content-save"></ha-icon>Spara</button>
        </div>
      </div>`;
    }).join("");
    const a = this.attrs;
    return `<div class="hint">Veckopengen kan hämtas på ${esc(a.payout_day || "fredag")} när alla krav är klara och nollställs på ${esc(a.weekly_reset_day || "söndag")} natt. Med ångra-läget på kan du betala ut en annan dag.</div>
      ${blocks}
      <div class="kid">
        <h4><ha-icon icon="mdi:account-plus"></ha-icon>Lägg till barn</h4>
        <div class="iconin"><input data-newkid placeholder="Namn" value="${esc(this._newKid)}" enterkeyhint="done"><button class="ok" data-act="addkid"><ha-icon icon="mdi:plus"></ha-icon>Lägg till</button></div>
      </div>
      ${this._msgHtml()}`;
  }
  _bindKids() {
    const root = this.shadowRoot;
    root.querySelectorAll("input[data-k]").forEach((el) => el.addEventListener("input", () => {
      const f = this._kids[el.dataset.k];
      f[el.dataset.field] = el.value; f.dirty = true;
    }));
    const pick = (attr, field) => root.querySelectorAll(`[data-${attr}]`).forEach((el) => el.addEventListener("click", () => {
      const f = this._kids[el.dataset.k];
      f[field] = el.dataset[attr === "kicon" ? "kicon" : "color"]; f.dirty = true;
      root.querySelectorAll(`[data-${attr}][data-k="${el.dataset.k}"]`).forEach((b) => b.classList.toggle("on", b === el));
    }));
    pick("color", "color");
    pick("kicon", "icon");
    root.querySelectorAll("[data-savekid]").forEach((el) => el.addEventListener("click", async () => {
      const cid = el.dataset.savekid, f = this._kids[cid];
      const ok = await this._call("update_child", {
        child_id: cid, name: String(f.name || "").trim(), color: f.color, icon: f.icon,
        weekly_amount: parseInt(f.weekly_amount, 10) || 0,
        goal_name: String(f.goal_name || "").trim() || "Sparmål", goal_target: parseInt(f.goal_target, 10) || 1,
      });
      if (ok) { f.dirty = false; this._msg = { ok: true, text: `${f.name} sparad ✓` }; }
      this._rerender();
    }));
    root.querySelectorAll("[data-removekid]").forEach((el) => el.addEventListener("click", async () => {
      const cid = el.dataset.removekid;
      if (this._confirmRemoveKid !== cid) { this._confirmRemoveKid = cid; return this._rerender(); }
      this._confirmRemoveKid = null;
      const name = this._kids[cid]?.name || cid;
      if (await this._call("remove_child", { child_id: cid })) {
        delete this._kids[cid];
        this._msg = { ok: true, text: `${name} borttagen` };
      }
      this._rerender();
    }));
    const newKid = root.querySelector("[data-newkid]");
    newKid.addEventListener("input", () => { this._newKid = newKid.value; });
    const add = async () => {
      const name = this._newKid.trim();
      if (!name) { this._msg = { ok: false, text: "Skriv ett namn" }; return this._rerender(); }
      if (await this._call("add_child", { name })) { this._msg = { ok: true, text: `${name} tillagd 🎉` }; this._newKid = ""; }
      this._rerender();
    };
    newKid.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
    root.querySelector('[data-act="addkid"]').addEventListener("click", add);
  }

  // ---- flik: pengar ----
  _adminMoney() {
    const m = this._money;
    const kids = this.allKids;
    return `<h3><ha-icon icon="mdi:cash-edit"></ha-icon> Justera saldo</h3>
      <div class="grid">
        <div><label>Belopp (minus för att dra av)</label><input data-m="amount" type="number" inputmode="numeric" step="5" placeholder="t.ex. 20 eller -20" value="${esc(m.amount)}"></div>
        <div><label>Anteckning (valfri)</label><input data-m="note" placeholder="t.ex. Köpte godis" value="${esc(m.note)}"></div>
      </div>
      <div class="actions">${kids.map((k) => `<button data-pay="${esc(k.attributes.child_id)}" data-name="${esc(k.attributes.child_name)}" style="background:${rgba(k.attributes.child_color, 0.6)}">${esc(k.attributes.child_name)} (${esc(k.state)} kr)</button>`).join("")}</div>
      ${this._msgHtml()}
      <h3 style="margin-top:18px"><ha-icon icon="mdi:history"></ha-icon> Rensa historik</h3>
      <div class="actions">${kids.map((k) => {
        const id = k.attributes.child_id, c = this._confirmClear === id;
        return `<button class="${c ? "danger" : "sec"}" data-clear="${esc(id)}">${c ? "Säker? Tryck igen" : esc(k.attributes.child_name)}</button>`;
      }).join("")}</div>`;
  }
  _bindMoney() {
    const root = this.shadowRoot;
    root.querySelectorAll("[data-m]").forEach((el) => el.addEventListener("input", () => { this._money[el.dataset.m] = el.value; }));
    root.querySelectorAll("[data-pay]").forEach((el) => el.addEventListener("click", async () => {
      const amount = parseInt(this._money.amount, 10);
      if (!amount) { this._msg = { ok: false, text: "Skriv ett belopp först" }; return this._rerender(); }
      const data = { child_id: el.dataset.pay, amount };
      if (this._money.note.trim()) data.note = this._money.note.trim();
      if (await this._call("adjust_balance", data)) {
        this._msg = { ok: true, text: `${amount > 0 ? "+" : ""}${amount} kr till ${el.dataset.name}` };
        this._money = { amount: "", note: "" };
      }
      this._rerender();
    }));
    root.querySelectorAll("[data-clear]").forEach((el) => el.addEventListener("click", async () => {
      const id = el.dataset.clear;
      if (this._confirmClear !== id) { this._confirmClear = id; return this._rerender(); }
      this._confirmClear = null;
      if (await this._call("clear_history", { child_id: id })) this._msg = { ok: true, text: "Historiken rensad" };
      this._rerender();
    }));
  }

  // ---- flik: PIN ----
  _adminPin() {
    const p = this._pinForm;
    const field = (k, label) => `<div class="full"><label>${label}</label><input data-p="${k}" type="password" inputmode="numeric" autocomplete="off" maxlength="8" value="${esc(p[k])}"></div>`;
    return `<h3><ha-icon icon="mdi:dialpad"></ha-icon> Byt PIN-kod</h3>
      <div class="grid">${field("current", "Nuvarande PIN-kod")}${field("next", "Ny PIN-kod (4–8 siffror)")}${field("repeat", "Upprepa ny PIN-kod")}</div>
      <div class="actions"><button class="ok" data-act="pin"><ha-icon icon="mdi:content-save"></ha-icon>Byt PIN-kod</button></div>
      ${this._msgHtml()}
      <div class="hint" style="margin-top:10px">PIN-koden sparas krypterad (hash) i Home Assistant och kontrolleras där – den syns inte i dashboarden.</div>`;
  }
  _bindPin() {
    const root = this.shadowRoot;
    root.querySelectorAll("[data-p]").forEach((el) => el.addEventListener("input", () => { this._pinForm[el.dataset.p] = el.value; }));
    root.querySelector('[data-act="pin"]').addEventListener("click", async () => {
      const p = this._pinForm;
      if (!/^\d{4,8}$/.test(p.next)) { this._msg = { ok: false, text: "Ny PIN-kod måste vara 4–8 siffror" }; return this._rerender(); }
      if (p.next !== p.repeat) { this._msg = { ok: false, text: "De nya PIN-koderna är inte lika" }; return this._rerender(); }
      try {
        await this._hass.callWS({ type: `${DOMAIN}/change_pin`, current_pin: p.current, new_pin: p.next });
        this._msg = { ok: true, text: "PIN-koden är bytt ✓" };
        this._pinForm = { current: "", next: "", repeat: "" };
      } catch (e) {
        this._msg = { ok: false, text: e.message || String(e) };
        this._pinForm.current = "";
      }
      this._rerender();
    });
  }

  getCardSize() { return { admin: 10, history: 4, goal: 2, weekly: 4, kids: 1, categories: 2 }[this.mode] || 6; }
  static getStubConfig() { return { mode: "chores" }; }
}

// Bakåtkompatibelt alias
class BarnensSysslorAdminCard extends BarnensSysslorCard {
  setConfig(config) { super.setConfig({ ...config, mode: "admin" }); }
}

customElements.get("barnens-sysslor-card") || customElements.define("barnens-sysslor-card", BarnensSysslorCard);
customElements.get("barnens-sysslor-admin-card") || customElements.define("barnens-sysslor-admin-card", BarnensSysslorAdminCard);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "barnens-sysslor-card")) {
  window.customCards.push({ type: "barnens-sysslor-card", name: "Barnens Sysslor", description: "Sysslor, veckopeng, sparmål och föräldraadmin (välj mode)" });
}
console.info(`%c BARNENS-SYSSLOR-CARD %c ${VERSION} `, "background:#2e7d32;color:#fff", "background:#333;color:#fff");

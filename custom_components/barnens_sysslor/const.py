"""Konstanter för Barnens Sysslor."""
from __future__ import annotations

DOMAIN = "barnens_sysslor"
STORAGE_KEY = "barnens_sysslor.data"
STORAGE_VERSION = 1
SIGNAL_UPDATE = f"{DOMAIN}_update"
SIGNAL_CHILDREN_CHANGED = f"{DOMAIN}_children_changed"

VERSION = "3.2.1"
CARD_FILE = "barnens-sysslor-card.js"
LOCAL_CARD_URL = f"/local/{DOMAIN}/{CARD_FILE}"

HISTORY_LENGTH = 50
RESET_HOUR = 1            # dagens sysslor nollställs kl 01:00
PAYOUT_WEEKDAY = 4        # fredag – veckopengen kan hämtas fr.o.m. denna dag
WEEKLY_RESET_WEEKDAY = 6  # söndag – veckokraven nollställs (kl RESET_HOUR)
DEFAULT_WEEKLY_AMOUNT = 50
DEFAULT_PIN = "1234"

CONF_CHILDREN = "children"
CONF_PIN = "pin"

WEEKDAY_SV = ["Mån", "Tis", "Ons", "Tor", "Fre", "Lör", "Sön"]
WEEKDAY_LONG_SV = ["måndag", "tisdag", "onsdag", "torsdag", "fredag", "lördag", "söndag"]

# Färg + ikon som nya barn får i tur och ordning (kan ändras i adminkortet)
CHILD_COLORS = ["#f48fb1", "#ce93d8", "#90caf9", "#ffcc80", "#80cbc4", "#a5d6a7", "#ef9a9a", "#fff59d"]
CHILD_ICONS = ["mdi:face-woman-shimmer", "mdi:face-woman", "mdi:face-man-shimmer", "mdi:face-man",
               "mdi:robot-happy", "mdi:cat", "mdi:unicorn-variant", "mdi:rocket-launch"]

# Standardkategorier – kan ändras i adminkortet
DEFAULT_CATEGORIES = {
    "kok": {"name": "Kök", "icon": "mdi:silverware-fork-knife"},
    "stad": {"name": "Städ", "icon": "mdi:broom"},
    "tvatt": {"name": "Tvätt", "icon": "mdi:washing-machine"},
    "utomhus": {"name": "Ute/Bil", "icon": "mdi:tree"},
    "husdjur": {"name": "Husdjur", "icon": "mdi:paw"},
}

# Standardkrav för veckopengen – kan ändras i adminkortet (gäller alla barn)
DEFAULT_WEEKLY_TASKS = [
    {"id": "gjort_laxan", "title": "Gjort läxan", "icon": "mdi:book-open-variant"},
    {"id": "ordning_rum", "title": "Ordning på rummet", "icon": "mdi:bed"},
    {"id": "varit_trevlig", "title": "Varit trevlig", "icon": "mdi:emoticon-happy"},
    {"id": "hjalpt_till", "title": "Hjälpt till hemma", "icon": "mdi:hand-heart"},
]

DEFAULT_CHORES = [
    # Kök och matlagning
    {"id": "duka", "category": "kok", "title": "Duka fram och duka av bordet", "reward": 10, "icon": "mdi:silverware-fork-knife"},
    {"id": "torka_bank", "category": "kok", "title": "Torka av köksbänkar och matbord", "reward": 10, "icon": "mdi:spray-bottle"},
    {"id": "diskmaskin", "category": "kok", "title": "Tömma eller fylla diskmaskinen", "reward": 15, "icon": "mdi:dishwasher"},
    {"id": "diska_hand", "category": "kok", "title": "Diska för hand (efter en middag)", "reward": 25, "icon": "mdi:hand-wash"},
    {"id": "skala_potatis", "category": "kok", "title": "Skala potatis och grönsaker", "reward": 15, "icon": "mdi:carrot"},
    {"id": "laga_middag", "category": "kok", "title": "Laga en hel middag till familjen", "reward": 60, "icon": "mdi:chef-hat"},
    # Städning inomhus
    {"id": "sopor", "category": "stad", "title": "Gå ut med sopor och återvinning", "reward": 10, "icon": "mdi:trash-can"},
    {"id": "dammtorka", "category": "stad", "title": "Dammtorka ett rum", "reward": 15, "icon": "mdi:feather"},
    {"id": "putsa_speglar", "category": "stad", "title": "Putsa speglar och glasytor", "reward": 20, "icon": "mdi:mirror"},
    {"id": "dammsuga_rum", "category": "stad", "title": "Dammsuga ett enskilt rum", "reward": 20, "icon": "mdi:vacuum"},
    {"id": "dammsuga_hela", "category": "stad", "title": "Dammsuga hela hemmet", "reward": 50, "icon": "mdi:vacuum-outline"},
    {"id": "vatttorka_golv", "category": "stad", "title": "Våttorka golven i hela hemmet", "reward": 50, "icon": "mdi:pail"},
    {"id": "stada_toalett", "category": "stad", "title": "Städa toalett och handfat", "reward": 40, "icon": "mdi:toilet"},
    {"id": "storstada_badrum", "category": "stad", "title": "Storstäda hela badrummet", "reward": 70, "icon": "mdi:shower"},
    {"id": "putsa_fonster", "category": "stad", "title": "Putsa fönster (per fönster)", "reward": 20, "icon": "mdi:window-closed-variant"},
    # Tvätt och kläder
    {"id": "vika_strumpor", "category": "tvatt", "title": "Para ihop och vika strumpor", "reward": 15, "icon": "mdi:shoe-print"},
    {"id": "starta_tvatt", "category": "tvatt", "title": "Sortera tvätt och starta en maskin", "reward": 15, "icon": "mdi:washing-machine"},
    {"id": "hanga_tvatt", "category": "tvatt", "title": "Hänga upp en maskin blöt tvätt", "reward": 20, "icon": "mdi:hanger"},
    {"id": "vika_tvatt", "category": "tvatt", "title": "Vika ren tvätt och lägga in i skåp", "reward": 25, "icon": "mdi:tshirt-crew"},
    {"id": "byta_sangklader", "category": "tvatt", "title": "Byta sängkläder i en säng", "reward": 20, "icon": "mdi:bed"},
    # Utomhus och fordon
    {"id": "vattna_blommor", "category": "utomhus", "title": "Vattna alla blommor (inne/ute)", "reward": 10, "icon": "mdi:watering-can"},
    {"id": "sopa_altan", "category": "utomhus", "title": "Sopa altanen eller entrétrappan", "reward": 15, "icon": "mdi:broom"},
    {"id": "rensa_ogras", "category": "utomhus", "title": "Rensa ogräs (30 minuter)", "reward": 40, "icon": "mdi:sprout"},
    {"id": "kratta_lov", "category": "utomhus", "title": "Kratta löv (30 minuter)", "reward": 40, "icon": "mdi:leaf"},
    {"id": "klippa_gras", "category": "utomhus", "title": "Klippa gräsmattan", "reward": 75, "icon": "mdi:mower"},
    {"id": "skotta_sno", "category": "utomhus", "title": "Skotta snö på uppfart och gång", "reward": 75, "icon": "mdi:snowflake"},
    {"id": "dammsuga_bil", "category": "utomhus", "title": "Dammsuga bilen invändigt", "reward": 50, "icon": "mdi:car-seat"},
    {"id": "tvatta_bil", "category": "utomhus", "title": "Tvätta bilen utvändigt för hand", "reward": 100, "icon": "mdi:car-wash"},
    # Husdjur
    {"id": "husdjur_mat", "category": "husdjur", "title": "Fylla på mat och friskt vatten", "reward": 5, "icon": "mdi:bowl-mix"},
    {"id": "kattlada", "category": "husdjur", "title": "Rengöra kattlåda eller bur", "reward": 20, "icon": "mdi:cat"},
    {"id": "rasta_hund", "category": "husdjur", "title": "Rasta hunden (20–30 min)", "reward": 25, "icon": "mdi:dog-side"},
]


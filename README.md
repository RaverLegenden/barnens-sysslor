# Barnens Sysslor & Sparbössa

En Home Assistant-integration för barnens sysslor, veckopeng och sparmål – gjord för en surfplatta på väggen.

✅ **Testad med Home Assistant 2026.11.3** (senaste stabila versionen i november 2026) och 2026.10.4. Kräver 2026.10 eller nyare.
📱 **Mobilversion på gång** – se [På gång](#på-gång).

- **Sysslor i kategorier** – från början kök, städ, tvätt, ute/bil och husdjur, men du skapar, döper om och tar bort kategorier som du vill. Barnen trycker när de gjort något och pengarna hamnar i sparbössan. Varje syssla kan göras en gång per dag; listan nollställs kl 01:00.
- **Veckopeng** med egna krav – från början läxan, ordning på rummet, varit trevlig och hjälpt till, men du lägger till, byter namn på och tar bort krav som du vill. Kan hämtas på fredag när alla krav är klara, nollställs söndag natt. Om veckopengen uteblev syns det i historiken.
- **Sparmål** med förloppsmätare och **historik** över allt som hänt.
- **Föräldrakontroll med PIN-kod**: lägg till/ändra/ta bort sysslor, lägg till och byt namn på barn, ställ in veckopeng och sparmål, justera saldo, ångra bockar och byt PIN-kod.
- Allt sköts från dashboarden – inga hjälpentiteter, automationer eller andra kort behövs.

## Så ser det ut

![Översikt: välj barn, sparmål, veckopeng, kategorier och dagens sysslor. Föräldrakontrollen är låst med PIN-kod.](docs/bilder/oversikt.png)

**Föräldrakontrollen** – upplåst med nedräkning och Lås-knapp, ångra-läge och flikar för sysslor, barn, pengar och PIN. Ikonen gissas från namnet på sysslan, eller så väljer du en själv.

![Föräldrakontrollen: lägg till syssla med ikonval](docs/bilder/foraldrakontroll.png)

<table>
<tr>
<td width="50%"><b>Ändra eller ta bort</b> – sysslor, kategorier och veckokrav.<br><br><img src="docs/bilder/andra-och-ta-bort.png" alt="Ändra eller ta bort sysslor, kategorier och veckokrav"></td>
<td width="50%"><b>Barn</b> – namn, färg, ikon, veckopeng och sparmål.<br><br><img src="docs/bilder/barn-och-veckopeng.png" alt="Inställningar per barn"></td>
</tr>
</table>

**Pengar och historik** – justera saldo med en anteckning. Allt som händer syns i historiken.

![Justera saldo och historik](docs/bilder/pengar-och-historik.png)

## Installation

### Med HACS (rekommenderas)
1. HACS → ⋮ → **Anpassade repositories** → klistra in `https://github.com/RaverLegenden/barnens-sysslor`, typ **Integration**.
2. Sök upp **Barnens Sysslor & Sparbössa** i HACS och installera.
3. Starta om Home Assistant.

### Manuellt
Kopiera mappen `custom_components/barnens_sysslor` till `config/custom_components/` i din Home Assistant och starta om.
(Har du terminalåtkomst: `./deploy.sh /sökväg/till/config [containernamn]`.)

## Kom igång
1. **Inställningar → Enheter & tjänster → Lägg till integration → Barnens Sysslor.**
2. Skriv barnens namn separerade med komma (t.ex. `Alva, Ture`). PIN-koden är **1234** från början – byt den direkt i rutan eller senare under fliken **PIN** i föräldrakontrollen.
3. Lägg till dashboarden:
   - **Inställningar → Dashboards → Lägg till dashboard → Ny dashboard från grunden**, och öppna den.
   - **Penna (Redigera) → ⋮ → Rå konfigurationsredigerare.**
   - Markera **allt** som står där, ta bort det och klistra in hela [`examples/dashboard.yaml`](examples/dashboard.yaml). Spara.

   Kortet registreras automatiskt, du behöver inte lägga till någon resurs. Vill du hellre lägga korten i en befintlig dashboard: lägg till ett kort, välj **Manuellt** och skriv t.ex. `type: custom:barnens-sysslor-card` och `mode: chores`.

Varje barn får en sensor, t.ex. `sensor.alva_sparbossa`, med saldot som värde.

## Kortet
Ett och samma kort, `custom:barnens-sysslor-card`, med olika `mode`:

| mode | Visar |
|---|---|
| `kids` | Knappar för att välja barn (färg och ikon väljs i föräldrakontrollen) |
| `categories` | Knappar för att välja kategori |
| `chores` | Dagens sysslor i vald kategori för valt barn |
| `weekly` | Veckokraven och knappen för att hämta veckopengen |
| `goal` | Sparmålet med förloppsmätare |
| `history` | Senaste händelserna (`history_rows: 8`) |
| `admin` | Föräldrakontrollen bakom PIN-kod |

Valt barn och vald kategori delas mellan alla kort på samma skärm och kommer ihåg sig per enhet.
Vill du låsa ett kort till ett visst barn: `child: alva`. Låsa en kategori: `category: kok`.

Admin-kortet har `relock_seconds` (autolås efter inaktivitet, standard 180) och `parent_timeout` (hur länge ångra-läget är på, standard 120).

## Föräldrakontrollen
Lås upp med PIN-koden (**1234** om du inte bytt den). Kortet låser sig självt efter 3 minuter utan aktivitet, eller med **Lås**-knappen.

- **Ångra-läge** – slå på, tryck sedan på en gjord syssla för att ångra den (pengarna dras tillbaka). Låter dig också betala ut veckopeng en annan dag än fredag.
- **Sysslor** – lägg till (ikonen gissas från namnet, eller välj själv), ändra med ✏️, ta bort med 🗑 (tryck två gånger).
  Under **Ändra eller ta bort** visas vald kategori överst – ✏️ byter namn/ikon, 🗑 tar bort kategorin (och dess sysslor, du får se hur många). **＋ Ny kategori** skapar en egen.
  Där finns även **Veckopeng** – lägg till, ändra och ta bort kraven för veckopengen (gäller alla barn).
- **Barn** – byt namn, färg och ikon, ställ in veckopeng och sparmål, lägg till eller ta bort barn.
- **Pengar** – lägg till eller dra av valfritt belopp med anteckning, rensa historik.
- **PIN** – byt PIN-kod.

> PIN-koden sparas som en hash och kontrolleras av Home Assistant. Den skyddar dashboarden – men den som har ett eget administratörskonto i Home Assistant kan fortfarande anropa tjänsterna direkt. Ge inte barnen ett adminkonto.

## Tjänster
Allt kortet gör finns också som tjänster under `barnens_sysslor.*`, så du kan använda dem i automationer:
`complete_chore`, `undo_chore`, `adjust_balance`, `toggle_weekly_task`, `payout_weekly`, `add_chore`, `update_chore`, `delete_chore`, `add_child`, `update_child`, `remove_child`, `add_weekly_task`, `update_weekly_task`, `delete_weekly_task`, `add_category`, `update_category`, `delete_category`, `set_goal`, `reset_daily`, `reset_weekly`, `clear_history`.

Exempel – ge 20 kr i födelsedagspresent:
```yaml
action: barnens_sysslor.adjust_balance
data:
  child_id: alva
  amount: 20
  note: Grattis på födelsedagen!
```

## Data
All data (saldon, sysslor, historik) sparas i `config/.storage/barnens_sysslor.data` och följer med i Home Assistants vanliga backuper.

## På gång
- **Mobilversion** – en färdig dashboard för mobilen med flikarna *Sysslor*, *Veckopeng* och *Förälder*, så att man slipper skrolla. Korten fungerar redan på mobil, men den anpassade mobillayouten är inte klar än.

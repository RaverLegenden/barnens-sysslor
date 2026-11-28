#!/usr/bin/env bash
# Kör en separat test-Home Assistant med integrationen direkt från repot – din riktiga HA påverkas inte.
#
#   ./test-ha.sh start     starta (första gången skapas en tom HA med ett testkonto)
#   ./test-ha.sh restart   starta om – gör det efter att du ändrat i koden
#   ./test-ha.sh logs      följ loggen (Ctrl+C för att sluta)
#   ./test-ha.sh stop      stoppa
#   ./test-ha.sh reset     stoppa och radera testinstansen helt (börja om från noll)
set -euo pipefail

NAME="barnens-sysslor-test"
PORT="${PORT:-8124}"
IMAGE="${IMAGE:-ghcr.io/home-assistant/home-assistant:stable}"
REPO="$(cd "$(dirname "$0")" && pwd)"
DATA="$REPO/.test"
CONFIG="$DATA/config"
CREDS="$DATA/inloggning.txt"
URL="http://localhost:$PORT"
HOST_URL="http://$(hostname -I 2>/dev/null | awk '{print $1}'):$PORT"

wait_up() {
  printf "Väntar på Home Assistant"
  for _ in $(seq 1 90); do
    if curl -s -o /dev/null "$URL/manifest.json"; then echo " – klar"; return 0; fi
    printf "."; sleep 2
  done
  echo; echo "Home Assistant svarade inte. Kolla ./test-ha.sh logs"; exit 1
}

onboard() {
  # Hoppa över välkomstguiden: skapa ett testkonto och godkänn standardinställningarna
  local pw client="$URL/" code token
  # Välkomstguiden blir redo en stund efter att webbservern svarar
  for _ in $(seq 1 60); do
    curl -sf "$URL/api/onboarding" | grep -q '"step":"user"' && break
    sleep 2
  done
  pw="test-$(python3 -c 'import secrets; print(secrets.token_hex(4))')"
  code=$(curl -sf -X POST "$URL/api/onboarding/users" -H "Content-Type: application/json" \
    -d "{\"client_id\":\"$client\",\"name\":\"Test\",\"username\":\"test\",\"password\":\"$pw\",\"language\":\"sv\"}" \
    | python3 -c 'import sys,json;print(json.load(sys.stdin)["auth_code"])')
  token=$(curl -sf -X POST "$URL/auth/token" -d "grant_type=authorization_code&code=$code&client_id=$client" \
    | python3 -c 'import sys,json;print(json.load(sys.stdin)["access_token"])')
  for step in core_config analytics; do
    curl -sf -o /dev/null -X POST "$URL/api/onboarding/$step" -H "Authorization: Bearer $token" -H "Content-Type: application/json" -d '{}'
  done
  curl -sf -o /dev/null -X POST "$URL/api/onboarding/integration" -H "Authorization: Bearer $token" \
    -H "Content-Type: application/json" -d "{\"client_id\":\"$client\",\"redirect_uri\":\"$client\"}"
  printf "Användarnamn: test\nLösenord:     %s\n" "$pw" > "$CREDS"
  chmod 600 "$CREDS"
}

start() {
  if docker ps --format '{{.Names}}' | grep -qx "$NAME"; then
    echo "Testinstansen kör redan."
  elif docker ps -a --format '{{.Names}}' | grep -qx "$NAME"; then
    docker start "$NAME" >/dev/null
  else
    mkdir -p "$CONFIG"
    docker run -d --name "$NAME" --restart unless-stopped -p "$PORT:8123" -e TZ=Europe/Stockholm \
      -v "$CONFIG:/config" \
      -v "$REPO/custom_components/barnens_sysslor:/config/custom_components/barnens_sysslor:ro" \
      "$IMAGE" >/dev/null
  fi
  wait_up
  [[ -f "$CREDS" ]] || onboard
  info
}

info() {
  echo
  echo "Test-Home Assistant: $HOST_URL  (eller $URL på den här datorn)"
  cat "$CREDS" 2>/dev/null || true
  echo
  echo "Testa som en vän skulle göra:"
  echo "  1. Inställningar → Enheter & tjänster → Lägg till integration → Barnens Sysslor"
  echo "  2. Inställningar → Dashboards → Lägg till dashboard (från grunden) → öppna → Redigera → ⋮ → Rå konfigurationsredigerare"
  echo "     → ta bort ALLT som står där och klistra in hela examples/dashboard.yaml"
  echo "  3. Föräldrakontrollen: PIN 1234"
}

case "${1:-}" in
  start) start ;;
  restart) docker restart "$NAME" >/dev/null && wait_up && info ;;
  logs) docker logs -f --tail 50 "$NAME" ;;
  stop) docker stop "$NAME" >/dev/null && echo "Stoppad." ;;
  reset)
    docker rm -f "$NAME" >/dev/null 2>&1 || true
    # Konfigurationen skapades av containern (root) – radera den inifrån en container
    if [[ -d "$DATA" ]]; then
      docker run --rm -v "$REPO:/repo" --entrypoint rm "$IMAGE" -rf /repo/.test
    fi
    echo "Testinstansen är raderad. Kör ./test-ha.sh start för att börja om."
    ;;
  *) sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//' ;;
esac

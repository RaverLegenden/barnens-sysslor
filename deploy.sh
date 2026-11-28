#!/usr/bin/env bash
# Kopiera integrationen till en Home Assistant-konfiguration och starta om HA.
#   ./deploy.sh /sökväg/till/homeassistant/config [docker-containernamn]
set -euo pipefail
CONFIG="${1:?Ange sökvägen till HA:s config-mapp}"
CONTAINER="${2:-}"
SRC="$(cd "$(dirname "$0")" && pwd)/custom_components/barnens_sysslor"
DST="$CONFIG/custom_components/barnens_sysslor"
mkdir -p "$DST"
rsync -a --delete --exclude __pycache__ "$SRC/" "$DST/"
echo "Kopierat till $DST"
if [[ -n "$CONTAINER" ]]; then
  docker restart "$CONTAINER" >/dev/null && echo "Startade om $CONTAINER"
else
  echo "Starta om Home Assistant för att ladda den nya versionen."
fi

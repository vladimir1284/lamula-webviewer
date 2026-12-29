#!/usr/bin/env bash
# Comprobación de SOLO LECTURA de la cadena de avisos tras un despliegue.
# Uso: scripts/smoke-alerts.sh [https://webviewer.ladetec.com]
set -uo pipefail

BASE="${1:-https://webviewer.ladetec.com}"
fails=0

get() { curl -s --max-time 20 "$BASE$1"; }
code() { curl -s --max-time 20 -o /dev/null -w '%{http_code}' "$BASE$1"; }
check() { # nombre, comando que debe salir con 0
  local name="$1"; shift
  if "$@" >/dev/null 2>&1; then echo "ok    $name"; else echo "FALLO $name"; fails=$((fails + 1)); fi
}
is200() { [ "$(code "$1")" = 200 ]; }

push_enabled() { get /api/alerts/config | grep -q '"enabled":true'; }
has_fingerprints() { get /.well-known/assetlinks.json | grep -q sha256_cert_fingerprints; }

# Radar con datos más recientes: el enlace de un aviso apunta a un volumen así.
link=$(get /api/radars | python3 -c '
import json, re, sys
data = json.load(sys.stdin)
radars = data if isinstance(data, list) else data["radars"]
r = max((x for x in radars if x.get("last_seen_at")), key=lambda x: x["last_seen_at"])
print("/%s/153/%s?layers=cells&panel=cells" % (r["site_id"], re.sub("[-:]", "", r["last_seen_at"])[:15]))
' 2>/dev/null)

check "el servidor puede enviar push" push_enabled
check "assetlinks.json con huellas" has_fingerprints
check "service worker" is200 /sw.js
check "hay radares para el enlace" test -n "$link"
check "enlace de un aviso (es): $link" is200 "$link"
check "enlace de un aviso (en)" is200 "/en$link"

[ "$fails" -eq 0 ] || { echo "$fails comprobaciones fallidas"; exit 1; }

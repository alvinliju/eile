#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
: "${KEYCLOAK_DIR:?Set KEYCLOAK_DIR to the Keycloak installation directory}"
: "${EILE_ISSUER:=http://127.0.0.1:8080/realms/eile}"
mkdir -p "$KEYCLOAK_DIR/data/import"
python3 dev/realm.py > "$KEYCLOAK_DIR/data/import/eile-realm.json"
exec "$KEYCLOAK_DIR/bin/kc.sh" start-dev --import-realm \
  --http-host "${EILE_AUTH_BIND:-127.0.0.1}" --hostname "${EILE_ISSUER%/realms/eile}"

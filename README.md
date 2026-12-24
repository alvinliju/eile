# Eile

A free, open-source, self-hostable period-tracking server and calendar.

No ads, no trackers, no analytics SDKs, no hidden scoring rules. This release uses only local device storage. The separate sync API remains available for development. Every product rule, API contract, database table, and forecasting calculation is open to read in [SPEC.md](SPEC.md).

## Download for Android

[Download Eile for Android](https://github.com/alvinliju/eile/releases/latest/download/eile-android.apk)

## Run the browser calendar (no server)

Requires Node 22.12+ or 24.

```sh
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/app/`. For static hosting, run `npm run build` and serve `frontend/dist` over HTTPS. Keep the same origin and browser profile when upgrading so browser-only records remain accessible.

## Run the sync server (FastAPI + PostgreSQL + Keycloak)

Requires PostgreSQL, Python 3.12+, Node 22.12+ or 24, and a [Keycloak distribution](https://www.keycloak.org/downloads) with a supported Java runtime.

### 1. One-time setup

```sh
createdb eile_dev
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
npm --prefix frontend ci
```

Set `EILE_DATABASE_URL` if you use a different PostgreSQL connection string. Tables in `backend/schema.sql` are created idempotently on server startup.

### 2. Start the three processes

```sh
# Terminal 1: Keycloak (imports the Eile dev realm)
KEYCLOAK_DIR=/absolute/path/to/keycloak ./dev/start-keycloak.sh

# Terminal 2: Journal API (docs at http://127.0.0.1:8000/docs)
.venv/bin/python -m uvicorn backend.journal:app --host 127.0.0.1 --port 8000

```

The web and mobile clients do not contact the journal API. Existing server records remain separate. Export any older synced journal from a sync-enabled client before switching.

### Optional: enable account deletion in Keycloak

Initialize the Eile realm once with `./dev/start-keycloak.sh`, stop Keycloak, then provision the dedicated `eile-account-deletion` service client (scoped to `manage-users`):

```sh
umask 077
mkdir -p .dev-secrets
python3 -c 'import secrets; print(secrets.token_urlsafe(36))' > .dev-secrets/bootstrap
python3 -c 'import secrets; print(secrets.token_urlsafe(36))' > .dev-secrets/keycloak-client
export EILE_BOOTSTRAP_SECRET="$(cat .dev-secrets/bootstrap)"
"$KEYCLOAK_DIR/bin/kc.sh" bootstrap-admin service --client-id eile-bootstrap --client-secret:env EILE_BOOTSTRAP_SECRET --no-prompt
unset EILE_BOOTSTRAP_SECRET
./dev/start-keycloak.sh
```

In a second terminal, configure the client (which deletes the temporary bootstrap client) and start FastAPI:

```sh
.venv/bin/python dev/configure-account-deletion.py
export EILE_KEYCLOAK_DELETE_SECRET="$(cat .dev-secrets/keycloak-client)"
.venv/bin/python -m uvicorn backend.journal:app --host 127.0.0.1 --port 8000
```

### Optional: test on a second device over LAN

Use your host LAN IP (replace `192.168.1.20`) before importing the realm into a fresh dev Keycloak directory:

```sh
export EILE_ORIGIN=http://192.168.1.20:5173
export EILE_ISSUER=http://192.168.1.20:8080/realms/eile
EILE_AUTH_BIND=0.0.0.0 KEYCLOAK_DIR=/path/to/fresh/keycloak ./dev/start-keycloak.sh
```

Start FastAPI with the same `EILE_ORIGIN` and `EILE_ISSUER`, and run Vite with `npm --prefix frontend run dev -- --host 0.0.0.0`. Use fictional data only on this development setup.

## Run the local forecasting experiment

The forecasting and walk-forward backtest routes live in a separate local-only app (`backend/main.py`):

```sh
.venv/bin/python -m unittest backend.test_api
.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Test with fictional dates:

```sh
curl http://127.0.0.1:8000/api/v1/forecast \
  -H 'Content-Type: application/json' \
  -d '{"as_of":"2024-03-25","retention_days":0,"periods":[{"start":"2024-01-01"},{"start":"2024-01-29"},{"start":"2024-02-26"},{"start":"2024-03-25"}]}'
```

## Read the code

1. [SPEC.md](SPEC.md) — Open product contract, REST API, Postgres schema, and forecasting rules.
2. [AGENTS.md](AGENTS.md) — Engineering invariants and rules for contributors and coding agents.
3. [frontend/app/main.jsx](frontend/app/main.jsx) — Local vs. synced workspace shell, [Calendar.jsx](frontend/app/Calendar.jsx), and [Dialogs.jsx](frontend/app/Dialogs.jsx).
4. [backend/journal.py](backend/journal.py) — Account journal server, OIDC auth, concurrency guards, retention, and observations.
5. [backend/engine.py](backend/engine.py) & [backend/experiment.py](backend/experiment.py) — Median baseline and experimental neural backtest.

Licensed under the [MIT License](LICENSE).

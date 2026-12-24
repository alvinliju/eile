# Eile

**A free, open-source, local-first period and cycle tracker.**

No ads, no analytics SDKs, no account required, and no paywalls locking your own history. Every product rule, API contract, storage schema, and cycle calculation is documented in [SPEC.md](SPEC.md).

## Highlights

- **Local-first by default:** Your periods, moods, symptoms, sleep, energy, contraception logs, and private daily notes stay on your device.
- **Calendar and cycle ring:** Tap dates directly to log periods, with optional, clearly labeled calendar estimates (never for contraception, toggleable off anytime).
- **Insights and clinic summary:** Cycle trends, multi-cycle symptom and mood patterns that distinguish unlogged gaps from logged days, and a one-page printable appointment summary.
- **Private backup & sync (optional, E2EE):** Sync your journal across devices using a 6-digit email sign-in code and a private backup password. Your backup is encrypted on-device with `AES-256-GCM` (`PBKDF2-SHA256`, 600,000 iterations) before upload, so the server never sees your health data or password.
- **Encrypted Partner Connect (optional, E2EE):** Share a live read-only snapshot (period dates, cycle day, and optional estimates, mood, or symptoms) via a `#partner=<id>.<key>` link. Private notes, sex, contraceptives, and BBT are never shared.
- **Portable data control:** Export or import your full journal as JSON anytime, configure auto-delete retention, or erase local data.

## Download

- **Web app:** Run locally or deploy `frontend/dist` to any HTTPS static host.
- **Android beta APK:** Download from [GitHub Releases](https://github.com/alvinliju/eile/releases/latest) or `/downloads/eile-latest.apk` on a self-hosted deployment.

## Architecture

| Directory | Stack | Purpose |
|---|---|---|
| `frontend/` | React, TypeScript, Vite, Capacitor | Static landing page (`/`), local-first web app (`/app/`), and Android/iOS mobile bundle |
| `blobstore/` | Zero-dependency Rust (`std` only) | Standalone HTTP/1.1 zero-knowledge sync server & append-only chunked blob store (`/api/v1/auth/*`, `/api/v1/vault`, `/api/v1/blobs/*`) |
| `backend/` | Python, FastAPI | Cycle math (`engine.py`), local forecasting/backtest experiments (`main.py`, `experiment.py`), and legacy OIDC journal server (`journal.py`) |
| `deploy/` | Caddy, systemd | Production reverse proxy (`Caddyfile`) and service unit (`eile-blobstore.service`) |

## Local Development

Requires **Node.js 22.12+ (or 24)** and **Rust (stable)** for the sync server.

### 1. Run the frontend (local-only mode)

```sh
npm --prefix frontend ci
npm --prefix frontend run dev
```

Open `http://127.0.0.1:5173/` (landing page) or `http://127.0.0.1:5173/app/` (app).

### 2. Run the zero-knowledge Rust sync & partner server (optional)

```sh
cargo run --release --manifest-path blobstore/Cargo.toml
```

By default it listens on `http://127.0.0.1:8081` and stores chunks in `./blobstore-data`. Vite automatically proxies `/api/v1/auth`, `/api/v1/vault`, `/api/v1/account`, and `/api/v1/blobs` to `127.0.0.1:8081`. In local development (`EILE_ENV != production`), sign-in codes are logged to stderr and returned as `dev_code` for quick testing.

### 3. Build for web & Android

```sh
# Typecheck and build web bundle (frontend/dist)
npm --prefix frontend run typecheck
npm --prefix frontend run build

# Build mobile bundle (frontend/dist-mobile) and sync Capacitor Android
npm --prefix frontend run android:sync
```

### 4. Run tests

```sh
# Rust sync server & blobstore tests
cargo test --manifest-path blobstore/Cargo.toml

# Python forecast & cycle math tests
.venv/bin/python -m unittest backend.test_api
```

## Self-Hosting (Single VPS + Caddy)

Eile is designed to run on a small Linux VPS (such as a Hetzner CX22) with minimal RAM and zero external database servers:

1. **Install Caddy** and copy [deploy/Caddyfile](deploy/Caddyfile) to `/etc/caddy/Caddyfile`, replacing `eile.app` with your domain.
2. **Install the systemd unit:** Copy [deploy/eile-blobstore.service](deploy/eile-blobstore.service) to `/etc/systemd/system/eile-blobstore.service`, create the `eile` system user and `/var/lib/eile-blobstore/data`, and enable the service.
3. **Configure GitHub Release CI/CD:** Push a `v*` tag (for example `v0.1.0`) to trigger [.github/workflows/release.yml](.github/workflows/release.yml), which builds the web bundle, Linux `eile-blobstore` binary, and Android APK, publishes a GitHub Release with `SHA256SUMS.txt`, and optionally deploys directly to your server via `HETZNER_HOST`, `HETZNER_USER`, and `HETZNER_SSH_KEY` secrets.

## Key Files

- [SPEC.md](SPEC.md): Open specification covering product guarantees, storage keys, HTTP API contracts, and cycle math.
- [AGENTS.md](AGENTS.md): Engineering invariants and commands for contributors.
- [frontend/app/main.tsx](frontend/app/main.tsx): Application shell, local storage sync, and live background refresh.
- [frontend/app/crypto.ts](frontend/app/crypto.ts) & [frontend/app/vaultSync.ts](frontend/app/vaultSync.ts): On-device `AES-256-GCM` encryption, `PBKDF2-SHA256` key derivation, and client-side conflict merging.
- [blobstore/src/main.rs](blobstore/src/main.rs), [blobstore/src/accounts.rs](blobstore/src/accounts.rs), and [blobstore/src/store.rs](blobstore/src/store.rs): Zero-dependency Rust sync server and chunked blob store.

## License

Licensed under the [MIT License](LICENSE).

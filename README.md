<p align="center">
  <img src="frontend/public/mascot.svg" alt="Eile mascot" width="88" height="96" />
</p>

<h1 align="center">Eile</h1>

<p align="center">
  <strong>A free, open-source, local-first period and cycle tracker.</strong><br />
  No account required. No ads. No analytics. No paywalls locking your own history.
</p>

<p align="center">
  <a href="https://5-222-125-108.sslip.io/app/">Open Web App</a> ·
  <a href="https://github.com/alvinliju/eile/releases/latest/download/eile-latest.apk">Download Android APK</a> ·
  <a href="SPEC.md">Read SPEC.md</a> ·
  <a href="LICENSE">MIT License</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-00849E?style=flat-square" alt="MIT License" />
  <img src="https://img.shields.io/badge/frontend-React%20%2B%20TypeScript-E34B5A?style=flat-square" alt="React + TypeScript" />
  <img src="https://img.shields.io/badge/sync%20server-Zero--Dep%20Rust-2F2A27?style=flat-square" alt="Zero-Dependency Rust" />
  <img src="https://img.shields.io/badge/encryption-AES--256--GCM-00849E?style=flat-square" alt="AES-256-GCM" />
</p>

<br />

<table align="center">
  <tr>
    <td align="center" valign="top">
      <img src="docs/screenshots/today.png" alt="Today cycle ring" width="195" /><br />
      <sub><strong>Today</strong></sub>
    </td>
    <td align="center" valign="top">
      <img src="docs/screenshots/checkin.png" alt="Daily check-in" width="195" /><br />
      <sub><strong>Check-in</strong></sub>
    </td>
    <td align="center" valign="top">
      <img src="docs/screenshots/calendar.png" alt="Calendar view" width="195" /><br />
      <sub><strong>Calendar</strong></sub>
    </td>
    <td align="center" valign="top">
      <img src="docs/screenshots/insights.png" alt="Insights and patterns" width="195" /><br />
      <sub><strong>Insights</strong></sub>
    </td>
  </tr>
</table>

<br />

> Named after *Eileithyia*, the Greek goddess of childbirth and midwifery.

## Why Eile?

Most period trackers either lock your own cycle history behind subscriptions or turn deeply personal health logs into ad-network data. Eile is built to do the opposite:

- **Local-first by default:** Everything stays on your device in local storage. You never have to create an account to track periods, symptoms, moods, or view insights.
- **Honest cycle math:** Calendar estimates (next period, plausible fertile window, plausible ovulation) are always clearly labeled as estimates, never for contraception, never saved as logged periods, and can be switched off anytime.
- **No fabricated data:** Missing logs are kept visually distinct from symptom-free days across insights and printable appointment summaries.
- **Open specification:** Every product guarantee, storage key, API contract, and cycle calculation is documented in [SPEC.md](SPEC.md).

## Features

- **Cycle ring & calendar:** Tap dates directly to log or backfill periods, with optional calendar estimates and a one-tap Log-only mode.
- **Daily tracking:** Log flow, 10 moods, physical symptoms, sleep, energy, sex, grouped contraception methods (pill, daily & barrier, long-term), and private daily notes.
- **Insights & clinic summary:** Cycle length, period duration, and variation cards, multi-cycle symptom & mood pattern cards, and a one-page printable appointment summary.
- **Private backup & sync (optional, E2EE):** Sign in with a 6-digit email code and lock your backup on-device with your own backup password (`PBKDF2-SHA256`, 600,000 iterations + `AES-256-GCM`). The server only stores ciphertext and never sees your password or health data.
- **Encrypted Partner Connect (optional, E2EE):** Share a live read-only snapshot (period dates, cycle day, and optional estimates, mood, or symptoms) via a `#partner=<id>.<key>` link. Private notes, sex, contraceptives, and BBT are never included.
- **Portable data control:** Export or import your full journal as JSON anytime, set automatic retention (`30`, `90`, or `365` days), or erase your journal with one tap.

## Architecture

| Directory | Stack | Purpose |
|---|---|---|
| `frontend/` | React, TypeScript, Vite, Capacitor | Landing page (`/`), local-first web app (`/app/`), and Android/iOS mobile builds |
| `blobstore/` | Zero-dependency Rust (`std` only) | Standalone HTTP/1.1 zero-knowledge sync server & chunked blob store (`/api/v1/auth/*`, `/api/v1/vault`, `/api/v1/blobs/*`) |
| `backend/` | Python, FastAPI | Cycle math (`engine.py`) and local forecasting/backtest experiments (`main.py`, `experiment.py`) |
| `deploy/` | Caddy, systemd | Single-VPS reverse proxy (`Caddyfile`) and service unit (`eile-blobstore.service`) |

## Quick Start

Requires **Node.js 22.12+ (or 24)** and **Rust (stable)** if you want to run the optional sync server locally.

### 1. Run the web app (local-only)

```sh
npm --prefix frontend ci
npm --prefix frontend run dev
```

Open `http://127.0.0.1:5173/` (landing page) or `http://127.0.0.1:5173/app/` (app).

### 2. Run the zero-knowledge Rust sync & partner server (optional)

```sh
cargo run --release --manifest-path blobstore/Cargo.toml
```

Listens on `http://127.0.0.1:8081` (proxied automatically by Vite) and stores encrypted chunks in `./blobstore-data`. In local development (`EILE_ENV != production`), 6-digit login codes are printed to stderr and returned as `dev_code` for instant testing.

### 3. Build & test

```sh
# Frontend typecheck, web build, and Android Capacitor sync
npm --prefix frontend run typecheck
npm --prefix frontend run build
npm --prefix frontend run android:sync

# Rust sync server & blobstore tests
cargo test --manifest-path blobstore/Cargo.toml

# Python cycle math & forecast tests
.venv/bin/python -m unittest backend.test_api
```

## Self-Hosting & Deployment

Eile runs comfortably on a single small VPS (such as a Hetzner CX22) or as a static site on GitHub Pages (`eileapp.github.io`) paired with the Rust sync server:

- **Static frontend:** Deploy `frontend/dist` to GitHub Pages or Caddy. Set `VITE_API_BASE=https://your-sync-host` if hosting the frontend on a different origin from `eile-blobstore`.
- **Rust sync server:** Use [deploy/eile-blobstore.service](deploy/eile-blobstore.service) and [deploy/Caddyfile](deploy/Caddyfile). Set `RESEND_API_KEY` and `RESEND_FROM` in `/etc/eile/blobstore.env` to deliver 6-digit sign-in codes via Resend.
- **Automated releases:** Pushing a `v*` tag triggers [.github/workflows/release.yml](.github/workflows/release.yml) to build the web bundle, Linux `eile-blobstore` binary, and Android APK (`eile-latest.apk`), publish a GitHub Release with `SHA256SUMS.txt`, and optionally deploy to Hetzner.

The [monthly adoption report](docs/monthly-adoption.md) explains how to record aggregate store figures and registered account totals privately without adding client tracking.

## Contributing & Feedback

Found a bug, a confusing flow, or something you wish Eile did better? Open an issue or write directly to [alvinliju44@gmail.com](mailto:alvinliju44@gmail.com). Before making changes, read [AGENTS.md](AGENTS.md) and [SPEC.md](SPEC.md).

## License

Released under the [MIT License](LICENSE).

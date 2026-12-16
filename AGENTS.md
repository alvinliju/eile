# Agent Development Guide

A file for [guiding coding agents](https://agents.md/).

## Commands

- **Frontend dev:** `npm --prefix frontend run dev`
- **Frontend build:** `npm --prefix frontend run build`
- **Forecast API tests:** `.venv/bin/python -m unittest backend.test_api`
- **Targeted Python test:** `.venv/bin/python -m unittest backend.test_api.ApiTests.<test_name>`
- **Run journal server:** `.venv/bin/python -m uvicorn backend.journal:app --host 127.0.0.1 --port 8000`
- **Run local forecast API:** `.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000`

## Directory Structure

- `frontend/` — React + Vite calendar and dialogs (local-only and synced modes). See `frontend/AGENTS.md`.
- `backend/` — FastAPI + Postgres journal server (`journal.py`), cycle math (`engine.py`), and forecast experiment (`main.py`, `experiment.py`). See `backend/AGENTS.md`.
- `dev/` — Local Keycloak realm generator and deletion-client provisioning scripts.

## Rules

- Keep dependencies minimal. Do not add ORMs, state libraries, CSS frameworks, analytics SDKs, or external CDN/font assets.
- All dates are civil calendar dates (`YYYY-MM-DD`). Never let time zones or DST shift a logged date.
- Never fabricate data: omitted `end` stays `NULL`/`undefined`; estimates never create period records; missing logs are not long cycles.
- Do not promote a learned model over the median baseline without held-out, participant-split validation. Calendar-method UI estimates (dotted ongoing period continuation, next period, plausible fertile window, plausible ovulation) must be clearly labeled as calendar estimates (not for contraception), toggleable off in Account settings, and never persisted.
- Keep exactly three root Markdown files: `README.md`, `SPEC.md`, and `AGENTS.md`. Update `SPEC.md` when any API contract, schema, or product rule changes.
- Never create a GitHub issue, open a PR, or push commits; leave that to the user.

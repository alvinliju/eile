# Frontend Guide

Rules for working in `frontend/`.

## Commands

- Dev server: `npm --prefix frontend run dev`
- Production build check: `npm --prefix frontend run build` (run after every frontend change)

## Dual-Mode Contract

- `app/main.jsx` probes `GET /api/v1/me` on load and runs in either:
  - **Local mode** (`storage.js`): `localStorage` keys `orbit.periods.v1` and `eile.retention.days`. Do not rename `orbit.periods.v1` without a safe migration. Always run `checkForChanges` before writing so competing tabs cannot silently overwrite data.
  - **Synced mode** (`journal.js`): `/api/v1/*` with `If-Match` revision headers on all edits, deletes, imports, retention saves, and account deletion.
- Local mode must remain usable offline and without an account. Never break local-only logging when changing server features.

## UI & Dates

- All date math goes through `app/dates.js` using `YYYY-MM-DD` strings and UTC midnight so DST never shifts a day.
- Keep `Dialogs.jsx` (and any split dialog modules) lazy-loaded via `React.lazy`.
- Preserve keyboard navigation, Radix Dialog focus restoration (`onCloseAutoFocus`), and screen-reader labels.
- Never load external fonts, scripts, icons from CDNs, or analytics.
- Calendar-method UI estimates (ongoing period continuation, next period, plausible fertile window, plausible ovulation) must be clearly labeled as calendar estimates (not for contraception), respect the user's Account toggle, and never persist projected dates to storage.

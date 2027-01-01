# Eile Specification

Eile is a free, open-source, self-hostable period-tracking server and calendar. This document is the single open specification for its product guarantees, data model, HTTP API, and forecasting rules.

## 1. Product Guarantees

- **Open by default.** Source code, API contracts, database schema, and forecasting math are public. No advertising, analytics SDKs, or product telemetry.
- **Local-only release.** Today, Calendar, Insights and Settings use unencrypted local storage. No sign-in, automatic account lookup or sharing. The server API below is independent and inactive in these clients. Existing server records are not imported or deleted.
- **Quick actions.** On the selected day, open the period editor, symptoms, sex or check-in. Check-in preselects existing entries (including an optional local private daily note) and saves only when confirmed. Its sleep and energy choices are exclusive within each pair. Other categories and days are preserved.
- **Daily log.** A new light, medium or heavy selection replaces the other intensity for that day. Other observations are independent. Removing a period keeps daily logs.
- **Android Back.** The system button and edge gesture step back through open sheets, editors and subpages before returning from a main tab to Today. Closing a daily editor follows its save or discard behavior. Back leaves the app from Today once the navigation is clear.
- **Android and iOS home screen widget.** **Log today** opens the in-app check-in for the current local date using the latest journal data after any first-run setup. The widget displays only the action and never reads or stores journal data.
- **Minimal required input.** A period only requires a `start` date (`YYYY-MM-DD`). An optional `end` date records duration; an omitted `end` never invents extra bleeding days in storage. When backfilling on the period calendar, tapping an unmarked past day pre-selects a draft span using the user's average recorded duration (or 5 days by default, capped at today) with a one-tap **Start date only** option; nothing is saved until confirmed. For an ongoing period touching today, the UI may display a pink continuation arc and dashed calendar markers (using the user's average recorded duration when available, or a 5-day visual guide) that are never persisted.
- **Honest semantics.** The core quantity is **days between recorded starts**. A missing log and a long cycle produce the same observation. Calendar-based next-period, plausible fertile window, and plausible ovulation estimates are purely informational, clearly labeled as calendar estimates (**not for contraception or diagnosis**), never saved as recorded periods, and can be hidden in Settings.
- **Explicit data control.** Users can export portable JSON, import (with full validation and preview), set automatic retention (`0`, `30`, `90`, or `365` days; default `0` / off), or erase their journal. Account deletion remains a separate server API.

### Cycle display and appointment summary

The phone layout puts the ring above daily logging. The mode menu controls the same calendar estimates preference as Settings. Dismissing the local backup reminder saves only the preference in `eile.hideBackupTip`. A sample cycle is explicitly labeled and never written. Completed cycles use observed boundaries. The current ring uses a labeled estimate when available, and stops scaling when the estimate passes. Estimated dates disappear when disabled. Today and Insights show non-diagnostic cycle reference cards (`21–35` day cycle, `2–7` day period, `≤7` day variation), recent cycle dot strips, and local-only multi-cycle symptom & mood pattern cards that visually distinguish unlogged gaps from logged days. The printable appointment preview includes up to six recent cycles, a visual cross-cycle timeline with gaps marked, and opt-in toggles for physical symptoms (on by default), moods (off by default), and personal notes (off by default). Missing logs are not symptom-free days. Copy and print use the same selection.

### Learn library

Today ends with a Health library card with a featured guide and key points. The featured guide rotates through the library in order, advancing once per local calendar day. **View all topics** opens a full-screen library with preview cards for periods, symptoms, contraception, and finding care. Each card includes key points, the source, and a **Read full guide** button that opens an original article bundled with Eile for offline reading. Each article includes a unique image that fits its topic, plus links to its sources. When a clinical review is complete, the article shows the reviewer and date. Eile keeps no reading history.

Saved **Cramps**, **Headache**, **Fatigue**, **Bloating**, **Tender breasts**, **Backache**, **Nausea**, **Acne / skin**, **Joint / muscle ache**, **Hot flashes**, and **Dizziness** entries show matching articles for the selected day in **Guides for your symptoms**, below the daily log on Today. The blood clot guide appears there when the selected day has a **Yes** answer for **Blood clots** in Menstrual flow without a conflicting **None** or **Not sure** answer. Clot size or count alone does not trigger the guide. When more than one guide is present, users can swipe or use the arrow buttons to browse them. These guides open in the Health library and are always available in **View all topics**. Eile matches entries to guides on the device. Removing an entry hides its guide from that day’s section.

## 2. Data Model

### Civil Dates & Validation

All dates are civil calendar dates in `YYYY-MM-DD` form.

- Reject unknown fields (`extra="forbid"`), malformed dates, future dates (relative to the account's IANA time zone on the server, or local calendar day in the browser), reversed ranges (`end < start`), duplicate starts, and inclusive overlaps (`a.start <= b.end && b.start <= a.end`).
- **Retention age** is measured from `coalesce(end, start)` for periods and `day` for observations. A record expires when `(today - last_day) > retention_days`. Writes that would immediately expire under the active retention setting are rejected (`422`).

### PostgreSQL Schema (`backend/schema.sql`)

| Table | Key & Main Columns | Purpose |
|---|---|---|
| `journal_accounts` | `id` (UUID PK), `oidc_issuer`, `oidc_subject`, `time_zone`, `journal_revision`, `retention_days`, `enabled_categories` | Account identity (`UNIQUE (oidc_issuer, oidc_subject)`), settings, visible symptom categories, and monotonic revision lock target. |
| `journal_sessions` | `digest` (SHA-256 PK), `account_id` (FK cascade), `expires_at` | Hashed 7-day `HttpOnly` session tokens (`eile_journal` cookie). |
| `periods` | `id` (UUID PK), `account_id` (FK cascade), `start_date`, `end_date`, `revision` | Recorded periods (`UNIQUE (account_id, start_date)`, `CHECK (end_date IS NULL OR end_date >= start_date)`). |
| `observations` | `id` (UUID PK), `account_id` (FK cascade), `day`, `kind`, `value` (optional float), `revision` | Separate daily logs (toggles or measured biometrics like basal body temp `bbt_c`) validated against `backend/catalog.py` (`UNIQUE (account_id, day, kind)`). Never alter period intervals. |
| `deleted_login_subjects` | `digest` (SHA-256 PK), `expires_at` | 15-minute tombstone blocking in-flight OIDC callbacks from recreating a just-deleted account. |
| `partner_shares` | `id` (UUID PK), `owner_account_id`, `recipient_account_id`, `invite_digest` (SHA-256), `invite_expires_at`, `state`, `revision` | Read-only partner share lifecycle (`invited`, `active`, `revoked`). Single-use hashed invite tokens expire after 24h. |
| `partner_share_periods` | `(share_id, period_id)` PK (FK cascades) | Owner-selected period allowlist. Deleting or expiring a period cascades out of partner views automatically. |

### Browser-Only Storage (`frontend/app/storage.js`)

- `orbit.periods.v1` — JSON array of `{ start, end? }` periods (kept for backward compatibility with earlier local installs).
- Optional setup can be revisited from Settings. `eile.profile.v1` stores a nickname, optional age range, tracking goals, cycle regularity, typical duration and preferred observation kinds on this device only. These answers are excluded from journal exports, partner sharing and vault snapshots. Users can clear answers separately from journal entries. Tracking categories and estimate visibility remain part of optional encrypted sync. Typical duration and regularity never generate period records or change prediction math. Only explicitly confirmed dates can create a period during first setup.
- `eile.observations.v1` stores daily observations. `eile.notes.v1` stores optional private daily notes (max 280 chars per day, erased with the journal and excluded from appointment summaries by default). `eile.categories.v1` controls shortcuts, `eile.estimates.v1` controls estimate visibility, `eile.onboarded.v1` records whether optional first-run setup was completed or skipped, `eile.partnerShare.v1` stores the local encrypted Partner Connect record (`id`, `writeToken`, `key`, `revision`, opt-in flags), and `eile.vaultSync.v1` stores the optional device-local Encrypted Sync session and derived `vaultKey` (never sent to the server).
- `eile.nightMode.v1` stores the appearance preference on the current browser or app installation. The header icon and Settings switch control the same preference. Night mode is off by default. The preference is excluded from sync and journal exports. Appointment summaries print in the light palette.
- `eile.reminders.v1` stores the device-local period reminder status, time in local `HH:mm`, and frequency. Settings defaults to off at 09:00 with an expected-start reminder only. On iOS and Android, Eile asks for notification permission when the user turns reminders on. Denial leaves reminders off and shows device settings instructions. Browser users can edit the time and frequency. Preferences and the latest observed delivery receipt are excluded from sync and journal exports.
- Eile schedules one local alert for the next calendar-estimated start when calendar estimates are enabled and the estimated day has no recorded period. The optional frequency also includes today when it belongs to a recorded period. A start-only record covers its start day. Eile schedules no new alerts in the past and never writes estimates to the journal. It reconciles pending alerts after edits to the journal or preferences, on reopening, and on detected time-zone changes while open. Pause and disable cancel pending alerts and preserve time and frequency. Notifications say “Time to check in.” Tapping opens Today. Android delivery can be delayed by the operating system.
- Blood clots are logged in Menstrual flow independently of flow intensity. The existing `blood_clots` observation means Yes, including older entries. `blood_clots_none` and `blood_clots_unknown` record explicit answers. A day with no clot entry is unrecorded. Yes can include an approximate largest size in millimetres and an approximate count. Clearing the clot entry removes its details. Additional context uses the private daily note. Appointment summaries list recorded clot entries with the physical symptoms option, and personal notes retain their separate opt-in.
- Clot observations use the existing journal export format. Encrypted Sync keeps the last synced clot observations in the device-local sync state and uses them to merge each day's clot entry together, including deletions.
- `eile.retention.days` — `'0'`, `'30'`, `'90'`, or `'365'`.
- Writes check the last-read snapshot and reject edits if another tab modified storage.

## 3. Journal Server API (`backend/journal.py`)

All endpoints live under `/api/v1`. Responses set `Cache-Control: no-store`. Mutating requests enforce same-origin `Origin` checks (`403` on mismatch). Auth uses OIDC Authorization Code + PKCE against Keycloak; the browser never receives OIDC tokens.

| Slice | Endpoints | Contract |
|---|---|---|
| Auth & Profile | `GET /auth/login?tz=`, `GET /auth/callback`, `POST /auth/logout`, `GET /me`, `PUT /me/categories` | Completes OIDC flow, sets `HttpOnly` session cookie, returns `{ time_zone, today, retention_days, enabled_categories }`, and persists visible symptom categories. |
| Catalog | `GET /catalog` | Returns server-defined observation categories (`flow`, `symptoms`, `mood`, `discharge`, `activity`, `energy`, `digestion`, `sex`, `biometrics`, `contraceptives`, `tests`) with optional numeric bounds/units and default enabled IDs. |
| Periods | `GET /periods`, `POST /periods`, `PATCH /periods/{id}`, `DELETE /periods/{id}` | Newest-first list. Writes lock the account row and check overlaps (`409`). Edits/deletes require `If-Match: "<revision>"` (`428` missing, `412` stale). |
| Observations | `GET /observations`, `POST /observations`, `PATCH /observations/{id}`, `DELETE /observations/{id}` | Multiple distinct kinds per day allowed (`409` on duplicate `(day, kind)`). Edits/deletes require `If-Match: "<revision>"`. |
| Cycle Summary | `GET /insights/cycle` | Server-computed `cycle_day`, `last_start`, `recent_gaps_days`, `average_duration_days`, `duration_sample_size`, `rhythm` (last 6 cycles), and `unlocks` milestones. |
| Export & Import | `GET /journal/export`, `POST /journal/import-preview`, `POST /journal/import` | Exports `{ version: 1, periods, observations? }`. Import accepts v1 objects or legacy period arrays (max 10,000 each), validates all records, previews counts/date span + `revision`, and replaces the journal atomically with `If-Match: "<revision>"`. |
| Retention | `POST /journal/retention-preview`, `PUT /journal/retention` | Previews affected periods/observations and returns a match token bound to `(journal_revision, days, today)`. Saving requires `If-Match` and deletes expired rows immediately; a background loop sweeps every 60s. |
| Erasure & Deletion | `DELETE /journal`, `GET /me/deletion-preview`, `DELETE /me` | `DELETE /journal` clears periods and observations while keeping the account. `DELETE /me` requires a preview `If-Match: "delete-account:<revision>"`, deletes the Keycloak user first (`503` if upstream fails, preserving data for retry), writes a 15-minute login tombstone, and cascades account deletion. |
| Partner Connect | `GET /partner/shares`, `POST /partner/shares`, `POST /partner/invites/accept`, `PUT /partner/shares/{id}/periods`, `GET /partner/shares/{id}/view`, `DELETE /partner/shares/{id}` | Owner creates single-use 24h invite links (`#partner-invite=<token>`) with selected period IDs, updates allowed periods with `If-Match`, or revokes anytime. Recipient accepts with a second account to read strictly date-only periods (never observations, BBT, or predictions) and can leave anytime. |

## 4. Zero-Knowledge Encrypted Blob Store & Sync Server (`blobstore/`)

A standalone zero-dependency Rust HTTP/1.1 service (`127.0.0.1:8081`, proxied at `/api/v1/blobs`, `/api/v1/auth`, `/api/v1/vault`, and `/api/v1/account`) backed by isolated append-only chunked disk stores (`chunks/chunk-*.bin` for public-read Partner Connect blobs, `vaults/chunks/chunk-*.bin` for auth-gated Encrypted Sync vaults) plus atomic JSON metadata (`meta.json`, `accounts.json`). The server never receives plaintext health data, Sync Passphrases, or decryption keys; encryption (`AES-256-GCM`) and passphrase key derivation (`PBKDF2-SHA256`, 600,000 iterations) happen strictly on-device in `frontend/app/crypto.ts`.

| Endpoint | Contract |
|---|---|
| `GET /api/v1/blobs/health` | Returns `200 {"ok":true}`. |
| `POST /api/v1/blobs` | Accepts `{ ciphertext, iv, ttl_days? }` (max 512 KiB; `ttl_days` default `90`, `0` = until revoked, max `365`). Returns `201 { id, write_token, revision: 1, updated_at, expires_at }`. Only the SHA-256 hash of `write_token` is stored. |
| `GET /api/v1/blobs/{id}` | Returns `200 { id, ciphertext, iv, revision, updated_at, expires_at }` with `Cache-Control: no-store` and `ETag: "<revision>"`, `304` on matching `If-None-Match`, or `404` if revoked/expired. Isolated from vault storage. |
| `PUT /api/v1/blobs/{id}` | Requires `Authorization: Bearer <write_token>` (`401`/`403`) and `If-Match: "<revision>"` (`428`/`412`). Writes updated ciphertext and increments revision. |
| `DELETE /api/v1/blobs/{id}` | Requires `Authorization: Bearer <write_token>`. Immediately revokes the share (`204 No Content`). |
| `POST /api/v1/auth/register` | Accepts `{ email, auth_hash, device_label? }` where `auth_hash` is client-derived via `PBKDF2-SHA256` (`300,000` iterations, distinct from the encryption key). Salts and hashes `auth_hash` on the server, creates the user (`plan: "beta"`), and returns `201 { session_token, user, has_vault: false, vault_revision: 0 }` (`409` if email exists). |
| `POST /api/v1/auth/login` | Accepts `{ email, auth_hash, device_label? }`. Verifies in constant time and returns `200 { session_token, user, has_vault, vault_revision }` (`401` on mismatch). |
| `POST /api/v1/auth/request-code` | Accepts `{ email }`. Generates a 6-digit login code (10-minute TTL, max 5 attempts, stored only as SHA-256 hash) and logs it on the server (returning `dev_code` when `EILE_ENV != "production"`). |
| `POST /api/v1/auth/verify-code` | Accepts `{ email, code, device_label? }`. Verifies in constant time, creates the minimal user record (`plan: "beta"`) if new, and returns `200 { session_token, user, has_vault, vault_revision }`. Sessions expire after 90 days and are stored as SHA-256 hashes. |
| `GET /api/v1/auth/me` | Requires `Authorization: Bearer <session_token>`. Returns `{ user, has_vault, vault_revision, devices }`. |
| `POST /api/v1/auth/logout` | Requires Bearer session. Revokes the current device session (`204 No Content`). |
| `DELETE /api/v1/account` | Requires Bearer session. Permanently deletes the user, all device sessions, and the encrypted vault blob (`204 No Content`). |
| `GET /api/v1/vault` | Requires Bearer session. Returns `404` before initialization, `304` on matching `If-None-Match`, or `200 { ciphertext, iv, kdf_salt, revision, updated_at }` with `ETag: "<revision>"`. |
| `PUT /api/v1/vault` | Requires Bearer session and `If-Match: "<revision>"` (`"0"` to initialize). Accepts `{ ciphertext, iv, kdf_salt }` and returns `200 { revision, updated_at }` (`412` on conflict, `402` if `EILE_REQUIRE_PAID=1` and `plan == "free"`). |

Encrypted Sync (`frontend/app/vaultSync.ts`, `frontend/app/VaultSyncCard.tsx`) encrypts the full journal (`periods`, `observations`, `notes`, `settings`, and `partnerShare`) on-device using the user's Sync Passphrase, pushes edits automatically in the background, pulls updates via `304 If-None-Match`, and resolves offline `412` conflicts deterministically on the client. Storing `partnerShare` inside the encrypted vault allows any synced device to update the same Partner Connect link automatically.

Partner Connect (`frontend/app/PartnerConnectCard.tsx`, `frontend/app/PartnerReader.tsx`) always includes period dates and current cycle day, with explicit opt-in toggles for calendar estimates/phase, today's mood, and today's energy & physical symptoms. Private daily notes, sex, contraceptives, and BBT are never included in partner shares.

## 5. Forecasting & Backtest API (`backend/main.py`)

Runs as a separate local-only FastAPI process for development and evaluation. The React calendar does not call these routes and only displays its own calendar estimates.

| Endpoint | Behavior |
|---|---|
| `POST /api/v1/forecast` | Accepts `{ as_of, retention_days, periods }`. Validates and filters in memory, then computes a baseline next-start estimate. |
| `POST /api/v1/backtest` | Accepts the same payload and runs a walk-forward comparison of the median baseline vs. an experimental neural model. |

### Baseline Rules (`backend/engine.py`)

- `cycle_day`: `1 + (as_of - latest_start).days`, or `null` if empty.
- `typical_length`: median of the latest 6 start-to-start intervals (or all if fewer), rounding half-days up.
- Requires at least **3 intervals (4 starts)** to produce an estimate.

| Status | Meaning |
|---|---|
| `estimated` | ≥ 4 retained starts and candidate date is `>= as_of` and `> latest_end`. Only this status returns a non-null `estimated_start`. |
| `insufficient_history` | Fewer than 4 retained starts. |
| `elapsed` | Candidate date is earlier than `as_of` (never silently advance another cycle). |
| `overlap` | Candidate date falls inside the latest recorded period. |
| `out_of_range` | Candidate date exceeds year 9999. |

### Experimental Backtest (`backend/experiment.py`)

- Uses at most the newest 25 starts. Starting from 6 known intervals, predicts each next interval, measures absolute error in days, reveals truth, and repeats.
- The experimental candidate has **21 trainable parameters** (3 recent deviations from rolling median → 4 `tanh` units → linear residual output, scaled by 7 days, clipped to ±2 inputs / ±7-day residuals, 16 deterministic passes at lr `0.02`, refit from scratch at each cutoff).
- **Synthetic software checks** (18 repeated intervals from `2024-01-01`, 12 holdouts, lower MAE is better):

| Interval pattern (days) | Median MAE | Neural MAE |
|---|---:|---:|
| `28` | 0 | 0 |
| `26, 30` | 2 | 1.75 |
| `23, 33` | 5 | 1.42 |
| `28, 27, 29, 56` | 7.75 | 7.75 |
| `24, 27, 30, 33, 36, 39` | 4.5 | 4.5 |

### Calendar-Method UI Estimates

When enabled in Settings (on by default, toggleable anytime), the UI computes transparent calendar estimates in memory without persisting them:

- **Next period start:** `latest_start + max(21, median(last 6 gaps))` (rounding half-days up, matching `backend/engine.py`), or a clearly labeled 28-day default when no gap exists yet.
- **Plausible ovulation day:** `estimated_next_start - 14 days` (or `cycle_end - 13 days` / `next_start - 14 days` for completed cycles ≥ 21 days).
- **Plausible fertile window:** `ovulation - 5 days` through `ovulation + 1 day`.

**ML promotion gate:** Never replace the median baseline with a learned model until validated on separately consented, participant-split chronological histories (reporting MAE, 90th-percentile error, abstention rate, and behavior under missed logs/edits).

## 5. Roadmap (Not Built Yet)

1. **Server test suite** — Automated integration tests for `backend/journal.py` covering auth sessions, overlaps (`409`), stale `If-Match` (`412`/`428`), retention cutoffs, import/export, and account deletion races.
2. **Offline reopening** — Verify cold starts with no network and across upgrades.
3. **Atypical cycle exclusion** — Optional `exclude_following_interval` flag on periods so an unusual cycle stays visible in history without skewing summaries or forecasts.
4. **Validated ML models & optional context** — Evaluate held-out cycle models and optional health context / reviewed educational cards.

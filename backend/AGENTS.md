# Backend Guide

Rules for working in `backend/`.

## Server (`journal.py`, `identity.py`, `schema.sql`)

- Use direct SQL with `psycopg` and parameterized queries (`%s`). Do not add an ORM.
- Keep `schema.sql` idempotent (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`).
- Every mutating endpoint must:
  1. Lock the account row with `lock_journal(conn, user)` (`FOR UPDATE`).
  2. Validate civil dates against `journal_today(user)` and active `retention_days`.
  3. Require `If-Match` (`428` if missing, `412` if stale) on edits, deletes, imports, retention updates, and account deletion.
  4. Bump `journal_revision` on committed state changes.
- Reject future dates, reversed ranges (`end < start`), duplicate starts, inclusive period overlaps (`409`), and duplicate `(day, kind)` observations (`409`).
- Never echo user-submitted dates in validation errors or logs.
- Account deletion (`DELETE /api/v1/me`) must hold `lock_identity`, delete the Keycloak identity *before* deleting local rows, and insert a 15-minute tombstone into `deleted_login_subjects`.
- When modifying `journal.py`, add or update tests covering concurrency (`412`/`428`), overlaps (`409`), validation (`422`), and retention cutoffs.

## Forecasting & Experiments (`engine.py`, `experiment.py`, `main.py`)

- Run `.venv/bin/python -m unittest backend.test_api` after any change.
- Keep `engine.py` and `experiment.py` pure Python (standard library only, no numpy/torch/sklearn).
- `POST /api/v1/forecast` always uses the median baseline in `engine.py`, never the experimental neural model.
- Reject unknown JSON fields (`extra="forbid"`) and validate before retention filtering.

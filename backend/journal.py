"""Account-backed journal. Keycloak owns credentials and account registration."""
import asyncio
import hashlib
import logging
import os
import secrets
from contextlib import asynccontextmanager, suppress
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode
from typing import Annotated, Literal
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import psycopg
from authlib.integrations.starlette_client import OAuth, OAuthError
from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.responses import RedirectResponse

from . import catalog, engine
from .identity import delete_identity
from psycopg.rows import dict_row
from pydantic import BaseModel, Field, field_validator, model_validator
from starlette.middleware.sessions import SessionMiddleware

ORIGIN = os.getenv("EILE_ORIGIN", "http://127.0.0.1:5173").rstrip("/")
ISSUER = os.getenv("EILE_ISSUER", "http://127.0.0.1:8080/realms/eile").rstrip("/")
DATABASE_URL = os.getenv("EILE_DATABASE_URL", "dbname=eile_dev")
COOKIE = "eile_journal"
secure = ORIGIN.startswith("https:")

oauth = OAuth()
oauth.register(
    name="keycloak",
    client_id="eile",
    server_metadata_url=ISSUER + "/.well-known/openid-configuration",
    client_kwargs={"scope": "openid", "code_challenge_method": "S256",
                   "token_endpoint_auth_method": "none"},
)


def connect():
    return psycopg.connect(DATABASE_URL, row_factory=dict_row)


@asynccontextmanager
async def lifespan(app):
    with connect() as conn:
        conn.execute(Path(__file__).with_name("schema.sql").read_text())
    cleanup = asyncio.create_task(retention_loop())
    try:
        yield
    finally:
        cleanup.cancel()
        with suppress(asyncio.CancelledError):
            await cleanup


app = FastAPI(title="Eile journal", lifespan=lifespan)
app.add_middleware(SessionMiddleware, secret_key=os.getenv("EILE_SESSION_SECRET") or secrets.token_hex(32),
                   https_only=secure, max_age=600, session_cookie="eile_oauth")


@app.middleware("http")
async def prevent_cache(request, call_next):
    if request.method in {"POST", "PATCH", "DELETE", "PUT"} and request.headers.get("origin") not in {None, ORIGIN}:
        return Response(status_code=403)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def account(request: Request):
    token = request.cookies.get(COOKIE)
    if token:
        with connect() as conn:
            row = conn.execute(
                """SELECT a.id, a.time_zone, a.retention_days, a.oidc_issuer, a.oidc_subject, a.enabled_categories
                   FROM journal_accounts a
                   JOIN journal_sessions s ON a.id = s.account_id
                   WHERE s.digest = %s AND s.expires_at > now()""", (digest(token),)
            ).fetchone()
        if row:
            return row
    raise HTTPException(401, "Sign in to open your journal.")


@app.get("/api/v1/auth/login")
async def login(request: Request, tz: str = "UTC"):
    try:
        ZoneInfo(tz)
    except (ZoneInfoNotFoundError, ValueError):
        tz = "UTC"
    request.session["time_zone"] = tz
    return await oauth.keycloak.authorize_redirect(request, ORIGIN + "/api/v1/auth/callback")


@app.get("/api/v1/auth/callback")
async def callback(request: Request):
    try:
        token = await oauth.keycloak.authorize_access_token(request)
        subject = token["userinfo"]["sub"]
    except (OAuthError, KeyError):
        raise HTTPException(400, "Sign-in could not be completed. Start again from Eile.")
    secret = secrets.token_urlsafe(32)
    with connect() as conn:
        identity_key = lock_identity(conn, ISSUER, subject)
        if conn.execute(
            "SELECT 1 FROM deleted_login_subjects WHERE digest=%s AND expires_at>now()", (identity_key,),
        ).fetchone():
            raise HTTPException(410, "This account has been deleted.")
        user = conn.execute(
            """INSERT INTO journal_accounts (id, oidc_issuer, oidc_subject, time_zone)
               VALUES (%s,%s,%s,%s)
               ON CONFLICT (oidc_issuer,oidc_subject) DO UPDATE SET oidc_subject=EXCLUDED.oidc_subject
               RETURNING id""",
            (uuid4(), ISSUER, subject, request.session.pop("time_zone", "UTC")),
        ).fetchone()
        conn.execute("DELETE FROM journal_sessions WHERE expires_at <= now()")
        conn.execute("INSERT INTO journal_sessions VALUES (%s,%s,%s)",
                     (digest(secret), user["id"], datetime.now(timezone.utc) + timedelta(days=7)))
    response = RedirectResponse("/app/", status_code=303)
    response.set_cookie(COOKIE, secret, httponly=True, secure=secure, samesite="lax", max_age=604800)
    return response


@app.post("/api/v1/auth/logout")
def logout(request: Request, response: Response):
    if token := request.cookies.get(COOKIE):
        with connect() as conn:
            conn.execute("DELETE FROM journal_sessions WHERE digest=%s", (digest(token),))
    response.delete_cookie(COOKIE, secure=secure, httponly=True, samesite="lax")
    query = urlencode({"client_id": "eile", "post_logout_redirect_uri": ORIGIN + "/app/"})
    return {"redirect": ISSUER + "/protocol/openid-connect/logout?" + query}


@app.get("/api/v1/catalog")
def get_catalog():
    return {
        "categories": catalog.OBSERVATION_CATEGORIES,
        "default_categories": catalog.DEFAULT_CATEGORIES,
    }


@app.get("/api/v1/me")
def me(user=Depends(account)):
    enabled = user["enabled_categories"]
    return {
        "time_zone": user["time_zone"],
        "today": journal_today(user),
        "retention_days": user["retention_days"],
        "enabled_categories": enabled if enabled is not None else catalog.DEFAULT_CATEGORIES,
    }


class CategoryPreferences(BaseModel, extra="forbid"):
    categories: list[str]

    @field_validator("categories")
    @classmethod
    def check_categories(cls, value):
        cleaned = []
        seen = set()
        for item in value:
            if item not in catalog.VALID_CATEGORY_IDS:
                raise ValueError("Unknown observation category.")
            if item not in seen:
                seen.add(item)
                cleaned.append(item)
        return cleaned


@app.put("/api/v1/me/categories")
def update_categories(prefs: CategoryPreferences, user=Depends(account)):
    with connect() as conn:
        lock_journal(conn, user)
        conn.execute(
            "UPDATE journal_accounts SET enabled_categories=%s WHERE id=%s",
            (prefs.categories, user["id"]),
        )
    return {"enabled_categories": prefs.categories}


class Period(BaseModel, extra="forbid"):
    start: date
    end: date | None = None

    @field_validator("start", "end", mode="before")
    @classmethod
    def civil_date(cls, value):
        if value is None or type(value) is date:
            return value
        if not isinstance(value, str) or date.fromisoformat(value).isoformat() != value:
            raise ValueError("Use YYYY-MM-DD.")
        return value


FIELDS = "id, start_date AS start, end_date AS end, revision"


@app.get("/api/v1/periods")
def periods(user=Depends(account)):
    with connect() as conn:
        return conn.execute(
            f"SELECT {FIELDS} FROM periods WHERE account_id=%s ORDER BY start_date DESC",
            (user["id"],),
        ).fetchall()


def lock_journal(conn, user):
    row = conn.execute(
        "SELECT journal_revision, retention_days FROM journal_accounts WHERE id=%s FOR UPDATE", (user["id"],)
    ).fetchone()
    if row is None:
        raise HTTPException(401, "Sign in to open your journal.")
    user["retention_days"] = row["retention_days"]
    return row["journal_revision"]


def bump_journal_revision(conn, user):
    conn.execute(
        "UPDATE journal_accounts SET journal_revision=journal_revision+1 WHERE id=%s",
        (user["id"],),
    )


def validate_period(conn, user, period, period_id):
    end = period.end or period.start
    if end < period.start or end > journal_today(user):
        raise HTTPException(422, "Check the start and end dates.")
    ensure_within_retention(user, [period])
    if conn.execute(
        """SELECT 1 FROM periods WHERE account_id=%s AND id<>%s
           AND start_date<=%s AND coalesce(end_date,start_date)>=%s""",
        (user["id"], period_id, end, period.start),
    ).fetchone():
        raise HTTPException(409, "These dates overlap an existing period.")


def check_revision(conn, user, period_id, match):
    row = conn.execute("SELECT revision FROM periods WHERE account_id=%s AND id=%s",
                       (user["id"], period_id)).fetchone()
    if row is None:
        raise HTTPException(404, "Period unavailable.")
    if match is None:
        raise HTTPException(428, "An edit requires a revision.")
    if match != f'"{row["revision"]}"':
        raise HTTPException(412, "This period changed on another device. Refresh and try again.")


@app.post("/api/v1/periods", status_code=201)
def create(period: Period, user=Depends(account)):
    period_id = uuid4()
    with connect() as conn:
        lock_journal(conn, user)
        validate_period(conn, user, period, period_id)
        bump_journal_revision(conn, user)
        return conn.execute(
            f"""INSERT INTO periods (id,account_id,start_date,end_date)
                VALUES (%s,%s,%s,%s) RETURNING {FIELDS}""",
            (period_id,user["id"],period.start,period.end),
        ).fetchone()


@app.patch("/api/v1/periods/{period_id}")
def edit(period_id: UUID, period: Period, user=Depends(account), if_match: str | None=Header(default=None)):
    with connect() as conn:
        lock_journal(conn, user)
        check_revision(conn,user,period_id,if_match)
        validate_period(conn,user,period,period_id)
        bump_journal_revision(conn, user)
        return conn.execute(
            f"""UPDATE periods SET start_date=%s,end_date=%s,revision=revision+1
                WHERE account_id=%s AND id=%s RETURNING {FIELDS}""",
            (period.start,period.end,user["id"],period_id),
        ).fetchone()


@app.delete("/api/v1/periods/{period_id}",status_code=204)
def remove(period_id: UUID, user=Depends(account), if_match: str | None=Header(default=None)):
    with connect() as conn:
        lock_journal(conn,user)
        check_revision(conn,user,period_id,if_match)
        conn.execute("DELETE FROM periods WHERE account_id=%s AND id=%s",(user["id"],period_id))
        bump_journal_revision(conn, user)
    return Response(status_code=204)


class Observation(BaseModel, extra="forbid"):
    day: date
    kind: str
    value: float | None = None

    @field_validator("day", mode="before")
    @classmethod
    def civil_date(cls, value):
        return Period.civil_date(value)

    @field_validator("kind")
    @classmethod
    def check_kind(cls, value):
        if value not in catalog.VALID_KINDS:
            raise ValueError("Unknown observation type.")
        return value

    @model_validator(mode="after")
    def check_value(self):
        bounds = catalog.NUMERIC_KINDS.get(self.kind)
        if bounds is not None:
            if self.value is None or not (bounds[0] <= self.value <= bounds[1]):
                raise ValueError(f"Expected a value between {bounds[0]} and {bounds[1]}.")
            self.value = round(self.value, 2)
        elif self.value is not None:
            raise ValueError("This observation does not accept a numeric value.")
        return self


def validate_observation(row, user):
    age = (journal_today(user) - row.day).days
    if age < 0:
        raise HTTPException(422, "Choose today or an earlier date.")
    if user["retention_days"] and age > user["retention_days"]:
        raise HTTPException(422, "This date would expire under your retention setting.")


@app.get("/api/v1/observations")
def observations(user=Depends(account)):
    with connect() as conn:
        return conn.execute(
            "SELECT id, day, kind, value, revision FROM observations WHERE account_id=%s ORDER BY day DESC, kind",
            (user["id"],),
        ).fetchall()


@app.post("/api/v1/observations", status_code=201)
def create_observation(row: Observation, user=Depends(account)):
    with connect() as conn:
        lock_journal(conn, user)
        validate_observation(row, user)
        saved = conn.execute(
            """INSERT INTO observations (id,account_id,day,kind,value) VALUES (%s,%s,%s,%s,%s)
               ON CONFLICT (account_id,day,kind) DO NOTHING RETURNING id,day,kind,value,revision""",
            (uuid4(), user["id"], row.day, row.kind, row.value),
        ).fetchone()
        if saved is None:
            raise HTTPException(409, "This observation is already logged for that day.")
        bump_journal_revision(conn, user)
        return saved


def check_observation_revision(conn, user, entry_id, if_match):
    entry = conn.execute("SELECT revision FROM observations WHERE account_id=%s AND id=%s",
                         (user["id"], entry_id)).fetchone()
    if entry is None:
        raise HTTPException(404, "Observation unavailable.")
    require_preview(if_match, f'"{entry["revision"]}"')


@app.patch("/api/v1/observations/{entry_id}")
def edit_observation(entry_id: UUID, row: Observation, user=Depends(account), if_match: str | None=Header(default=None)):
    with connect() as conn:
        lock_journal(conn, user)
        check_observation_revision(conn, user, entry_id, if_match)
        validate_observation(row, user)
        try:
            saved = conn.execute(
                """UPDATE observations SET day=%s,kind=%s,value=%s,revision=revision+1
                   WHERE account_id=%s AND id=%s RETURNING id,day,kind,value,revision""",
                (row.day, row.kind, row.value, user["id"], entry_id),
            ).fetchone()
        except psycopg.errors.UniqueViolation as error:
            raise HTTPException(409, "This observation is already logged for that day.") from error
        bump_journal_revision(conn, user)
        return saved


@app.delete("/api/v1/observations/{entry_id}", status_code=204)
def delete_observation(entry_id: UUID, user=Depends(account), if_match: str | None=Header(default=None)):
    with connect() as conn:
        lock_journal(conn, user)
        check_observation_revision(conn, user, entry_id, if_match)
        conn.execute("DELETE FROM observations WHERE account_id=%s AND id=%s", (user["id"], entry_id))
        bump_journal_revision(conn, user)
    return Response(status_code=204)


@app.get("/api/v1/insights/cycle")
def cycle_summary(user=Depends(account)):
    today = journal_today(user)
    with connect() as conn:
        rows = conn.execute(
            """SELECT start_date AS start, end_date AS end FROM periods
               WHERE account_id=%s ORDER BY start_date DESC LIMIT 7""", (user["id"],),
        ).fetchall()
        counts = conn.execute(
            """SELECT count(*) AS total, count(end_date) AS completed
               FROM periods WHERE account_id=%s""", (user["id"],),
        ).fetchone()
    completed = [(row["end"] - row["start"]).days + 1 for row in rows[:6] if row["end"] is not None]
    rhythm = []
    for i, row in enumerate(rows[:6]):
        duration = (row["end"] - row["start"]).days + 1 if row["end"] is not None else 1
        cycle_len = (rows[i - 1]["start"] - row["start"]).days if i > 0 else (today - row["start"]).days + 1
        rhythm.append({
            "start": row["start"],
            "end": row["end"],
            "has_known_end": row["end"] is not None,
            "duration_days": duration,
            "cycle_length_days": max(duration, cycle_len),
            "is_current": i == 0,
        })
    return {
        "cycle_day": (today - rows[0]["start"]).days + 1 if rows else None,
        "last_start": rows[0]["start"] if rows else None,
        "recent_gaps_days": [(a["start"] - b["start"]).days for a, b in zip(rows, rows[1:])],
        "average_duration_days": round(sum(completed) / len(completed), 1) if completed else None,
        "duration_sample_size": len(completed),
        "rhythm": rhythm,
        "unlocks": {
            "starts_count": counts["total"],
            "starts_target": 4,
            "completed_count": counts["completed"],
            "completed_target": 3,
        },
    }


def observation_preview(conn, user, cutoff=None):
    query = "SELECT day, kind, value FROM observations WHERE account_id=%s"
    params = [user["id"]]
    if cutoff is not None:
        query += " AND day<%s"
        params.append(cutoff)
    return conn.execute(query + " ORDER BY day DESC, kind", params).fetchall()


def imported_observations(payload, user):
    rows = (payload.observations or []) if isinstance(payload, JournalExport) else []
    for row in rows:
        validate_observation(row, user)
    if len({(row.day, row.kind) for row in rows}) != len(rows):
        raise HTTPException(422, "The file contains duplicate observations.")
    return rows


class JournalExport(BaseModel, extra="forbid"):
    version: Literal[1]
    periods: list[Period]
    observations: list[Observation] | None = None


class VersionedImport(JournalExport):
    periods: Annotated[list[Period], Field(max_length=10_000)]
    observations: Annotated[list[Observation], Field(max_length=10_000)] | None = None


JournalImport = VersionedImport | Annotated[list[Period], Field(max_length=10_000)]


def import_periods(payload: JournalImport, user):
    rows = payload.periods if isinstance(payload, JournalExport) else payload
    today = datetime.now(ZoneInfo(user["time_zone"])).date()
    try:
        return engine.retained_periods(rows, today, days=0)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


@app.get("/api/v1/journal/export", response_model=JournalExport, response_model_exclude_none=True)
def export_journal(response: Response, user=Depends(account)):
    with connect() as conn:
        lock_journal(conn, user)
        rows = period_preview(conn, user)
        notes = observation_preview(conn, user)
    response.headers["Content-Disposition"] = 'attachment; filename="eile-journal.json"'
    return {"version": 1, "periods": rows, "observations": notes or None}


@app.post("/api/v1/journal/import-preview")
def preview_import(payload: JournalImport, user=Depends(account)):
    rows = import_periods(payload, user)
    with connect() as conn:
        revision = lock_journal(conn, user)
        ensure_within_retention(user, rows)
        notes = imported_observations(payload, user)
        current_observations = len(observation_preview(conn, user))
        current = conn.execute(
            "SELECT count(*) AS count FROM periods WHERE account_id=%s", (user["id"],)
        ).fetchone()["count"]
    return {
        "revision": revision,
        "current_count": current,
        "import_count": len(rows),
        "current_observations": current_observations,
        "import_observations": len(notes),
        "earliest_start": rows[0].start if rows else None,
        "latest_start": rows[-1].start if rows else None,
    }


@app.post("/api/v1/journal/import")
def replace_journal(
    payload: JournalImport,
    user=Depends(account),
    if_match: str | None = Header(default=None),
):
    rows = import_periods(payload, user)
    with connect() as conn:
        revision = lock_journal(conn, user)
        if if_match is None:
            raise HTTPException(428, "Preview the import before replacing your journal.")
        if if_match != f'"{revision}"':
            raise HTTPException(412, "The journal changed. Choose the import again to see an updated preview.")
        ensure_within_retention(user, rows)
        notes = imported_observations(payload, user)
        conn.execute("DELETE FROM periods WHERE account_id=%s", (user["id"],))
        conn.execute("DELETE FROM observations WHERE account_id=%s", (user["id"],))
        with conn.cursor() as cursor:
            cursor.executemany(
                "INSERT INTO periods (id,account_id,start_date,end_date) VALUES (%s,%s,%s,%s)",
                [(uuid4(), user["id"], row.start, row.end) for row in rows],
            )
            cursor.executemany(
                "INSERT INTO observations (id,account_id,day,kind,value) VALUES (%s,%s,%s,%s,%s)",
                [(uuid4(), user["id"], row.day, row.kind, row.value) for row in notes],
            )
        bump_journal_revision(conn, user)
    return {"import_count": len(rows), "import_observations": len(notes)}


@app.delete("/api/v1/journal", status_code=204)
def erase_journal(user=Depends(account)):
    with connect() as conn:
        lock_journal(conn, user)
        conn.execute("DELETE FROM periods WHERE account_id=%s", (user["id"],))
        conn.execute("DELETE FROM observations WHERE account_id=%s", (user["id"],))
        bump_journal_revision(conn, user)
    return Response(status_code=204)


def journal_today(user):
    return datetime.now(ZoneInfo(user["time_zone"])).date()


def ensure_within_retention(user, rows):
    days = user["retention_days"]
    if days and any((journal_today(user) - (p.end or p.start)).days > days for p in rows):
        raise HTTPException(422, "These dates would expire under your retention setting. Change it before saving.")


def expire_periods(conn, account_id, cutoff):
    return conn.execute(
        "DELETE FROM periods WHERE account_id=%s AND coalesce(end_date,start_date)<%s",
        (account_id, cutoff),
    ).rowcount


def expire_observations(conn, account_id, cutoff):
    return conn.execute("DELETE FROM observations WHERE account_id=%s AND day<%s",
                        (account_id, cutoff)).rowcount


def sweep_retention():
    with connect() as conn:
        conn.execute("DELETE FROM deleted_login_subjects WHERE expires_at<=now()")
        accounts = conn.execute(
            """SELECT id, time_zone FROM journal_accounts a WHERE retention_days>0
               AND (EXISTS (SELECT 1 FROM periods p WHERE p.account_id=a.id
                 AND coalesce(p.end_date,p.start_date) <
                 (now() AT TIME ZONE a.time_zone)::date - a.retention_days)
               OR EXISTS (SELECT 1 FROM observations o WHERE o.account_id=a.id
                 AND o.day < (now() AT TIME ZONE a.time_zone)::date - a.retention_days))"""
        ).fetchall()
    for user in accounts:
        with connect() as conn:
            try:
                lock_journal(conn, user)
            except HTTPException as error:
                if error.status_code == 401:
                    continue
                raise
            days = user["retention_days"]
            if days:
                cutoff = journal_today(user) - timedelta(days=days)
                periods_removed = expire_periods(conn, user["id"], cutoff)
                observations_removed = expire_observations(conn, user["id"], cutoff)
                if periods_removed or observations_removed:
                    bump_journal_revision(conn, user)


async def retention_loop():
    while True:
        try:
            await asyncio.to_thread(sweep_retention)
        except psycopg.Error:
            logging.getLogger(__name__).exception("Synced retention cleanup failed")
        await asyncio.sleep(60)


class RetentionSetting(BaseModel, extra="forbid"):
    days: Literal[0, 30, 90, 365]


def period_preview(conn, user, cutoff=None):
    query = "SELECT start_date AS start, end_date AS end FROM periods WHERE account_id=%s"
    params = [user["id"]]
    if cutoff is not None:
        query += " AND coalesce(end_date,start_date)<%s"
        params.append(cutoff)
    return conn.execute(query + " ORDER BY start_date DESC", params).fetchall()


def retention_details(user, revision, days):
    today = journal_today(user)
    cutoff = today - timedelta(days=days) if days else None
    return f'"retention:{revision}:{days}:{today.isoformat()}"', cutoff


@app.post("/api/v1/journal/retention-preview")
def preview_retention(setting: RetentionSetting, user=Depends(account)):
    with connect() as conn:
        revision = lock_journal(conn, user)
        match, cutoff = retention_details(user, revision, setting.days)
        rows = period_preview(conn, user, cutoff) if cutoff else []
        notes = observation_preview(conn, user, cutoff) if cutoff else []
    return {"match": match, "days": setting.days, "cutoff": cutoff, "periods": rows, "observations": notes}


@app.put("/api/v1/journal/retention")
def set_retention(setting: RetentionSetting, user=Depends(account), if_match: str | None = Header(default=None)):
    with connect() as conn:
        revision = lock_journal(conn, user)
        match, cutoff = retention_details(user, revision, setting.days)
        require_preview(if_match, match)
        removed = expire_periods(conn, user["id"], cutoff) if cutoff else 0
        removed_notes = expire_observations(conn, user["id"], cutoff) if cutoff else 0
        conn.execute("UPDATE journal_accounts SET retention_days=%s WHERE id=%s", (setting.days, user["id"]))
        bump_journal_revision(conn, user)
    return {"days": setting.days, "deleted_count": removed, "deleted_observations": removed_notes}


def require_preview(supplied, expected):
    if supplied is None:
        raise HTTPException(428, "Preview the change before confirming.")
    if supplied != expected:
        raise HTTPException(412, "Your journal changed. Open a new preview before confirming.")


def lock_identity(conn, issuer, subject):
    key = digest(issuer + "\x1f" + subject)
    conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", (key,))
    return key


@app.get("/api/v1/me/deletion-preview")
def preview_account_deletion(user=Depends(account)):
    with connect() as conn:
        revision = lock_journal(conn, user)
        return {"match": f'"delete-account:{revision}"', "periods": period_preview(conn, user),
                "observations": observation_preview(conn, user)}


@app.delete("/api/v1/me", status_code=204)
def delete_account(user=Depends(account), if_match: str | None = Header(default=None)):
    with connect() as conn:
        key = lock_identity(conn, user["oidc_issuer"], user["oidc_subject"])
        revision = lock_journal(conn, user)
        require_preview(if_match, f'"delete-account:{revision}"')
        try:
            delete_identity(user["oidc_issuer"], user["oidc_subject"])
        except RuntimeError as error:
            raise HTTPException(503, str(error)) from error
        conn.execute(
            "INSERT INTO deleted_login_subjects VALUES (%s, now() + interval '15 minutes')",
            (key,),
        )
        conn.execute("DELETE FROM journal_accounts WHERE id=%s", (user["id"],))
    response = Response(status_code=204)
    response.delete_cookie(COOKIE, secure=secure, httponly=True, samesite="lax")
    return response


# --- Partner Connect (read-only, owner-allowlisted period dates) ---


class PartnerSharePeriods(BaseModel, extra="forbid"):
    period_ids: Annotated[list[UUID], Field(max_length=100)]


class PartnerInviteAccept(BaseModel, extra="forbid"):
    token: Annotated[str, Field(min_length=16, max_length=256)]


def verify_owned_period_ids(conn, owner_id, period_ids):
    unique_ids = list(dict.fromkeys(period_ids))
    if not unique_ids:
        return []
    found = conn.execute(
        "SELECT id FROM periods WHERE account_id=%s AND id = ANY(%s)",
        (owner_id, unique_ids),
    ).fetchall()
    if len(found) != len(unique_ids):
        raise HTTPException(422, "One or more selected periods are unavailable.")
    return unique_ids


def fetch_share_periods(conn, share_id):
    return conn.execute(
        """SELECT p.id, p.start_date AS start, p.end_date AS end
           FROM partner_share_periods sp
           JOIN periods p ON p.id = sp.period_id
           WHERE sp.share_id=%s
           ORDER BY p.start_date DESC""",
        (share_id,),
    ).fetchall()


@app.get("/api/v1/partner/shares")
def list_partner_shares(user=Depends(account)):
    with connect() as conn:
        outgoing_rows = conn.execute(
            """SELECT id, state, revision, invite_expires_at, created_at
               FROM partner_shares
               WHERE owner_account_id=%s AND state <> 'revoked'
               ORDER BY created_at DESC""",
            (user["id"],),
        ).fetchall()
        outgoing = []
        for row in outgoing_rows:
            periods = fetch_share_periods(conn, row["id"])
            outgoing.append({
                "id": row["id"],
                "state": row["state"],
                "revision": row["revision"],
                "invite_expires_at": row["invite_expires_at"],
                "created_at": row["created_at"],
                "period_ids": [p["id"] for p in periods],
                "periods": [{"start": p["start"], "end": p["end"]} for p in periods],
            })

        incoming_rows = conn.execute(
            """SELECT id, created_at
               FROM partner_shares
               WHERE recipient_account_id=%s AND state='active'
               ORDER BY created_at DESC""",
            (user["id"],),
        ).fetchall()
        incoming = []
        for row in incoming_rows:
            periods = fetch_share_periods(conn, row["id"])
            incoming.append({
                "id": row["id"],
                "created_at": row["created_at"],
                "periods": [{"start": p["start"], "end": p["end"]} for p in periods],
            })

    return {"outgoing": outgoing, "incoming": incoming}


@app.post("/api/v1/partner/shares", status_code=201)
def create_partner_share(body: PartnerSharePeriods, user=Depends(account)):
    share_id = uuid4()
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(hours=24)
    with connect() as conn:
        lock_journal(conn, user)
        owned_ids = verify_owned_period_ids(conn, user["id"], body.period_ids)
        conn.execute(
            """INSERT INTO partner_shares
               (id, owner_account_id, invite_digest, invite_expires_at, state, revision)
               VALUES (%s, %s, %s, %s, 'invited', 1)""",
            (share_id, user["id"], digest(token), expires_at),
        )
        if owned_ids:
            with conn.cursor() as cursor:
                cursor.executemany(
                    "INSERT INTO partner_share_periods (share_id, period_id) VALUES (%s, %s)",
                    [(share_id, pid) for pid in owned_ids],
                )
        periods = fetch_share_periods(conn, share_id)
    return {
        "id": share_id,
        "state": "invited",
        "revision": 1,
        "invite_token": token,
        "invite_url": f"{ORIGIN}/app/#partner-invite={token}",
        "invite_expires_at": expires_at,
        "period_ids": [p["id"] for p in periods],
        "periods": [{"start": p["start"], "end": p["end"]} for p in periods],
    }


@app.post("/api/v1/partner/invites/accept")
def accept_partner_invite(body: PartnerInviteAccept, user=Depends(account)):
    token_hash = digest(body.token.strip())
    with connect() as conn:
        share = conn.execute(
            """SELECT id, owner_account_id, state, invite_expires_at
               FROM partner_shares
               WHERE invite_digest=%s
               FOR UPDATE""",
            (token_hash,),
        ).fetchone()
        if (
            share is None
            or share["state"] != "invited"
            or share["invite_expires_at"] is None
            or share["invite_expires_at"] <= datetime.now(timezone.utc)
        ):
            raise HTTPException(404, "This invite link is invalid or has expired.")
        if share["owner_account_id"] == user["id"]:
            raise HTTPException(400, "Sign in with a second account to accept your own invite.")
        conn.execute(
            """UPDATE partner_shares
               SET recipient_account_id=%s, state='active',
                   invite_digest=NULL, invite_expires_at=NULL, revision=revision+1
               WHERE id=%s""",
            (user["id"], share["id"]),
        )
        periods = fetch_share_periods(conn, share["id"])
    return {
        "id": share["id"],
        "state": "active",
        "periods": [{"start": p["start"], "end": p["end"]} for p in periods],
    }


@app.put("/api/v1/partner/shares/{share_id}/periods")
def update_partner_share_periods(
    share_id: UUID,
    body: PartnerSharePeriods,
    user=Depends(account),
    if_match: str | None = Header(default=None),
):
    with connect() as conn:
        lock_journal(conn, user)
        share = conn.execute(
            """SELECT revision, state FROM partner_shares
               WHERE id=%s AND owner_account_id=%s FOR UPDATE""",
            (share_id, user["id"]),
        ).fetchone()
        if share is None or share["state"] == "revoked":
            raise HTTPException(404, "Share unavailable.")
        require_preview(if_match, f'"{share["revision"]}"')
        owned_ids = verify_owned_period_ids(conn, user["id"], body.period_ids)
        conn.execute("DELETE FROM partner_share_periods WHERE share_id=%s", (share_id,))
        if owned_ids:
            with conn.cursor() as cursor:
                cursor.executemany(
                    "INSERT INTO partner_share_periods (share_id, period_id) VALUES (%s, %s)",
                    [(share_id, pid) for pid in owned_ids],
                )
        updated = conn.execute(
            "UPDATE partner_shares SET revision=revision+1 WHERE id=%s RETURNING revision, state",
            (share_id,),
        ).fetchone()
        periods = fetch_share_periods(conn, share_id)
    return {
        "id": share_id,
        "state": updated["state"],
        "revision": updated["revision"],
        "period_ids": [p["id"] for p in periods],
        "periods": [{"start": p["start"], "end": p["end"]} for p in periods],
    }


@app.get("/api/v1/partner/shares/{share_id}/view")
def get_partner_view(share_id: UUID, user=Depends(account)):
    with connect() as conn:
        share = conn.execute(
            """SELECT id FROM partner_shares
               WHERE id=%s AND recipient_account_id=%s AND state='active'""",
            (share_id, user["id"]),
        ).fetchone()
        if share is None:
            raise HTTPException(404, "Shared view unavailable.")
        periods = fetch_share_periods(conn, share_id)
    return {
        "id": share_id,
        "periods": [{"start": p["start"], "end": p["end"]} for p in periods],
    }


@app.delete("/api/v1/partner/shares/{share_id}", status_code=204)
def revoke_partner_share(share_id: UUID, user=Depends(account)):
    with connect() as conn:
        share = conn.execute(
            """SELECT id, state FROM partner_shares
               WHERE id=%s AND (owner_account_id=%s OR recipient_account_id=%s)
               FOR UPDATE""",
            (share_id, user["id"], user["id"]),
        ).fetchone()
        if share is None:
            raise HTTPException(404, "Share unavailable.")
        if share["state"] != "revoked":
            conn.execute("DELETE FROM partner_share_periods WHERE share_id=%s", (share_id,))
            conn.execute(
                """UPDATE partner_shares
                   SET state='revoked', invite_digest=NULL, invite_expires_at=NULL, revision=revision+1
                   WHERE id=%s""",
                (share_id,),
            )
    return Response(status_code=204)

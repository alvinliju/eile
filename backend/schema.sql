CREATE TABLE IF NOT EXISTS journal_accounts (
    id uuid PRIMARY KEY,
    oidc_issuer text NOT NULL,
    oidc_subject text NOT NULL,
    time_zone text NOT NULL,
    UNIQUE (oidc_issuer, oidc_subject)
);

CREATE TABLE IF NOT EXISTS journal_sessions (
    digest text PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES journal_accounts(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS periods (
    id uuid PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES journal_accounts(id) ON DELETE CASCADE,
    start_date date NOT NULL,
    end_date date,
    revision integer NOT NULL DEFAULT 1,
    CHECK (end_date IS NULL OR end_date >= start_date),
    UNIQUE (account_id, start_date)
);

ALTER TABLE journal_accounts ADD COLUMN IF NOT EXISTS journal_revision bigint NOT NULL DEFAULT 0;

ALTER TABLE journal_accounts ADD COLUMN IF NOT EXISTS retention_days integer NOT NULL DEFAULT 0
    CHECK (retention_days IN (0, 30, 90, 365));

CREATE TABLE IF NOT EXISTS deleted_login_subjects (
    digest text PRIMARY KEY,
    expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS observations (
    id uuid PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES journal_accounts(id) ON DELETE CASCADE,
    day date NOT NULL,
    kind text NOT NULL,
    revision integer NOT NULL DEFAULT 1,
    UNIQUE (account_id, day, kind)
);

ALTER TABLE observations DROP CONSTRAINT IF EXISTS observations_kind_check;

ALTER TABLE observations ADD COLUMN IF NOT EXISTS value double precision;

ALTER TABLE journal_accounts ADD COLUMN IF NOT EXISTS enabled_categories text[];

CREATE TABLE IF NOT EXISTS partner_shares (
    id uuid PRIMARY KEY,
    owner_account_id uuid NOT NULL REFERENCES journal_accounts(id) ON DELETE CASCADE,
    recipient_account_id uuid REFERENCES journal_accounts(id) ON DELETE CASCADE,
    invite_digest text UNIQUE,
    invite_expires_at timestamptz,
    state text NOT NULL CHECK (state IN ('invited', 'active', 'revoked')),
    revision integer NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS partner_share_periods (
    share_id uuid NOT NULL REFERENCES partner_shares(id) ON DELETE CASCADE,
    period_id uuid NOT NULL REFERENCES periods(id) ON DELETE CASCADE,
    PRIMARY KEY (share_id, period_id)
);

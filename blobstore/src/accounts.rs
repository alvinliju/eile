use std::collections::{BTreeMap, HashMap};
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use crate::sha256::{ct_eq, generate_id, generate_login_code, generate_write_token, sha256_hex};
use crate::store::json::{self, escape_str};
use crate::store::now_unix_secs;

pub const AUTH_CODE_TTL_SECS: u64 = 600;
pub const AUTH_CODE_COOLDOWN_SECS: u64 = 30;
pub const AUTH_CODE_MAX_ATTEMPTS: u8 = 5;
pub const SESSION_TTL_SECS: u64 = 90 * 86_400;
pub const MAX_DEVICE_LABEL_BYTES: usize = 128;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct User {
    pub id: String,
    pub email: String,
    pub plan: String,
    pub created_at: u64,
    pub vault_blob_id: Option<String>,
    pub kdf_salt: Option<String>,
    pub password_salt: Option<String>,
    pub password_hash: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AuthCode {
    pub code_sha256: String,
    pub expires_at: u64,
    pub attempts: u8,
    pub last_sent_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Session {
    pub id: String,
    pub user_id: String,
    pub device_label: String,
    pub created_at: u64,
    pub expires_at: u64,
}

#[derive(Debug)]
pub enum AccountError {
    BadRequest(&'static str),
    Unauthorized(&'static str),
    Conflict(&'static str),
    TooManyRequests(&'static str),
    Io(io::Error),
}

impl From<io::Error> for AccountError {
    fn from(err: io::Error) -> Self {
        AccountError::Io(err)
    }
}

pub fn normalize_email(raw: &str) -> Result<String, AccountError> {
    let email = raw.trim().to_ascii_lowercase();
    if email.is_empty() || email.len() > 254 {
        return Err(AccountError::BadRequest("Invalid email address"));
    }
    if email.bytes().any(|b| b.is_ascii_whitespace() || b < 0x20 || b == 0x7f) {
        return Err(AccountError::BadRequest("Invalid email address"));
    }
    let Some((local, domain)) = email.split_once('@') else {
        return Err(AccountError::BadRequest("Invalid email address"));
    };
    if local.is_empty() || domain.is_empty() || domain.contains('@') {
        return Err(AccountError::BadRequest("Invalid email address"));
    }
    if !domain.contains('.') || domain.starts_with('.') || domain.ends_with('.') || domain.contains("..") {
        return Err(AccountError::BadRequest("Invalid email address"));
    }
    Ok(email)
}

fn validate_auth_hash(auth_hash: &str) -> Result<(), AccountError> {
    if !(16..=256).contains(&auth_hash.len()) || !auth_hash.is_ascii() {
        return Err(AccountError::BadRequest("Invalid auth hash"));
    }
    Ok(())
}

fn normalize_device_label(device_label: Option<&str>) -> Result<String, AccountError> {
    match device_label {
        Some(s) => {
            let t = s.trim();
            if t.len() > MAX_DEVICE_LABEL_BYTES {
                return Err(AccountError::BadRequest("device_label too long"));
            }
            if t.is_empty() {
                Ok("Unknown device".to_string())
            } else {
                Ok(t.to_string())
            }
        }
        None => Ok("Unknown device".to_string()),
    }
}

pub struct AccountStore {
    root_dir: PathBuf,
    file_path: PathBuf,
    users: BTreeMap<String, User>,
    sessions: BTreeMap<String, Session>,
    auth_codes: HashMap<String, AuthCode>,
}

impl AccountStore {
    pub fn open(root_dir: impl AsRef<Path>) -> io::Result<Self> {
        let root_dir = root_dir.as_ref().to_path_buf();
        fs::create_dir_all(&root_dir)?;
        let file_path = root_dir.join("accounts.json");

        let (users, mut sessions) = if file_path.exists() {
            let raw = fs::read_to_string(&file_path)?;
            parse_accounts_json(&raw).map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?
        } else {
            (BTreeMap::new(), BTreeMap::new())
        };

        let now = now_unix_secs();
        let before = sessions.len();
        sessions.retain(|_, s| now <= s.expires_at && users.contains_key(&s.user_id));

        let store = Self {
            root_dir,
            file_path,
            users,
            sessions,
            auth_codes: HashMap::new(),
        };

        if store.sessions.len() != before {
            store.persist()?;
        }

        Ok(store)
    }

    /// Generates and stores a 6-digit login code for `email`.
    pub fn request_code(&mut self, raw_email: &str) -> Result<(String, String), AccountError> {
        self.request_code_at(raw_email, now_unix_secs())
    }

    pub fn request_code_at(
        &mut self,
        raw_email: &str,
        now: u64,
    ) -> Result<(String, String), AccountError> {
        let email = normalize_email(raw_email)?;
        if let Some(existing) = self.auth_codes.get(&email) {
            if now.saturating_sub(existing.last_sent_at) < AUTH_CODE_COOLDOWN_SECS {
                return Err(AccountError::TooManyRequests(
                    "Please wait a few seconds before requesting another code.",
                ));
            }
        }
        let code = generate_login_code()?;
        let code_sha256 = sha256_hex(code.as_bytes());
        self.auth_codes.insert(
            email.clone(),
            AuthCode {
                code_sha256,
                expires_at: now.saturating_add(AUTH_CODE_TTL_SECS),
                attempts: 0,
                last_sent_at: now,
            },
        );
        Ok((email, code))
    }

    /// Removes any pending login code for `email` (e.g. if outbound email delivery fails).
    pub fn clear_pending_code(&mut self, email: &str) {
        self.auth_codes.remove(email);
    }

    /// Verifies a login code in constant time, creates the user if new, and issues a session token.
    pub fn verify_code(
        &mut self,
        raw_email: &str,
        raw_code: &str,
        device_label: Option<&str>,
    ) -> Result<(String, User), AccountError> {
        self.verify_code_at(raw_email, raw_code, device_label, now_unix_secs())
    }

    pub fn verify_code_at(
        &mut self,
        raw_email: &str,
        raw_code: &str,
        device_label: Option<&str>,
        now: u64,
    ) -> Result<(String, User), AccountError> {
        let email = normalize_email(raw_email)?;
        let code = raw_code.trim();
        if code.is_empty() {
            return Err(AccountError::BadRequest("code must be a non-empty string"));
        }

        let label = normalize_device_label(device_label)?;

        let entry = match self.auth_codes.get_mut(&email) {
            Some(e) => e,
            None => return Err(AccountError::Unauthorized("Invalid or expired code")),
        };

        if now > entry.expires_at {
            self.auth_codes.remove(&email);
            return Err(AccountError::Unauthorized("Invalid or expired code"));
        }

        if entry.attempts >= AUTH_CODE_MAX_ATTEMPTS {
            return Err(AccountError::TooManyRequests(
                "Too many failed attempts; request a new code",
            ));
        }

        let provided_hash = sha256_hex(code.as_bytes());
        if !ct_eq(provided_hash.as_bytes(), entry.code_sha256.as_bytes()) {
            entry.attempts = entry.attempts.saturating_add(1);
            return Err(AccountError::Unauthorized("Invalid or expired code"));
        }

        // Code verified: consume it (single-use).
        self.auth_codes.remove(&email);

        let user_id = match self.users.values().find(|u| u.email == email) {
            Some(existing) => existing.id.clone(),
            None => {
                let id = loop {
                    let candidate = generate_id()?;
                    if !self.users.contains_key(&candidate) {
                        break candidate;
                    }
                };
                let user = User {
                    id: id.clone(),
                    email,
                    plan: "beta".to_string(),
                    created_at: now,
                    vault_blob_id: None,
                    kdf_salt: None,
                    password_salt: None,
                    password_hash: None,
                };
                self.users.insert(id.clone(), user);
                id
            }
        };

        let session_token = self.issue_session(&user_id, label, now)?;
        self.persist()?;

        let user = self.users.get(&user_id).unwrap().clone();
        Ok((session_token, user))
    }

    /// Registers a new user with email + client-derived auth hash and issues a 90-day session token.
    pub fn register_password(
        &mut self,
        raw_email: &str,
        auth_hash: &str,
        device_label: Option<&str>,
    ) -> Result<(String, User), AccountError> {
        let now = now_unix_secs();
        let email = normalize_email(raw_email)?;
        validate_auth_hash(auth_hash)?;
        let label = normalize_device_label(device_label)?;

        if self.users.values().any(|u| u.email == email) {
            return Err(AccountError::Conflict(
                "An account with this email already exists. Try signing in instead.",
            ));
        }

        let password_salt = generate_id()?;
        let stored = sha256_hex(format!("{}:{}", password_salt, auth_hash).as_bytes());

        let id = loop {
            let candidate = generate_id()?;
            if !self.users.contains_key(&candidate) {
                break candidate;
            }
        };
        let user = User {
            id: id.clone(),
            email,
            plan: "beta".to_string(),
            created_at: now,
            vault_blob_id: None,
            kdf_salt: None,
            password_salt: Some(password_salt),
            password_hash: Some(stored),
        };
        self.users.insert(id.clone(), user.clone());

        let session_token = self.issue_session(&id, label, now)?;
        self.persist()?;

        Ok((session_token, user))
    }

    /// Verifies email + client-derived auth hash in constant time and issues a 90-day session token.
    pub fn login_password(
        &mut self,
        raw_email: &str,
        auth_hash: &str,
        device_label: Option<&str>,
    ) -> Result<(String, User), AccountError> {
        let now = now_unix_secs();
        let email = normalize_email(raw_email)?;
        validate_auth_hash(auth_hash)?;
        let label = normalize_device_label(device_label)?;

        let user = match self.users.values().find(|u| u.email == email) {
            Some(u) => u.clone(),
            None => return Err(AccountError::Unauthorized("Incorrect email or password.")),
        };

        let (Some(salt), Some(stored_hash)) =
            (user.password_salt.as_deref(), user.password_hash.as_deref())
        else {
            return Err(AccountError::Unauthorized("Incorrect email or password."));
        };

        let candidate = sha256_hex(format!("{}:{}", salt, auth_hash).as_bytes());
        if !ct_eq(candidate.as_bytes(), stored_hash.as_bytes()) {
            return Err(AccountError::Unauthorized("Incorrect email or password."));
        }

        let session_token = self.issue_session(&user.id, label, now)?;
        self.persist()?;

        Ok((session_token, user))
    }

    fn issue_session(
        &mut self,
        user_id: &str,
        device_label: String,
        now: u64,
    ) -> io::Result<String> {
        let session_token = generate_write_token()?;
        let token_sha256 = sha256_hex(session_token.as_bytes());
        let session_id = generate_id()?;
        let session = Session {
            id: session_id,
            user_id: user_id.to_string(),
            device_label,
            created_at: now,
            expires_at: now.saturating_add(SESSION_TTL_SECS),
        };
        self.sessions.insert(token_sha256, session);
        Ok(session_token)
    }

    /// Authenticates a Bearer session token and returns the associated user.
    pub fn authenticate(&mut self, token: &str) -> Result<User, AccountError> {
        self.authenticate_at(token, now_unix_secs())
    }

    pub fn authenticate_at(&mut self, token: &str, now: u64) -> Result<User, AccountError> {
        let token_sha256 = sha256_hex(token.as_bytes());
        let session = match self.sessions.get(&token_sha256) {
            Some(s) => s.clone(),
            None => return Err(AccountError::Unauthorized("Invalid or expired session")),
        };

        if now > session.expires_at {
            self.sessions.remove(&token_sha256);
            self.persist()?;
            return Err(AccountError::Unauthorized("Invalid or expired session"));
        }

        match self.users.get(&session.user_id) {
            Some(user) => Ok(user.clone()),
            None => {
                self.sessions.remove(&token_sha256);
                self.persist()?;
                Err(AccountError::Unauthorized("Invalid or expired session"))
            }
        }
    }

    /// Lists all active (non-expired) sessions for `user_id`, sorted by `created_at` ascending.
    pub fn list_devices(&self, user_id: &str) -> Vec<Session> {
        let now = now_unix_secs();
        let mut devices: Vec<Session> = self
            .sessions
            .values()
            .filter(|s| s.user_id == user_id && now <= s.expires_at)
            .cloned()
            .collect();
        devices.sort_by_key(|s| (s.created_at, s.id.clone()));
        devices
    }

    /// Revokes the session matching `token`.
    pub fn logout(&mut self, token: &str) -> Result<(), AccountError> {
        let token_sha256 = sha256_hex(token.as_bytes());
        if self.sessions.remove(&token_sha256).is_none() {
            return Err(AccountError::Unauthorized("Invalid or expired session"));
        }
        self.persist()?;
        Ok(())
    }

    /// Sets or updates a user's vault metadata (`vault_blob_id` and `kdf_salt`).
    pub fn set_user_vault(
        &mut self,
        user_id: &str,
        vault_blob_id: String,
        kdf_salt: String,
    ) -> Result<(), AccountError> {
        let user = self
            .users
            .get_mut(user_id)
            .ok_or(AccountError::Unauthorized("User not found"))?;
        user.vault_blob_id = Some(vault_blob_id);
        user.kdf_salt = Some(kdf_salt);
        self.persist()?;
        Ok(())
    }

    /// Updates a user's `kdf_salt`.
    pub fn set_user_kdf_salt(
        &mut self,
        user_id: &str,
        kdf_salt: String,
    ) -> Result<(), AccountError> {
        let user = self
            .users
            .get_mut(user_id)
            .ok_or(AccountError::Unauthorized("User not found"))?;
        user.kdf_salt = Some(kdf_salt);
        self.persist()?;
        Ok(())
    }

    /// Deletes a user, all their sessions, and any pending auth code. Returns their `vault_blob_id` if any.
    pub fn delete_user(&mut self, user_id: &str) -> Result<Option<String>, AccountError> {
        let user = self
            .users
            .remove(user_id)
            .ok_or(AccountError::Unauthorized("User not found"))?;
        self.sessions.retain(|_, s| s.user_id != user_id);
        self.auth_codes.remove(&user.email);
        self.persist()?;
        Ok(user.vault_blob_id)
    }

    #[cfg(test)]
    pub fn set_user_plan(&mut self, user_id: &str, plan: &str) -> Result<(), AccountError> {
        let user = self
            .users
            .get_mut(user_id)
            .ok_or(AccountError::Unauthorized("User not found"))?;
        user.plan = plan.to_string();
        self.persist()?;
        Ok(())
    }

    #[cfg(test)]
    pub fn backdate_code_sent_at(&mut self, raw_email: &str, secs: u64) {
        if let Ok(email) = normalize_email(raw_email) {
            if let Some(entry) = self.auth_codes.get_mut(&email) {
                entry.last_sent_at = entry.last_sent_at.saturating_sub(secs);
            }
        }
    }

    fn persist(&self) -> io::Result<()> {
        let tmp_path = self.root_dir.join("accounts.json.tmp");
        let serialized = serialize_accounts_json(&self.users, &self.sessions);
        {
            let mut f = File::create(&tmp_path)?;
            f.write_all(serialized.as_bytes())?;
            f.sync_all()?;
        }
        fs::rename(&tmp_path, &self.file_path)?;
        Ok(())
    }
}

fn serialize_accounts_json(
    users: &BTreeMap<String, User>,
    sessions: &BTreeMap<String, Session>,
) -> String {
    let mut out = String::from("{\"users\":{");
    for (i, (id, u)) in users.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push('"');
        out.push_str(&escape_str(id));
        out.push_str("\":{");
        out.push_str("\"id\":\"");
        out.push_str(&escape_str(&u.id));
        out.push_str("\",\"email\":\"");
        out.push_str(&escape_str(&u.email));
        out.push_str("\",\"plan\":\"");
        out.push_str(&escape_str(&u.plan));
        out.push_str("\",\"created_at\":");
        out.push_str(&u.created_at.to_string());
        out.push_str(",\"vault_blob_id\":");
        match &u.vault_blob_id {
            Some(v) => {
                out.push('"');
                out.push_str(&escape_str(v));
                out.push('"');
            }
            None => out.push_str("null"),
        }
        out.push_str(",\"kdf_salt\":");
        match &u.kdf_salt {
            Some(v) => {
                out.push('"');
                out.push_str(&escape_str(v));
                out.push('"');
            }
            None => out.push_str("null"),
        }
        out.push_str(",\"password_salt\":");
        match &u.password_salt {
            Some(v) => {
                out.push('"');
                out.push_str(&escape_str(v));
                out.push('"');
            }
            None => out.push_str("null"),
        }
        out.push_str(",\"password_hash\":");
        match &u.password_hash {
            Some(v) => {
                out.push('"');
                out.push_str(&escape_str(v));
                out.push('"');
            }
            None => out.push_str("null"),
        }
        out.push('}');
    }
    out.push_str("},\"sessions\":{");
    for (i, (token_hash, s)) in sessions.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push('"');
        out.push_str(&escape_str(token_hash));
        out.push_str("\":{");
        out.push_str("\"id\":\"");
        out.push_str(&escape_str(&s.id));
        out.push_str("\",\"user_id\":\"");
        out.push_str(&escape_str(&s.user_id));
        out.push_str("\",\"device_label\":\"");
        out.push_str(&escape_str(&s.device_label));
        out.push_str("\",\"created_at\":");
        out.push_str(&s.created_at.to_string());
        out.push_str(",\"expires_at\":");
        out.push_str(&s.expires_at.to_string());
        out.push('}');
    }
    out.push_str("}}");
    out
}

fn parse_accounts_json(
    raw: &str,
) -> Result<(BTreeMap<String, User>, BTreeMap<String, Session>), String> {
    let root = json::parse(raw)?;
    let obj = root
        .as_object()
        .ok_or_else(|| "accounts.json root must be an object".to_string())?;

    let mut users = BTreeMap::new();
    if let Some(users_val) = obj.get("users") {
        let users_obj = users_val
            .as_object()
            .ok_or_else(|| "users must be an object".to_string())?;
        for (id, val) in users_obj {
            let u = val
                .as_object()
                .ok_or_else(|| format!("user {} must be an object", id))?;
            let uid = u
                .get("id")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "missing user id".to_string())?
                .to_string();
            let email = u
                .get("email")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "missing user email".to_string())?
                .to_string();
            let plan = u
                .get("plan")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "missing user plan".to_string())?
                .to_string();
            let created_at = u
                .get("created_at")
                .and_then(|v| v.as_u64())
                .ok_or_else(|| "missing user created_at".to_string())?;
            let vault_blob_id = match u.get("vault_blob_id") {
                None | Some(json::Value::Null) => None,
                Some(v) => Some(
                    v.as_str()
                        .ok_or_else(|| "vault_blob_id must be string or null".to_string())?
                        .to_string(),
                ),
            };
            let kdf_salt = match u.get("kdf_salt") {
                None | Some(json::Value::Null) => None,
                Some(v) => Some(
                    v.as_str()
                        .ok_or_else(|| "kdf_salt must be string or null".to_string())?
                        .to_string(),
                ),
            };
            let password_salt = match u.get("password_salt") {
                None | Some(json::Value::Null) => None,
                Some(v) => Some(
                    v.as_str()
                        .ok_or_else(|| "password_salt must be string or null".to_string())?
                        .to_string(),
                ),
            };
            let password_hash = match u.get("password_hash") {
                None | Some(json::Value::Null) => None,
                Some(v) => Some(
                    v.as_str()
                        .ok_or_else(|| "password_hash must be string or null".to_string())?
                        .to_string(),
                ),
            };
            users.insert(
                id.clone(),
                User {
                    id: uid,
                    email,
                    plan,
                    created_at,
                    vault_blob_id,
                    kdf_salt,
                    password_salt,
                    password_hash,
                },
            );
        }
    }

    let mut sessions = BTreeMap::new();
    if let Some(sessions_val) = obj.get("sessions") {
        let sessions_obj = sessions_val
            .as_object()
            .ok_or_else(|| "sessions must be an object".to_string())?;
        for (token_hash, val) in sessions_obj {
            let s = val
                .as_object()
                .ok_or_else(|| format!("session {} must be an object", token_hash))?;
            let id = s
                .get("id")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "missing session id".to_string())?
                .to_string();
            let user_id = s
                .get("user_id")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "missing session user_id".to_string())?
                .to_string();
            let device_label = s
                .get("device_label")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "missing session device_label".to_string())?
                .to_string();
            let created_at = s
                .get("created_at")
                .and_then(|v| v.as_u64())
                .ok_or_else(|| "missing session created_at".to_string())?;
            let expires_at = s
                .get("expires_at")
                .and_then(|v| v.as_u64())
                .ok_or_else(|| "missing session expires_at".to_string())?;
            sessions.insert(
                token_hash.clone(),
                Session {
                    id,
                    user_id,
                    device_label,
                    created_at,
                    expires_at,
                },
            );
        }
    }

    Ok((users, sessions))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "eile-accounts-test-{}-{}-{}",
            label,
            std::process::id(),
            generate_id().unwrap()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn email_validation_and_normalization() {
        assert_eq!(normalize_email("  Alice@Example.COM ").unwrap(), "alice@example.com");
        assert!(normalize_email("").is_err());
        assert!(normalize_email("not-an-email").is_err());
        assert!(normalize_email("a@b").is_err());
        assert!(normalize_email("a@.com").is_err());
        assert!(normalize_email("a@b.").is_err());
        assert!(normalize_email("a b@example.com").is_err());
        assert!(normalize_email("a@b@c.com").is_err());
    }

    #[test]
    fn code_expiry_attempts_and_persistence() {
        let dir = temp_dir("flow");
        let base = now_unix_secs();
        let (token, user_id) = {
            let mut store = AccountStore::open(&dir).unwrap();
            let (email, code) = store.request_code_at("User@Example.org", base).unwrap();
            assert_eq!(email, "user@example.org");
            assert_eq!(code.len(), 6);
            assert!(code.bytes().all(|b| b.is_ascii_digit()));

            // Wrong code up to 5 attempts.
            for _ in 0..AUTH_CODE_MAX_ATTEMPTS {
                let wrong = if code == "000000" { "111111" } else { "000000" };
                assert!(matches!(
                    store.verify_code_at("user@example.org", wrong, None, base + 10),
                    Err(AccountError::Unauthorized(_))
                ));
            }
            // 6th attempt even with right code is rejected with TooManyRequests.
            assert!(matches!(
                store.verify_code_at("user@example.org", &code, None, base + 11),
                Err(AccountError::TooManyRequests(_))
            ));

            // Request fresh code -> expired check.
            let (_, code2) = store.request_code_at("user@example.org", base + 100).unwrap();
            assert!(matches!(
                store.verify_code_at(
                    "user@example.org",
                    &code2,
                    None,
                    base + 100 + AUTH_CODE_TTL_SECS + 1
                ),
                Err(AccountError::Unauthorized(_))
            ));

            // Request fresh code -> valid verify.
            let (_, code3) = store.request_code_at("user@example.org", base + 200).unwrap();
            let (token, user) = store
                .verify_code_at("user@example.org", &code3, Some("MacBook"), base + 205)
                .unwrap();
            assert_eq!(user.email, "user@example.org");
            assert_eq!(user.plan, "beta");
            assert_eq!(user.vault_blob_id, None);
            assert_eq!(user.kdf_salt, None);

            // Code is single-use.
            assert!(matches!(
                store.verify_code_at("user@example.org", &code3, None, base + 206),
                Err(AccountError::Unauthorized(_))
            ));

            store
                .set_user_vault(&user.id, "blobid1234567890123456".to_string(), "salt123".to_string())
                .unwrap();
            (token, user.id)
        };

        // Reload from disk and verify user + session persisted (and raw token is NOT in accounts.json).
        let raw = fs::read_to_string(dir.join("accounts.json")).unwrap();
        assert!(!raw.contains(&token));

        {
            let mut store = AccountStore::open(&dir).unwrap();
            let user = store.authenticate_at(&token, base + 300).unwrap();
            assert_eq!(user.id, user_id);
            assert_eq!(user.vault_blob_id.as_deref(), Some("blobid1234567890123456"));
            assert_eq!(user.kdf_salt.as_deref(), Some("salt123"));

            // Logout revokes token.
            store.logout(&token).unwrap();
            assert!(matches!(
                store.authenticate_at(&token, base + 301),
                Err(AccountError::Unauthorized(_))
            ));
        }

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn request_code_enforces_cooldown() {
        let dir = temp_dir("cooldown");
        let base = now_unix_secs();
        let mut store = AccountStore::open(&dir).unwrap();

        assert!(store.request_code_at("cool@example.com", base).is_ok());
        assert!(matches!(
            store.request_code_at("cool@example.com", base + 10),
            Err(AccountError::TooManyRequests(_))
        ));
        assert!(matches!(
            store.request_code_at("cool@example.com", base + AUTH_CODE_COOLDOWN_SECS - 1),
            Err(AccountError::TooManyRequests(_))
        ));
        assert!(store
            .request_code_at("cool@example.com", base + AUTH_CODE_COOLDOWN_SECS)
            .is_ok());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn password_auth_persistence_and_legacy_json_compat() {
        let dir = temp_dir("password-compat");
        let legacy_json = r#"{"users":{"legacyid12345678901234":{"id":"legacyid12345678901234","email":"legacy@example.com","plan":"beta","created_at":1700000000,"vault_blob_id":null,"kdf_salt":null}},"sessions":{}}"#;
        fs::write(dir.join("accounts.json"), legacy_json).unwrap();

        let auth_hash = "a".repeat(64);
        let token = {
            let mut store = AccountStore::open(&dir).unwrap();
            // Legacy user without password_salt/password_hash cannot log in with password.
            assert!(matches!(
                store.login_password("legacy@example.com", &auth_hash, None),
                Err(AccountError::Unauthorized(_))
            ));
            // Registering with legacy user's email returns Conflict.
            assert!(matches!(
                store.register_password("legacy@example.com", &auth_hash, None),
                Err(AccountError::Conflict(_))
            ));
            // Short auth_hash is rejected with BadRequest.
            assert!(matches!(
                store.register_password("new@example.com", "short", None),
                Err(AccountError::BadRequest(_))
            ));

            let (token, user) = store
                .register_password("  New@Example.com ", &auth_hash, Some("Laptop"))
                .unwrap();
            assert_eq!(user.email, "new@example.com");
            assert!(user.password_salt.is_some());
            assert!(user.password_hash.is_some());
            token
        };

        // Raw auth_hash and session token must not appear in accounts.json.
        let raw = fs::read_to_string(dir.join("accounts.json")).unwrap();
        assert!(!raw.contains(&auth_hash));
        assert!(!raw.contains(&token));

        // Reopen from disk and verify password login works.
        {
            let mut store = AccountStore::open(&dir).unwrap();
            let (_t2, user) = store
                .login_password("new@example.com", &auth_hash, Some("Phone"))
                .unwrap();
            assert_eq!(user.email, "new@example.com");
            assert!(matches!(
                store.login_password("new@example.com", &"b".repeat(64), None),
                Err(AccountError::Unauthorized(_))
            ));
        }

        let _ = fs::remove_dir_all(&dir);
    }
}

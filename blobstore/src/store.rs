use std::collections::BTreeMap;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::sha256::{ct_eq, generate_id, generate_write_token, sha256_hex};

/// Maximum ciphertext payload size per blob (512 KiB).
pub const MAX_BLOB_BYTES: usize = 512 * 1024;
/// Maximum IV length in bytes.
pub const MAX_IV_BYTES: usize = 1024;
/// Default fixed-capacity chunk file size (4 MiB).
pub const DEFAULT_CHUNK_MAX_BYTES: u64 = 4 * 1024 * 1024;
/// Default TTL in days when omitted.
pub const DEFAULT_TTL_DAYS: u64 = 90;
/// Maximum allowed TTL in days.
pub const MAX_TTL_DAYS: u64 = 365;
const SECONDS_PER_DAY: u64 = 86_400;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BlobMeta {
    pub chunk_file: String,
    pub offset: u64,
    pub len: u64,
    pub iv: String,
    pub revision: u64,
    pub token_sha256: String,
    pub updated_at: u64,
    pub expires_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CreatedBlob {
    pub id: String,
    pub write_token: String,
    pub revision: u64,
    pub updated_at: u64,
    pub expires_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ReadBlob {
    pub id: String,
    pub ciphertext: String,
    pub iv: String,
    pub revision: u64,
    pub updated_at: u64,
    pub expires_at: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UpdatedBlob {
    pub id: String,
    pub revision: u64,
    pub updated_at: u64,
    pub expires_at: u64,
}

#[derive(Debug)]
pub enum StoreError {
    InvalidId,
    BadRequest(&'static str),
    PayloadTooLarge,
    NotFound,
    Forbidden,
    PreconditionFailed,
    Io(io::Error),
}

impl From<io::Error> for StoreError {
    fn from(err: io::Error) -> Self {
        StoreError::Io(err)
    }
}

pub fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Validates blob IDs strictly against `[A-Za-z0-9_-]{16,64}`.
pub fn is_valid_id(id: &str) -> bool {
    let len = id.len();
    (16..=64).contains(&len)
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

fn validate_payload(ciphertext: &str, iv: &str, ttl_days: u64) -> Result<(), StoreError> {
    if ciphertext.is_empty() {
        return Err(StoreError::BadRequest("ciphertext must be a non-empty string"));
    }
    if ciphertext.len() > MAX_BLOB_BYTES {
        return Err(StoreError::PayloadTooLarge);
    }
    if iv.is_empty() || iv.len() > MAX_IV_BYTES {
        return Err(StoreError::BadRequest("iv must be a non-empty string"));
    }
    if ttl_days > MAX_TTL_DAYS {
        return Err(StoreError::BadRequest("ttl_days must be between 0 and 365"));
    }
    Ok(())
}

fn compute_expires_at(now: u64, ttl_days: u64) -> u64 {
    if ttl_days == 0 {
        0
    } else {
        now.saturating_add(ttl_days.saturating_mul(SECONDS_PER_DAY))
    }
}

fn is_expired(meta: &BlobMeta, now: u64) -> bool {
    meta.expires_at > 0 && now > meta.expires_at
}

fn chunk_filename(index: u64) -> String {
    format!("chunk-{:06}.bin", index)
}

fn parse_chunk_index(name: &str) -> Option<u64> {
    let rest = name.strip_prefix("chunk-")?.strip_suffix(".bin")?;
    rest.parse::<u64>().ok()
}

pub struct ChunkStore {
    root_dir: PathBuf,
    chunks_dir: PathBuf,
    meta_path: PathBuf,
    max_chunk_bytes: u64,
    active_chunk_index: u64,
    active_chunk_len: u64,
    index: BTreeMap<String, BlobMeta>,
}

impl ChunkStore {
    pub fn open(root_dir: impl AsRef<Path>) -> io::Result<Self> {
        Self::open_with_chunk_limit(root_dir, DEFAULT_CHUNK_MAX_BYTES)
    }

    pub fn open_with_chunk_limit(
        root_dir: impl AsRef<Path>,
        max_chunk_bytes: u64,
    ) -> io::Result<Self> {
        let root_dir = root_dir.as_ref().to_path_buf();
        let chunks_dir = root_dir.join("chunks");
        let meta_path = root_dir.join("meta.json");

        fs::create_dir_all(&chunks_dir)?;

        let mut index = if meta_path.exists() {
            let raw = fs::read_to_string(&meta_path)?;
            parse_meta_json(&raw).map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?
        } else {
            BTreeMap::new()
        };

        // Determine highest chunk file index on disk or in metadata.
        let mut highest_index: u64 = 1;
        for entry in fs::read_dir(&chunks_dir)? {
            let entry = entry?;
            if let Some(name) = entry.file_name().to_str() {
                if let Some(idx) = parse_chunk_index(name) {
                    if idx > highest_index {
                        highest_index = idx;
                    }
                }
            }
        }
        for meta in index.values() {
            if let Some(idx) = parse_chunk_index(&meta.chunk_file) {
                if idx > highest_index {
                    highest_index = idx;
                }
            }
        }

        let active_path = chunks_dir.join(chunk_filename(highest_index));
        let active_chunk_len = match fs::metadata(&active_path) {
            Ok(m) => m.len(),
            Err(e) if e.kind() == io::ErrorKind::NotFound => 0,
            Err(e) => return Err(e),
        };

        // Prune already-expired entries on startup.
        let now = now_unix_secs();
        let before = index.len();
        index.retain(|_, meta| !is_expired(meta, now));

        let store = Self {
            root_dir,
            chunks_dir,
            meta_path,
            max_chunk_bytes: max_chunk_bytes.max(1),
            active_chunk_index: highest_index,
            active_chunk_len,
            index,
        };

        if store.index.len() != before {
            store.persist_meta()?;
        }

        Ok(store)
    }

    pub fn create(
        &mut self,
        ciphertext: &str,
        iv: &str,
        ttl_days: Option<u64>,
    ) -> Result<CreatedBlob, StoreError> {
        self.create_at(ciphertext, iv, ttl_days, now_unix_secs())
    }

    pub fn create_at(
        &mut self,
        ciphertext: &str,
        iv: &str,
        ttl_days: Option<u64>,
        now: u64,
    ) -> Result<CreatedBlob, StoreError> {
        let ttl = ttl_days.unwrap_or(DEFAULT_TTL_DAYS);
        validate_payload(ciphertext, iv, ttl)?;

        let id = loop {
            let candidate = generate_id()?;
            if !self.index.contains_key(&candidate) {
                break candidate;
            }
        };
        let write_token = generate_write_token()?;
        let token_sha256 = sha256_hex(write_token.as_bytes());
        let (chunk_file, offset, len) = self.append_to_chunk(ciphertext.as_bytes())?;
        let expires_at = compute_expires_at(now, ttl);

        let meta = BlobMeta {
            chunk_file,
            offset,
            len,
            iv: iv.to_string(),
            revision: 1,
            token_sha256,
            updated_at: now,
            expires_at,
        };
        self.index.insert(id.clone(), meta);
        self.persist_meta()?;

        Ok(CreatedBlob {
            id,
            write_token,
            revision: 1,
            updated_at: now,
            expires_at,
        })
    }

    pub fn get(&mut self, id: &str) -> Result<ReadBlob, StoreError> {
        self.get_at(id, now_unix_secs())
    }

    pub fn get_at(&mut self, id: &str, now: u64) -> Result<ReadBlob, StoreError> {
        if !is_valid_id(id) {
            return Err(StoreError::InvalidId);
        }

        let meta = match self.index.get(id) {
            Some(m) => m.clone(),
            None => return Err(StoreError::NotFound),
        };

        if is_expired(&meta, now) {
            self.index.remove(id);
            self.persist_meta()?;
            return Err(StoreError::NotFound);
        }

        let chunk_path = self.chunks_dir.join(&meta.chunk_file);
        let mut file = File::open(&chunk_path).map_err(|e| {
            if e.kind() == io::ErrorKind::NotFound {
                StoreError::NotFound
            } else {
                StoreError::Io(e)
            }
        })?;
        file.seek(SeekFrom::Start(meta.offset))?;
        let mut buf = vec![0u8; meta.len as usize];
        file.read_exact(&mut buf)?;
        let ciphertext = String::from_utf8(buf)
            .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;

        Ok(ReadBlob {
            id: id.to_string(),
            ciphertext,
            iv: meta.iv,
            revision: meta.revision,
            updated_at: meta.updated_at,
            expires_at: meta.expires_at,
        })
    }

    pub fn update(
        &mut self,
        id: &str,
        write_token: &str,
        expected_revision: u64,
        ciphertext: &str,
        iv: &str,
        ttl_days: Option<u64>,
    ) -> Result<UpdatedBlob, StoreError> {
        self.update_at(
            id,
            write_token,
            expected_revision,
            ciphertext,
            iv,
            ttl_days,
            now_unix_secs(),
        )
    }

    #[allow(clippy::too_many_arguments)]
    pub fn update_at(
        &mut self,
        id: &str,
        write_token: &str,
        expected_revision: u64,
        ciphertext: &str,
        iv: &str,
        ttl_days: Option<u64>,
        now: u64,
    ) -> Result<UpdatedBlob, StoreError> {
        if !is_valid_id(id) {
            return Err(StoreError::InvalidId);
        }
        let ttl = ttl_days.unwrap_or(DEFAULT_TTL_DAYS);
        validate_payload(ciphertext, iv, ttl)?;

        let existing = match self.index.get(id) {
            Some(m) => m.clone(),
            None => return Err(StoreError::NotFound),
        };

        if is_expired(&existing, now) {
            self.index.remove(id);
            self.persist_meta()?;
            return Err(StoreError::NotFound);
        }

        let provided_hash = sha256_hex(write_token.as_bytes());
        if !ct_eq(provided_hash.as_bytes(), existing.token_sha256.as_bytes()) {
            return Err(StoreError::Forbidden);
        }

        if existing.revision != expected_revision {
            return Err(StoreError::PreconditionFailed);
        }

        let (chunk_file, offset, len) = self.append_to_chunk(ciphertext.as_bytes())?;
        let new_revision = existing.revision.saturating_add(1);
        let expires_at = compute_expires_at(now, ttl);

        let updated = BlobMeta {
            chunk_file,
            offset,
            len,
            iv: iv.to_string(),
            revision: new_revision,
            token_sha256: existing.token_sha256,
            updated_at: now,
            expires_at,
        };
        self.index.insert(id.to_string(), updated);
        self.persist_meta()?;

        Ok(UpdatedBlob {
            id: id.to_string(),
            revision: new_revision,
            updated_at: now,
            expires_at,
        })
    }

    pub fn delete(&mut self, id: &str, write_token: &str) -> Result<(), StoreError> {
        self.delete_at(id, write_token, now_unix_secs())
    }

    pub fn delete_at(&mut self, id: &str, write_token: &str, now: u64) -> Result<(), StoreError> {
        if !is_valid_id(id) {
            return Err(StoreError::InvalidId);
        }

        let existing = match self.index.get(id) {
            Some(m) => m.clone(),
            None => return Err(StoreError::NotFound),
        };

        if is_expired(&existing, now) {
            self.index.remove(id);
            self.persist_meta()?;
            return Err(StoreError::NotFound);
        }

        let provided_hash = sha256_hex(write_token.as_bytes());
        if !ct_eq(provided_hash.as_bytes(), existing.token_sha256.as_bytes()) {
            return Err(StoreError::Forbidden);
        }

        self.index.remove(id);
        self.persist_meta()?;
        Ok(())
    }

    /// Returns the current revision of a non-expired blob without reading its ciphertext.
    pub fn get_revision(&mut self, id: &str) -> Option<u64> {
        if !is_valid_id(id) {
            return None;
        }
        let now = now_unix_secs();
        let meta = self.index.get(id)?;
        if is_expired(meta, now) {
            self.index.remove(id);
            let _ = self.persist_meta();
            return None;
        }
        Some(meta.revision)
    }

    /// Updates a blob without checking a write token (for authenticated internal stores such as vaults).
    pub fn update_internal(
        &mut self,
        id: &str,
        expected_revision: u64,
        ciphertext: &str,
        iv: &str,
        ttl_days: Option<u64>,
    ) -> Result<UpdatedBlob, StoreError> {
        if !is_valid_id(id) {
            return Err(StoreError::InvalidId);
        }
        let now = now_unix_secs();
        let ttl = ttl_days.unwrap_or(DEFAULT_TTL_DAYS);
        validate_payload(ciphertext, iv, ttl)?;

        let existing = match self.index.get(id) {
            Some(m) => m.clone(),
            None => return Err(StoreError::NotFound),
        };

        if is_expired(&existing, now) {
            self.index.remove(id);
            self.persist_meta()?;
            return Err(StoreError::NotFound);
        }

        if existing.revision != expected_revision {
            return Err(StoreError::PreconditionFailed);
        }

        let (chunk_file, offset, len) = self.append_to_chunk(ciphertext.as_bytes())?;
        let new_revision = existing.revision.saturating_add(1);
        let expires_at = compute_expires_at(now, ttl);

        let updated = BlobMeta {
            chunk_file,
            offset,
            len,
            iv: iv.to_string(),
            revision: new_revision,
            token_sha256: existing.token_sha256,
            updated_at: now,
            expires_at,
        };
        self.index.insert(id.to_string(), updated);
        self.persist_meta()?;

        Ok(UpdatedBlob {
            id: id.to_string(),
            revision: new_revision,
            updated_at: now,
            expires_at,
        })
    }

    /// Deletes a blob without checking a write token (for authenticated internal stores such as vaults).
    pub fn delete_internal(&mut self, id: &str) -> Result<(), StoreError> {
        if !is_valid_id(id) {
            return Err(StoreError::InvalidId);
        }
        if self.index.remove(id).is_none() {
            return Err(StoreError::NotFound);
        }
        self.persist_meta()?;
        Ok(())
    }

    fn append_to_chunk(&mut self, data: &[u8]) -> io::Result<(String, u64, u64)> {
        let len = data.len() as u64;
        if self.active_chunk_len > 0 && self.active_chunk_len + len > self.max_chunk_bytes {
            self.active_chunk_index += 1;
            self.active_chunk_len = 0;
        }

        let name = chunk_filename(self.active_chunk_index);
        let path = self.chunks_dir.join(&name);
        let mut file = OpenOptions::new().create(true).append(true).open(&path)?;
        let offset = file.metadata()?.len();
        file.write_all(data)?;
        file.flush()?;
        self.active_chunk_len = offset + len;

        Ok((name, offset, len))
    }

    fn persist_meta(&self) -> io::Result<()> {
        let tmp_path = self.root_dir.join("meta.json.tmp");
        let serialized = serialize_meta_json(&self.index);
        {
            let mut f = File::create(&tmp_path)?;
            f.write_all(serialized.as_bytes())?;
            f.sync_all()?;
        }
        fs::rename(&tmp_path, &self.meta_path)?;
        Ok(())
    }
}

fn serialize_meta_json(index: &BTreeMap<String, BlobMeta>) -> String {
    let mut out = String::from("{");
    for (i, (id, meta)) in index.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push('"');
        out.push_str(&json::escape_str(id));
        out.push_str("\":{");
        out.push_str("\"chunk_file\":\"");
        out.push_str(&json::escape_str(&meta.chunk_file));
        out.push_str("\",\"offset\":");
        out.push_str(&meta.offset.to_string());
        out.push_str(",\"len\":");
        out.push_str(&meta.len.to_string());
        out.push_str(",\"iv\":\"");
        out.push_str(&json::escape_str(&meta.iv));
        out.push_str("\",\"revision\":");
        out.push_str(&meta.revision.to_string());
        out.push_str(",\"token_sha256\":\"");
        out.push_str(&json::escape_str(&meta.token_sha256));
        out.push_str("\",\"updated_at\":");
        out.push_str(&meta.updated_at.to_string());
        out.push_str(",\"expires_at\":");
        out.push_str(&meta.expires_at.to_string());
        out.push('}');
    }
    out.push('}');
    out
}

fn parse_meta_json(raw: &str) -> Result<BTreeMap<String, BlobMeta>, String> {
    let root = json::parse(raw)?;
    let obj = root
        .as_object()
        .ok_or_else(|| "meta.json root must be an object".to_string())?;
    let mut index = BTreeMap::new();
    for (id, val) in obj {
        let m = val
            .as_object()
            .ok_or_else(|| format!("entry for {} must be an object", id))?;
        let chunk_file = m
            .get("chunk_file")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "missing chunk_file".to_string())?
            .to_string();
        let offset = m
            .get("offset")
            .and_then(|v| v.as_u64())
            .ok_or_else(|| "missing offset".to_string())?;
        let len = m
            .get("len")
            .and_then(|v| v.as_u64())
            .ok_or_else(|| "missing len".to_string())?;
        let iv = m
            .get("iv")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "missing iv".to_string())?
            .to_string();
        let revision = m
            .get("revision")
            .and_then(|v| v.as_u64())
            .ok_or_else(|| "missing revision".to_string())?;
        let token_sha256 = m
            .get("token_sha256")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "missing token_sha256".to_string())?
            .to_string();
        let updated_at = m
            .get("updated_at")
            .and_then(|v| v.as_u64())
            .ok_or_else(|| "missing updated_at".to_string())?;
        let expires_at = m
            .get("expires_at")
            .and_then(|v| v.as_u64())
            .ok_or_else(|| "missing expires_at".to_string())?;
        index.insert(
            id.clone(),
            BlobMeta {
                chunk_file,
                offset,
                len,
                iv,
                revision,
                token_sha256,
                updated_at,
                expires_at,
            },
        );
    }
    Ok(index)
}

/// Minimal zero-dependency RFC 8259 JSON parser and string escaper.
pub(crate) mod json {
    use std::collections::BTreeMap;

    #[derive(Debug, Clone, PartialEq)]
    pub enum Value {
        Null,
        Bool(bool),
        Int(i64),
        Uint(u64),
        String(String),
        Array(Vec<Value>),
        Object(BTreeMap<String, Value>),
    }

    impl Value {
        pub fn as_object(&self) -> Option<&BTreeMap<String, Value>> {
            match self {
                Value::Object(m) => Some(m),
                _ => None,
            }
        }

        pub fn as_str(&self) -> Option<&str> {
            match self {
                Value::String(s) => Some(s.as_str()),
                _ => None,
            }
        }

        pub fn as_u64(&self) -> Option<u64> {
            match self {
                Value::Uint(n) => Some(*n),
                Value::Int(n) if *n >= 0 => Some(*n as u64),
                _ => None,
            }
        }

        #[cfg(test)]
        pub fn as_bool(&self) -> Option<bool> {
            match self {
                Value::Bool(b) => Some(*b),
                _ => None,
            }
        }

        #[cfg(test)]
        pub fn as_array(&self) -> Option<&[Value]> {
            match self {
                Value::Array(a) => Some(a.as_slice()),
                _ => None,
            }
        }
    }

    pub fn escape_str(s: &str) -> String {
        let mut out = String::with_capacity(s.len());
        for c in s.chars() {
            match c {
                '"' => out.push_str("\\\""),
                '\\' => out.push_str("\\\\"),
                '\x08' => out.push_str("\\b"),
                '\x0c' => out.push_str("\\f"),
                '\n' => out.push_str("\\n"),
                '\r' => out.push_str("\\r"),
                '\t' => out.push_str("\\t"),
                c if (c as u32) < 0x20 => {
                    out.push_str(&format!("\\u{:04x}", c as u32));
                }
                c => out.push(c),
            }
        }
        out
    }

    pub fn parse(input: &str) -> Result<Value, String> {
        let mut p = Parser {
            bytes: input.as_bytes(),
            pos: 0,
        };
        let v = p.parse_value(0)?;
        p.skip_ws();
        if p.pos != p.bytes.len() {
            return Err("trailing characters after JSON value".to_string());
        }
        Ok(v)
    }

    struct Parser<'a> {
        bytes: &'a [u8],
        pos: usize,
    }

    impl<'a> Parser<'a> {
        fn skip_ws(&mut self) {
            while self.pos < self.bytes.len() {
                match self.bytes[self.pos] {
                    b' ' | b'\n' | b'\r' | b'\t' => self.pos += 1,
                    _ => break,
                }
            }
        }

        fn peek(&self) -> Option<u8> {
            self.bytes.get(self.pos).copied()
        }

        fn parse_value(&mut self, depth: usize) -> Result<Value, String> {
            if depth > 32 {
                return Err("JSON nesting too deep".to_string());
            }
            self.skip_ws();
            match self.peek() {
                Some(b'{') => self.parse_object(depth + 1),
                Some(b'[') => self.parse_array(depth + 1),
                Some(b'"') => self.parse_string().map(Value::String),
                Some(b't') => self.parse_literal(b"true", Value::Bool(true)),
                Some(b'f') => self.parse_literal(b"false", Value::Bool(false)),
                Some(b'n') => self.parse_literal(b"null", Value::Null),
                Some(b'-') | Some(b'0'..=b'9') => self.parse_number(),
                Some(_) => Err("unexpected token in JSON".to_string()),
                None => Err("unexpected end of JSON".to_string()),
            }
        }

        fn parse_literal(&mut self, lit: &[u8], val: Value) -> Result<Value, String> {
            if self.bytes[self.pos..].starts_with(lit) {
                self.pos += lit.len();
                Ok(val)
            } else {
                Err("invalid JSON literal".to_string())
            }
        }

        fn parse_object(&mut self, depth: usize) -> Result<Value, String> {
            self.pos += 1; // '{'
            let mut map = BTreeMap::new();
            self.skip_ws();
            if self.peek() == Some(b'}') {
                self.pos += 1;
                return Ok(Value::Object(map));
            }
            loop {
                self.skip_ws();
                if self.peek() != Some(b'"') {
                    return Err("expected string key in JSON object".to_string());
                }
                let key = self.parse_string()?;
                self.skip_ws();
                if self.peek() != Some(b':') {
                    return Err("expected ':' in JSON object".to_string());
                }
                self.pos += 1;
                let val = self.parse_value(depth)?;
                map.insert(key, val);
                self.skip_ws();
                match self.peek() {
                    Some(b',') => self.pos += 1,
                    Some(b'}') => {
                        self.pos += 1;
                        return Ok(Value::Object(map));
                    }
                    _ => return Err("expected ',' or '}' in JSON object".to_string()),
                }
            }
        }

        fn parse_array(&mut self, depth: usize) -> Result<Value, String> {
            self.pos += 1; // '['
            let mut arr = Vec::new();
            self.skip_ws();
            if self.peek() == Some(b']') {
                self.pos += 1;
                return Ok(Value::Array(arr));
            }
            loop {
                arr.push(self.parse_value(depth)?);
                self.skip_ws();
                match self.peek() {
                    Some(b',') => self.pos += 1,
                    Some(b']') => {
                        self.pos += 1;
                        return Ok(Value::Array(arr));
                    }
                    _ => return Err("expected ',' or ']' in JSON array".to_string()),
                }
            }
        }

        fn parse_string(&mut self) -> Result<String, String> {
            self.pos += 1; // '"'
            let mut out = String::new();
            while self.pos < self.bytes.len() {
                let b = self.bytes[self.pos];
                if b == b'"' {
                    self.pos += 1;
                    return Ok(out);
                }
                if b == b'\\' {
                    self.pos += 1;
                    if self.pos >= self.bytes.len() {
                        return Err("unterminated escape sequence".to_string());
                    }
                    match self.bytes[self.pos] {
                        b'"' => {
                            out.push('"');
                            self.pos += 1;
                        }
                        b'\\' => {
                            out.push('\\');
                            self.pos += 1;
                        }
                        b'/' => {
                            out.push('/');
                            self.pos += 1;
                        }
                        b'b' => {
                            out.push('\x08');
                            self.pos += 1;
                        }
                        b'f' => {
                            out.push('\x0c');
                            self.pos += 1;
                        }
                        b'n' => {
                            out.push('\n');
                            self.pos += 1;
                        }
                        b'r' => {
                            out.push('\r');
                            self.pos += 1;
                        }
                        b't' => {
                            out.push('\t');
                            self.pos += 1;
                        }
                        b'u' => {
                            self.pos += 1;
                            if self.pos + 4 > self.bytes.len() {
                                return Err("invalid \\u escape".to_string());
                            }
                            let hex = std::str::from_utf8(&self.bytes[self.pos..self.pos + 4])
                                .map_err(|_| "invalid utf8 in \\u escape".to_string())?;
                            let code = u16::from_str_radix(hex, 16)
                                .map_err(|_| "invalid hex in \\u escape".to_string())?;
                            self.pos += 4;
                            let ch = char::from_u32(code as u32)
                                .ok_or_else(|| "unsupported unicode surrogate".to_string())?;
                            out.push(ch);
                        }
                        _ => return Err("unknown escape sequence".to_string()),
                    }
                } else if b < 0x20 {
                    return Err("unescaped control character in JSON string".to_string());
                } else {
                    let rest = std::str::from_utf8(&self.bytes[self.pos..])
                        .map_err(|_| "invalid utf8 in JSON string".to_string())?;
                    let ch = rest.chars().next().unwrap();
                    out.push(ch);
                    self.pos += ch.len_utf8();
                }
            }
            Err("unterminated JSON string".to_string())
        }

        fn parse_number(&mut self) -> Result<Value, String> {
            let start = self.pos;
            if self.peek() == Some(b'-') {
                self.pos += 1;
            }
            let digits_start = self.pos;
            while let Some(b'0'..=b'9') = self.peek() {
                self.pos += 1;
            }
            if self.pos == digits_start {
                return Err("invalid JSON number".to_string());
            }
            // Reject floats/exponents for integer fields or reject malformed numbers.
            if matches!(self.peek(), Some(b'.') | Some(b'e') | Some(b'E')) {
                return Err("floating point numbers are not supported".to_string());
            }
            let slice = std::str::from_utf8(&self.bytes[start..self.pos])
                .map_err(|_| "invalid number".to_string())?;
            if slice.starts_with('-') {
                slice
                    .parse::<i64>()
                    .map(Value::Int)
                    .map_err(|_| "integer out of range".to_string())
            } else {
                slice
                    .parse::<u64>()
                    .map(Value::Uint)
                    .map_err(|_| "unsigned integer out of range".to_string())
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_store_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "eile-blobstore-test-{}-{}-{}",
            label,
            std::process::id(),
            generate_id().unwrap()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn crud_and_persistence_across_reload() {
        let dir = temp_store_dir("crud");
        let created = {
            let mut store = ChunkStore::open(&dir).unwrap();
            let c = store.create("ciphertext-v1", "iv-1", Some(30)).unwrap();
            assert_eq!(c.revision, 1);
            assert!(c.expires_at > c.updated_at);

            let r = store.get(&c.id).unwrap();
            assert_eq!(r.ciphertext, "ciphertext-v1");
            assert_eq!(r.iv, "iv-1");
            assert_eq!(r.revision, 1);

            // Wrong token fails.
            assert!(matches!(
                store.update(&c.id, "wrong-token", 1, "c2", "iv-2", Some(30)),
                Err(StoreError::Forbidden)
            ));
            // Stale revision fails.
            assert!(matches!(
                store.update(&c.id, &c.write_token, 99, "c2", "iv-2", Some(30)),
                Err(StoreError::PreconditionFailed)
            ));

            let u = store
                .update(&c.id, &c.write_token, 1, "ciphertext-v2", "iv-2", Some(0))
                .unwrap();
            assert_eq!(u.revision, 2);
            assert_eq!(u.expires_at, 0);
            c
        };

        // Reload from disk and verify persistence.
        {
            let mut store = ChunkStore::open(&dir).unwrap();
            let r = store.get(&created.id).unwrap();
            assert_eq!(r.ciphertext, "ciphertext-v2");
            assert_eq!(r.iv, "iv-2");
            assert_eq!(r.revision, 2);
            assert_eq!(r.expires_at, 0);

            store.delete(&created.id, &created.write_token).unwrap();
            assert!(matches!(store.get(&created.id), Err(StoreError::NotFound)));
        }

        // Reload after delete -> still gone.
        {
            let mut store = ChunkStore::open(&dir).unwrap();
            assert!(matches!(store.get(&created.id), Err(StoreError::NotFound)));
        }

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn expiry_rejects_and_prunes() {
        let dir = temp_store_dir("expiry");
        let mut store = ChunkStore::open(&dir).unwrap();

        let created = store
            .create_at("secret-blob", "iv-exp", Some(1), 1_000)
            .unwrap();
        assert_eq!(created.expires_at, 1_000 + SECONDS_PER_DAY);

        // Readable right at expires_at.
        assert!(store.get_at(&created.id, created.expires_at).is_ok());

        // Rejected and pruned after expires_at.
        assert!(matches!(
            store.get_at(&created.id, created.expires_at + 1),
            Err(StoreError::NotFound)
        ));
        assert!(!store.index.contains_key(&created.id));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn chunk_rollover_and_size_limit() {
        let dir = temp_store_dir("rollover");
        let mut store = ChunkStore::open_with_chunk_limit(&dir, 32).unwrap();

        let a = store.create("aaaaaaaaaaaaaaaaaaaa", "iv1", Some(0)).unwrap();
        let b = store.create("bbbbbbbbbbbbbbbbbbbb", "iv2", Some(0)).unwrap();

        assert_eq!(store.index.get(&a.id).unwrap().chunk_file, "chunk-000001.bin");
        assert_eq!(store.index.get(&b.id).unwrap().chunk_file, "chunk-000002.bin");
        assert_eq!(store.get(&a.id).unwrap().ciphertext, "aaaaaaaaaaaaaaaaaaaa");
        assert_eq!(store.get(&b.id).unwrap().ciphertext, "bbbbbbbbbbbbbbbbbbbb");

        // Exceeding 512 KB fails with PayloadTooLarge.
        let huge = "x".repeat(MAX_BLOB_BYTES + 1);
        assert!(matches!(
            store.create(&huge, "iv3", Some(0)),
            Err(StoreError::PayloadTooLarge)
        ));

        let _ = fs::remove_dir_all(&dir);
    }
}

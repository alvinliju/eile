use std::collections::HashMap;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use crate::accounts::{AccountError, AccountStore, User, AUTH_CODE_TTL_SECS};
use crate::email::{self, ResendConfig};
use crate::store::json::{self, escape_str};
use crate::store::{ChunkStore, StoreError};

const MAX_HEADER_BYTES: usize = 16 * 1024;
const MAX_BODY_BYTES: usize = 768 * 1024;
const MAX_KDF_SALT_BYTES: usize = 1024;
const IO_TIMEOUT: Duration = Duration::from_secs(10);

pub const DEFAULT_CORS_ORIGINS: &[&str] = &[
    "https://alvinliju.github.io",
    "https://eileapp.github.io",
    "http://127.0.0.1:5173",
    "http://localhost:5173",
    "capacitor://localhost",
    "http://localhost",
];

pub fn default_cors_origins() -> Vec<String> {
    DEFAULT_CORS_ORIGINS.iter().map(|s| s.to_string()).collect()
}

pub fn parse_cors_origins(raw: Option<&str>) -> Vec<String> {
    match raw {
        Some(s) => {
            let origins: Vec<String> = s
                .split(',')
                .map(|part| part.trim().to_string())
                .filter(|part| !part.is_empty())
                .collect();
            if origins.is_empty() {
                default_cors_origins()
            } else {
                origins
            }
        }
        None => default_cors_origins(),
    }
}

#[derive(Clone)]
pub struct AppState {
    pub blob_store: Arc<Mutex<ChunkStore>>,
    pub vault_store: Arc<Mutex<ChunkStore>>,
    pub account_store: Arc<Mutex<AccountStore>>,
    pub is_production: bool,
    pub require_paid: bool,
    pub resend: Option<ResendConfig>,
    pub cors_origins: Vec<String>,
}

struct Request {
    method: String,
    path: String,
    headers: HashMap<String, String>,
    body: Vec<u8>,
}

struct Response {
    status: u16,
    reason: &'static str,
    etag: Option<String>,
    body: Option<String>,
    cors_origin: Option<String>,
    is_cors_preflight: bool,
}

impl Response {
    fn json(status: u16, reason: &'static str, body: String) -> Self {
        Self {
            status,
            reason,
            etag: None,
            body: Some(body),
            cors_origin: None,
            is_cors_preflight: false,
        }
    }

    fn json_with_etag(status: u16, reason: &'static str, etag: String, body: String) -> Self {
        Self {
            status,
            reason,
            etag: Some(etag),
            body: Some(body),
            cors_origin: None,
            is_cors_preflight: false,
        }
    }

    fn error(status: u16, reason: &'static str, msg: &str) -> Self {
        Self::json(
            status,
            reason,
            format!("{{\"error\":\"{}\"}}", escape_str(msg)),
        )
    }

    fn no_content() -> Self {
        Self {
            status: 204,
            reason: "No Content",
            etag: None,
            body: None,
            cors_origin: None,
            is_cors_preflight: false,
        }
    }

    fn cors_preflight(origin: String) -> Self {
        Self {
            status: 204,
            reason: "No Content",
            etag: None,
            body: None,
            cors_origin: Some(origin),
            is_cors_preflight: true,
        }
    }
}

pub fn serve(listener: TcpListener, state: AppState) -> io::Result<()> {
    for incoming in listener.incoming() {
        match incoming {
            Ok(stream) => {
                let state = state.clone();
                thread::spawn(move || {
                    let _ = handle_connection(stream, state);
                });
            }
            Err(err) => {
                eprintln!("accept error: {}", err);
            }
        }
    }
    Ok(())
}

fn match_cors_origin(headers: &HashMap<String, String>, allowed: &[String]) -> Option<String> {
    let origin = headers.get("origin")?.trim();
    if allowed.iter().any(|a| a == origin) {
        Some(origin.to_string())
    } else {
        None
    }
}

pub fn handle_connection(mut stream: TcpStream, state: AppState) -> io::Result<()> {
    let _ = stream.set_read_timeout(Some(IO_TIMEOUT));
    let _ = stream.set_write_timeout(Some(IO_TIMEOUT));

    let resp = match read_request(&stream) {
        Ok(req) => {
            let matched_origin = match_cors_origin(&req.headers, &state.cors_origins);
            if req.method == "OPTIONS" && req.path.starts_with("/api/v1/") {
                if let Some(origin) = matched_origin {
                    Response::cors_preflight(origin)
                } else if req.headers.contains_key("origin") {
                    Response::error(403, "Forbidden", "Origin not allowed")
                } else {
                    Response::error(405, "Method Not Allowed", "Method not allowed")
                }
            } else {
                let mut r = route_request(&req, &state);
                if let Some(origin) = matched_origin {
                    r.cors_origin = Some(origin);
                }
                r
            }
        }
        Err(ReadError::PayloadTooLarge) => {
            Response::error(413, "Payload Too Large", "Payload too large")
        }
        Err(ReadError::BadRequest(msg)) => Response::error(400, "Bad Request", msg),
        Err(ReadError::Io) => return Ok(()),
    };

    write_response(&mut stream, &resp)
}

enum ReadError {
    PayloadTooLarge,
    BadRequest(&'static str),
    Io,
}

fn read_request(stream: &TcpStream) -> Result<Request, ReadError> {
    let mut reader = BufReader::new(stream);
    let mut request_line = String::new();
    let n = reader.read_line(&mut request_line).map_err(|_| ReadError::Io)?;
    if n == 0 {
        return Err(ReadError::Io);
    }
    if request_line.len() > MAX_HEADER_BYTES {
        return Err(ReadError::BadRequest("Request line too long"));
    }

    let parts: Vec<&str> = request_line
        .trim_end_matches(&['\r', '\n'][..])
        .split_whitespace()
        .collect();
    if parts.len() != 3 || !parts[2].starts_with("HTTP/1.") {
        return Err(ReadError::BadRequest("Malformed HTTP request line"));
    }
    let method = parts[0].to_string();
    let path = parts[1].split('?').next().unwrap_or(parts[1]).to_string();

    let mut headers = HashMap::new();
    let mut total_header_bytes = request_line.len();
    loop {
        let mut line = String::new();
        let n = reader.read_line(&mut line).map_err(|_| ReadError::Io)?;
        if n == 0 {
            return Err(ReadError::BadRequest("Unexpected EOF in headers"));
        }
        total_header_bytes += n;
        if total_header_bytes > MAX_HEADER_BYTES {
            return Err(ReadError::BadRequest("Headers too large"));
        }
        let trimmed = line.trim_end_matches(&['\r', '\n'][..]);
        if trimmed.is_empty() {
            break;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
        } else {
            return Err(ReadError::BadRequest("Malformed header"));
        }
    }

    let content_length = match headers.get("content-length") {
        Some(v) => v
            .parse::<usize>()
            .map_err(|_| ReadError::BadRequest("Invalid Content-Length"))?,
        None => 0,
    };
    if content_length > MAX_BODY_BYTES {
        return Err(ReadError::PayloadTooLarge);
    }

    let mut body = vec![0u8; content_length];
    if content_length > 0 {
        reader.read_exact(&mut body).map_err(|_| ReadError::Io)?;
    }

    Ok(Request {
        method,
        path,
        headers,
        body,
    })
}

fn write_response(stream: &mut TcpStream, resp: &Response) -> io::Result<()> {
    let mut out = format!(
        "HTTP/1.1 {} {}\r\nCache-Control: no-store\r\nConnection: close\r\n",
        resp.status, resp.reason
    );
    if let Some(origin) = &resp.cors_origin {
        out.push_str(&format!("Access-Control-Allow-Origin: {}\r\n", origin));
        out.push_str("Access-Control-Expose-Headers: ETag\r\n");
        out.push_str("Vary: Origin\r\n");
        if resp.is_cors_preflight {
            out.push_str("Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS\r\n");
            out.push_str(
                "Access-Control-Allow-Headers: Content-Type, Authorization, If-Match, If-None-Match\r\n",
            );
            out.push_str("Access-Control-Max-Age: 86400\r\n");
        }
    }
    if let Some(etag) = &resp.etag {
        out.push_str(&format!("ETag: {}\r\n", etag));
    }
    match &resp.body {
        Some(body) => {
            out.push_str("Content-Type: application/json\r\n");
            out.push_str(&format!("Content-Length: {}\r\n\r\n", body.len()));
            out.push_str(body);
        }
        None => {
            out.push_str("Content-Length: 0\r\n\r\n");
        }
    }
    stream.write_all(out.as_bytes())?;
    stream.flush()
}

fn parse_bearer_token(headers: &HashMap<String, String>) -> Option<&str> {
    let val = headers.get("authorization")?;
    let token = val
        .strip_prefix("Bearer ")
        .or_else(|| val.strip_prefix("bearer "))?;
    let token = token.trim();
    if token.is_empty() {
        None
    } else {
        Some(token)
    }
}

fn parse_if_match(headers: &HashMap<String, String>) -> Result<u64, Response> {
    let raw = match headers.get("if-match") {
        Some(v) => v.trim(),
        None => {
            return Err(Response::error(
                428,
                "Precondition Required",
                "Missing If-Match header",
            ))
        }
    };
    let unquoted = raw
        .strip_prefix("W/")
        .unwrap_or(raw)
        .trim_matches('"')
        .trim();
    unquoted
        .parse::<u64>()
        .map_err(|_| Response::error(412, "Precondition Failed", "Revision mismatch"))
}

fn parse_json_object(body: &[u8]) -> Result<std::collections::BTreeMap<String, json::Value>, Response> {
    let text = std::str::from_utf8(body)
        .map_err(|_| Response::error(400, "Bad Request", "Request body must be valid UTF-8"))?;
    let val = json::parse(text)
        .map_err(|_| Response::error(400, "Bad Request", "Invalid JSON body"))?;
    match val {
        json::Value::Object(map) => Ok(map),
        _ => Err(Response::error(
            400,
            "Bad Request",
            "JSON body must be an object",
        )),
    }
}

struct BlobInput {
    ciphertext: String,
    iv: String,
    ttl_days: Option<u64>,
}

fn parse_blob_input(body: &[u8]) -> Result<BlobInput, Response> {
    let obj = parse_json_object(body)?;

    let ciphertext = obj
        .get("ciphertext")
        .and_then(|v| v.as_str())
        .ok_or_else(|| {
            Response::error(400, "Bad Request", "ciphertext must be a non-empty string")
        })?
        .to_string();
    let iv = obj
        .get("iv")
        .and_then(|v| v.as_str())
        .ok_or_else(|| Response::error(400, "Bad Request", "iv must be a non-empty string"))?
        .to_string();

    let ttl_days = match obj.get("ttl_days") {
        None | Some(json::Value::Null) => None,
        Some(v) => match v.as_u64() {
            Some(n) => Some(n),
            None => {
                return Err(Response::error(
                    400,
                    "Bad Request",
                    "ttl_days must be a non-negative integer",
                ))
            }
        },
    };

    Ok(BlobInput {
        ciphertext,
        iv,
        ttl_days,
    })
}

struct VaultInput {
    ciphertext: String,
    iv: String,
    kdf_salt: String,
}

fn parse_vault_input(body: &[u8]) -> Result<VaultInput, Response> {
    let obj = parse_json_object(body)?;

    let ciphertext = obj
        .get("ciphertext")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            Response::error(400, "Bad Request", "ciphertext must be a non-empty string")
        })?
        .to_string();
    let iv = obj
        .get("iv")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| Response::error(400, "Bad Request", "iv must be a non-empty string"))?
        .to_string();
    let kdf_salt = obj
        .get("kdf_salt")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty() && s.len() <= MAX_KDF_SALT_BYTES)
        .ok_or_else(|| {
            Response::error(400, "Bad Request", "kdf_salt must be a non-empty string")
        })?
        .to_string();

    Ok(VaultInput {
        ciphertext,
        iv,
        kdf_salt,
    })
}

fn map_store_err(err: StoreError) -> Response {
    match err {
        StoreError::InvalidId => Response::error(400, "Bad Request", "Invalid blob id"),
        StoreError::BadRequest(msg) => Response::error(400, "Bad Request", msg),
        StoreError::PayloadTooLarge => {
            Response::error(413, "Payload Too Large", "Payload exceeds 512 KB limit")
        }
        StoreError::NotFound => Response::error(404, "Not Found", "Not found"),
        StoreError::Forbidden => Response::error(403, "Forbidden", "Invalid write token"),
        StoreError::PreconditionFailed => {
            Response::error(412, "Precondition Failed", "Revision mismatch")
        }
        StoreError::Io(err) => {
            eprintln!("storage error: {}", err);
            Response::error(500, "Internal Server Error", "Internal storage error")
        }
    }
}

fn map_account_err(err: AccountError) -> Response {
    match err {
        AccountError::BadRequest(msg) => Response::error(400, "Bad Request", msg),
        AccountError::Unauthorized(msg) => Response::error(401, "Unauthorized", msg),
        AccountError::Conflict(msg) => Response::error(409, "Conflict", msg),
        AccountError::TooManyRequests(msg) => Response::error(429, "Too Many Requests", msg),
        AccountError::Io(err) => {
            eprintln!("account storage error: {}", err);
            Response::error(500, "Internal Server Error", "Internal storage error")
        }
    }
}

fn format_user_json(user: &User) -> String {
    format!(
        "{{\"id\":\"{}\",\"email\":\"{}\",\"plan\":\"{}\"}}",
        escape_str(&user.id),
        escape_str(&user.email),
        escape_str(&user.plan)
    )
}

fn route_request(req: &Request, state: &AppState) -> Response {
    // Public Partner blob endpoints (isolated from user vaults).
    if req.path == "/api/v1/blobs/health" {
        return match req.method.as_str() {
            "GET" => Response::json(200, "OK", "{\"ok\":true}".to_string()),
            _ => Response::error(405, "Method Not Allowed", "Method not allowed"),
        };
    }

    if req.path == "/api/v1/blobs" {
        return match req.method.as_str() {
            "POST" => handle_create(req, &state.blob_store),
            _ => Response::error(405, "Method Not Allowed", "Method not allowed"),
        };
    }

    if let Some(id) = req.path.strip_prefix("/api/v1/blobs/") {
        if id.is_empty() || id.contains('/') {
            return Response::error(404, "Not Found", "Not found");
        }
        return match req.method.as_str() {
            "GET" => handle_get(id, req, &state.blob_store),
            "PUT" => handle_put(id, req, &state.blob_store),
            "DELETE" => handle_delete(id, req, &state.blob_store),
            _ => Response::error(405, "Method Not Allowed", "Method not allowed"),
        };
    }

    // Account & auth endpoints.
    match req.path.as_str() {
        "/api/v1/auth/register" => match req.method.as_str() {
            "POST" => handle_register(req, state),
            _ => Response::error(405, "Method Not Allowed", "Method not allowed"),
        },
        "/api/v1/auth/login" => match req.method.as_str() {
            "POST" => handle_login(req, state),
            _ => Response::error(405, "Method Not Allowed", "Method not allowed"),
        },
        "/api/v1/auth/request-code" => match req.method.as_str() {
            "POST" => handle_request_code(req, state),
            _ => Response::error(405, "Method Not Allowed", "Method not allowed"),
        },
        "/api/v1/auth/verify-code" => match req.method.as_str() {
            "POST" => handle_verify_code(req, state),
            _ => Response::error(405, "Method Not Allowed", "Method not allowed"),
        },
        "/api/v1/auth/me" => match req.method.as_str() {
            "GET" => handle_auth_me(req, state),
            _ => Response::error(405, "Method Not Allowed", "Method not allowed"),
        },
        "/api/v1/auth/logout" => match req.method.as_str() {
            "POST" => handle_logout(req, state),
            _ => Response::error(405, "Method Not Allowed", "Method not allowed"),
        },
        "/api/v1/account" => match req.method.as_str() {
            "DELETE" => handle_delete_account(req, state),
            _ => Response::error(405, "Method Not Allowed", "Method not allowed"),
        },
        "/api/v1/vault" => match req.method.as_str() {
            "GET" => handle_get_vault(req, state),
            "PUT" => handle_put_vault(req, state),
            _ => Response::error(405, "Method Not Allowed", "Method not allowed"),
        },
        _ => Response::error(404, "Not Found", "Not found"),
    }
}

fn handle_create(req: &Request, store: &Arc<Mutex<ChunkStore>>) -> Response {
    let input = match parse_blob_input(&req.body) {
        Ok(i) => i,
        Err(resp) => return resp,
    };

    let mut guard = match store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Storage lock poisoned");
        }
    };

    match guard.create(&input.ciphertext, &input.iv, input.ttl_days) {
        Ok(c) => {
            let body = format!(
                "{{\"id\":\"{}\",\"write_token\":\"{}\",\"revision\":{},\"updated_at\":{},\"expires_at\":{}}}",
                escape_str(&c.id),
                escape_str(&c.write_token),
                c.revision,
                c.updated_at,
                c.expires_at
            );
            Response::json_with_etag(201, "Created", format!("\"{}\"", c.revision), body)
        }
        Err(e) => map_store_err(e),
    }
}

fn handle_get(id: &str, req: &Request, store: &Arc<Mutex<ChunkStore>>) -> Response {
    let mut guard = match store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Storage lock poisoned");
        }
    };

    match guard.get(id) {
        Ok(b) => {
            let etag = format!("\"{}\"", b.revision);
            if let Some(inm) = req.headers.get("if-none-match") {
                let client_rev = inm
                    .trim()
                    .strip_prefix("W/")
                    .unwrap_or(inm.trim())
                    .trim_matches('"')
                    .trim();
                if client_rev == b.revision.to_string() {
                    return Response {
                        status: 304,
                        reason: "Not Modified",
                        etag: Some(etag),
                        body: None,
                        cors_origin: None,
                        is_cors_preflight: false,
                    };
                }
            }
            let body = format!(
                "{{\"id\":\"{}\",\"ciphertext\":\"{}\",\"iv\":\"{}\",\"revision\":{},\"updated_at\":{},\"expires_at\":{}}}",
                escape_str(&b.id),
                escape_str(&b.ciphertext),
                escape_str(&b.iv),
                b.revision,
                b.updated_at,
                b.expires_at
            );
            Response::json_with_etag(200, "OK", etag, body)
        }
        Err(e) => map_store_err(e),
    }
}

fn handle_put(id: &str, req: &Request, store: &Arc<Mutex<ChunkStore>>) -> Response {
    let token = match parse_bearer_token(&req.headers) {
        Some(t) => t,
        None => {
            return Response::error(401, "Unauthorized", "Missing authorization");
        }
    };

    let expected_revision = match parse_if_match(&req.headers) {
        Ok(r) => r,
        Err(resp) => return resp,
    };

    let input = match parse_blob_input(&req.body) {
        Ok(i) => i,
        Err(resp) => return resp,
    };

    let mut guard = match store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Storage lock poisoned");
        }
    };

    match guard.update(
        id,
        token,
        expected_revision,
        &input.ciphertext,
        &input.iv,
        input.ttl_days,
    ) {
        Ok(u) => {
            let body = format!(
                "{{\"id\":\"{}\",\"revision\":{},\"updated_at\":{},\"expires_at\":{}}}",
                escape_str(&u.id),
                u.revision,
                u.updated_at,
                u.expires_at
            );
            Response::json_with_etag(200, "OK", format!("\"{}\"", u.revision), body)
        }
        Err(e) => map_store_err(e),
    }
}

fn handle_delete(id: &str, req: &Request, store: &Arc<Mutex<ChunkStore>>) -> Response {
    let token = match parse_bearer_token(&req.headers) {
        Some(t) => t,
        None => {
            return Response::error(401, "Unauthorized", "Missing authorization");
        }
    };

    let mut guard = match store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Storage lock poisoned");
        }
    };

    match guard.delete(id, token) {
        Ok(()) => Response::no_content(),
        Err(e) => map_store_err(e),
    }
}

fn handle_register(req: &Request, state: &AppState) -> Response {
    let obj = match parse_json_object(&req.body) {
        Ok(o) => o,
        Err(resp) => return resp,
    };
    let email = match obj.get("email").and_then(|v| v.as_str()) {
        Some(e) => e,
        None => return Response::error(400, "Bad Request", "email must be a string"),
    };
    let auth_hash = match obj.get("auth_hash").and_then(|v| v.as_str()) {
        Some(h) => h,
        None => return Response::error(400, "Bad Request", "auth_hash must be a string"),
    };
    let device_label = match obj.get("device_label") {
        None | Some(json::Value::Null) => None,
        Some(v) => match v.as_str() {
            Some(s) => Some(s),
            None => {
                return Response::error(400, "Bad Request", "device_label must be a string");
            }
        },
    };

    let mut accounts = match state.account_store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Account lock poisoned");
        }
    };

    let (session_token, user) = match accounts.register_password(email, auth_hash, device_label) {
        Ok(res) => res,
        Err(e) => return map_account_err(e),
    };

    let body = format!(
        "{{\"session_token\":\"{}\",\"user\":{},\"has_vault\":false,\"vault_revision\":0}}",
        escape_str(&session_token),
        format_user_json(&user)
    );
    Response::json(201, "Created", body)
}

fn handle_login(req: &Request, state: &AppState) -> Response {
    let obj = match parse_json_object(&req.body) {
        Ok(o) => o,
        Err(resp) => return resp,
    };
    let email = match obj.get("email").and_then(|v| v.as_str()) {
        Some(e) => e,
        None => return Response::error(400, "Bad Request", "email must be a string"),
    };
    let auth_hash = match obj.get("auth_hash").and_then(|v| v.as_str()) {
        Some(h) => h,
        None => return Response::error(400, "Bad Request", "auth_hash must be a string"),
    };
    let device_label = match obj.get("device_label") {
        None | Some(json::Value::Null) => None,
        Some(v) => match v.as_str() {
            Some(s) => Some(s),
            None => {
                return Response::error(400, "Bad Request", "device_label must be a string");
            }
        },
    };

    let mut accounts = match state.account_store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Account lock poisoned");
        }
    };

    let (session_token, user) = match accounts.login_password(email, auth_hash, device_label) {
        Ok(res) => res,
        Err(e) => return map_account_err(e),
    };

    let mut vaults = match state.vault_store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Vault lock poisoned");
        }
    };

    let (has_vault, vault_revision) = match &user.vault_blob_id {
        Some(blob_id) => match vaults.get_revision(blob_id) {
            Some(rev) => (true, rev),
            None => (false, 0),
        },
        None => (false, 0),
    };

    let body = format!(
        "{{\"session_token\":\"{}\",\"user\":{},\"has_vault\":{},\"vault_revision\":{}}}",
        escape_str(&session_token),
        format_user_json(&user),
        has_vault,
        vault_revision
    );
    Response::json(200, "OK", body)
}

fn handle_request_code(req: &Request, state: &AppState) -> Response {
    let obj = match parse_json_object(&req.body) {
        Ok(o) => o,
        Err(resp) => return resp,
    };
    let email = match obj.get("email").and_then(|v| v.as_str()) {
        Some(e) => e,
        None => return Response::error(400, "Bad Request", "email must be a string"),
    };

    let (normalized, code) = {
        let mut accounts = match state.account_store.lock() {
            Ok(g) => g,
            Err(_) => {
                return Response::error(500, "Internal Server Error", "Account lock poisoned");
            }
        };
        match accounts.request_code(email) {
            Ok(pair) => pair,
            Err(e) => return map_account_err(e),
        }
    };

    if let Some(cfg) = &state.resend {
        if let Err(err) = email::send_login_code(cfg, &normalized, &code) {
            eprintln!(
                "[eile-auth] Failed to send login code email to {}: {}",
                normalized, err
            );
            if let Ok(mut accounts) = state.account_store.lock() {
                accounts.clear_pending_code(&normalized);
            }
            return Response::error(
                502,
                "Bad Gateway",
                "Could not send sign-in email. Please try again.",
            );
        }
    } else {
        eprintln!("[eile-auth] Login code for {}: {}", normalized, code);
    }

    let body = if state.is_production {
        format!("{{\"ok\":true,\"expires_in\":{}}}", AUTH_CODE_TTL_SECS)
    } else {
        format!(
            "{{\"ok\":true,\"expires_in\":{},\"dev_code\":\"{}\"}}",
            AUTH_CODE_TTL_SECS,
            escape_str(&code)
        )
    };
    Response::json(200, "OK", body)
}

fn handle_verify_code(req: &Request, state: &AppState) -> Response {
    let obj = match parse_json_object(&req.body) {
        Ok(o) => o,
        Err(resp) => return resp,
    };
    let email = match obj.get("email").and_then(|v| v.as_str()) {
        Some(e) => e,
        None => return Response::error(400, "Bad Request", "email must be a string"),
    };
    let code = match obj.get("code").and_then(|v| v.as_str()) {
        Some(c) => c,
        None => return Response::error(400, "Bad Request", "code must be a string"),
    };
    let device_label = match obj.get("device_label") {
        None | Some(json::Value::Null) => None,
        Some(v) => match v.as_str() {
            Some(s) => Some(s),
            None => {
                return Response::error(400, "Bad Request", "device_label must be a string");
            }
        },
    };

    let mut accounts = match state.account_store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Account lock poisoned");
        }
    };

    let (session_token, user) = match accounts.verify_code(email, code, device_label) {
        Ok(res) => res,
        Err(e) => return map_account_err(e),
    };

    let mut vaults = match state.vault_store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Vault lock poisoned");
        }
    };

    let (has_vault, vault_revision) = match &user.vault_blob_id {
        Some(blob_id) => match vaults.get_revision(blob_id) {
            Some(rev) => (true, rev),
            None => (false, 0),
        },
        None => (false, 0),
    };

    let body = format!(
        "{{\"session_token\":\"{}\",\"user\":{},\"has_vault\":{},\"vault_revision\":{}}}",
        escape_str(&session_token),
        format_user_json(&user),
        has_vault,
        vault_revision
    );
    Response::json(200, "OK", body)
}

fn handle_auth_me(req: &Request, state: &AppState) -> Response {
    let token = match parse_bearer_token(&req.headers) {
        Some(t) => t,
        None => return Response::error(401, "Unauthorized", "Missing authorization"),
    };

    let mut accounts = match state.account_store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Account lock poisoned");
        }
    };

    let user = match accounts.authenticate(token) {
        Ok(u) => u,
        Err(e) => return map_account_err(e),
    };
    let devices = accounts.list_devices(&user.id);

    let mut vaults = match state.vault_store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Vault lock poisoned");
        }
    };

    let (has_vault, vault_revision) = match &user.vault_blob_id {
        Some(blob_id) => match vaults.get_revision(blob_id) {
            Some(rev) => (true, rev),
            None => (false, 0),
        },
        None => (false, 0),
    };

    let mut devices_json = String::from("[");
    for (i, d) in devices.iter().enumerate() {
        if i > 0 {
            devices_json.push(',');
        }
        devices_json.push_str(&format!(
            "{{\"id\":\"{}\",\"device_label\":\"{}\",\"created_at\":{}}}",
            escape_str(&d.id),
            escape_str(&d.device_label),
            d.created_at
        ));
    }
    devices_json.push(']');

    let body = format!(
        "{{\"user\":{},\"has_vault\":{},\"vault_revision\":{},\"devices\":{}}}",
        format_user_json(&user),
        has_vault,
        vault_revision,
        devices_json
    );
    Response::json(200, "OK", body)
}

fn handle_logout(req: &Request, state: &AppState) -> Response {
    let token = match parse_bearer_token(&req.headers) {
        Some(t) => t,
        None => return Response::error(401, "Unauthorized", "Missing authorization"),
    };

    let mut accounts = match state.account_store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Account lock poisoned");
        }
    };

    match accounts.logout(token) {
        Ok(()) => Response::no_content(),
        Err(e) => map_account_err(e),
    }
}

fn handle_delete_account(req: &Request, state: &AppState) -> Response {
    let token = match parse_bearer_token(&req.headers) {
        Some(t) => t,
        None => return Response::error(401, "Unauthorized", "Missing authorization"),
    };

    let mut accounts = match state.account_store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Account lock poisoned");
        }
    };

    let user = match accounts.authenticate(token) {
        Ok(u) => u,
        Err(e) => return map_account_err(e),
    };

    let vault_blob_id = match accounts.delete_user(&user.id) {
        Ok(id) => id,
        Err(e) => return map_account_err(e),
    };

    if let Some(blob_id) = vault_blob_id {
        let mut vaults = match state.vault_store.lock() {
            Ok(g) => g,
            Err(_) => {
                return Response::error(500, "Internal Server Error", "Vault lock poisoned");
            }
        };
        if let Err(e) = vaults.delete_internal(&blob_id) {
            if !matches!(e, StoreError::NotFound) {
                return map_store_err(e);
            }
        }
    }

    Response::no_content()
}

fn handle_get_vault(req: &Request, state: &AppState) -> Response {
    let token = match parse_bearer_token(&req.headers) {
        Some(t) => t,
        None => return Response::error(401, "Unauthorized", "Missing authorization"),
    };

    let mut accounts = match state.account_store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Account lock poisoned");
        }
    };

    let user = match accounts.authenticate(token) {
        Ok(u) => u,
        Err(e) => return map_account_err(e),
    };

    let Some(blob_id) = user.vault_blob_id.as_deref() else {
        return Response::error(404, "Not Found", "Vault not initialized");
    };

    let mut vaults = match state.vault_store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Vault lock poisoned");
        }
    };

    match vaults.get(blob_id) {
        Ok(b) => {
            let etag = format!("\"{}\"", b.revision);
            if let Some(inm) = req.headers.get("if-none-match") {
                let client_rev = inm
                    .trim()
                    .strip_prefix("W/")
                    .unwrap_or(inm.trim())
                    .trim_matches('"')
                    .trim();
                if client_rev == b.revision.to_string() {
                    return Response {
                        status: 304,
                        reason: "Not Modified",
                        etag: Some(etag),
                        body: None,
                        cors_origin: None,
                        is_cors_preflight: false,
                    };
                }
            }
            let kdf_salt = user.kdf_salt.as_deref().unwrap_or("");
            let body = format!(
                "{{\"ciphertext\":\"{}\",\"iv\":\"{}\",\"kdf_salt\":\"{}\",\"revision\":{},\"updated_at\":{}}}",
                escape_str(&b.ciphertext),
                escape_str(&b.iv),
                escape_str(kdf_salt),
                b.revision,
                b.updated_at
            );
            Response::json_with_etag(200, "OK", etag, body)
        }
        Err(e) => map_store_err(e),
    }
}

fn handle_put_vault(req: &Request, state: &AppState) -> Response {
    let token = match parse_bearer_token(&req.headers) {
        Some(t) => t,
        None => return Response::error(401, "Unauthorized", "Missing authorization"),
    };

    let expected_revision = match parse_if_match(&req.headers) {
        Ok(r) => r,
        Err(resp) => return resp,
    };

    let input = match parse_vault_input(&req.body) {
        Ok(i) => i,
        Err(resp) => return resp,
    };

    let mut accounts = match state.account_store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Account lock poisoned");
        }
    };

    let user = match accounts.authenticate(token) {
        Ok(u) => u,
        Err(e) => return map_account_err(e),
    };

    if state.require_paid && user.plan == "free" {
        return Response::error(402, "Payment Required", "Active subscription required");
    }

    let mut vaults = match state.vault_store.lock() {
        Ok(g) => g,
        Err(_) => {
            return Response::error(500, "Internal Server Error", "Vault lock poisoned");
        }
    };

    match user.vault_blob_id.as_deref() {
        None => {
            if expected_revision != 0 {
                return Response::error(412, "Precondition Failed", "Revision mismatch");
            }
            let created = match vaults.create(&input.ciphertext, &input.iv, Some(0)) {
                Ok(c) => c,
                Err(e) => return map_store_err(e),
            };
            if let Err(e) = accounts.set_user_vault(&user.id, created.id, input.kdf_salt) {
                return map_account_err(e);
            }
            let body = format!(
                "{{\"revision\":{},\"updated_at\":{}}}",
                created.revision, created.updated_at
            );
            Response::json_with_etag(200, "OK", format!("\"{}\"", created.revision), body)
        }
        Some(blob_id) => {
            let updated = match vaults.update_internal(
                blob_id,
                expected_revision,
                &input.ciphertext,
                &input.iv,
                Some(0),
            ) {
                Ok(u) => u,
                Err(e) => return map_store_err(e),
            };
            if let Err(e) = accounts.set_user_kdf_salt(&user.id, input.kdf_salt) {
                return map_account_err(e);
            }
            let body = format!(
                "{{\"revision\":{},\"updated_at\":{}}}",
                updated.revision, updated.updated_at
            );
            Response::json_with_etag(200, "OK", format!("\"{}\"", updated.revision), body)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sha256::generate_id;
    use std::fs;
    use std::net::SocketAddr;
    use std::path::PathBuf;

    fn start_test_server(
        label: &str,
        is_production: bool,
        require_paid: bool,
    ) -> (SocketAddr, AppState, PathBuf) {
        let dir = std::env::temp_dir().join(format!(
            "eile-blobstore-http-{}-{}-{}",
            label,
            std::process::id(),
            generate_id().unwrap()
        ));
        let blob_store = Arc::new(Mutex::new(ChunkStore::open(&dir).unwrap()));
        let vault_store = Arc::new(Mutex::new(ChunkStore::open(dir.join("vaults")).unwrap()));
        let account_store = Arc::new(Mutex::new(AccountStore::open(&dir).unwrap()));
        let state = AppState {
            blob_store,
            vault_store,
            account_store,
            is_production,
            require_paid,
            resend: None,
            cors_origins: default_cors_origins(),
        };
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let server_state = state.clone();
        thread::spawn(move || {
            let _ = serve(listener, server_state);
        });
        (addr, state, dir)
    }

    fn send_http(
        addr: SocketAddr,
        method: &str,
        path: &str,
        headers: &[(&str, &str)],
        body: Option<&str>,
    ) -> (u16, HashMap<String, String>, String) {
        let mut stream = TcpStream::connect(addr).unwrap();
        let body_bytes = body.unwrap_or("").as_bytes();
        let mut req = format!("{} {} HTTP/1.1\r\nHost: localhost\r\n", method, path);
        for (k, v) in headers {
            req.push_str(&format!("{}: {}\r\n", k, v));
        }
        if body.is_some() {
            req.push_str(&format!(
                "Content-Type: application/json\r\nContent-Length: {}\r\n",
                body_bytes.len()
            ));
        }
        req.push_str("\r\n");
        stream.write_all(req.as_bytes()).unwrap();
        if body.is_some() {
            stream.write_all(body_bytes).unwrap();
        }
        stream.flush().unwrap();

        let mut raw = String::new();
        stream.read_to_string(&mut raw).unwrap();
        let (head, resp_body) = raw.split_once("\r\n\r\n").unwrap();
        let mut lines = head.split("\r\n");
        let status_line = lines.next().unwrap();
        let status: u16 = status_line.split_whitespace().nth(1).unwrap().parse().unwrap();
        let mut resp_headers = HashMap::new();
        for line in lines {
            if let Some((k, v)) = line.split_once(':') {
                resp_headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
            }
        }
        (status, resp_headers, resp_body.to_string())
    }

    #[test]
    fn end_to_end_http_flow() {
        let (addr, _state, dir) = start_test_server("blobs", false, false);

        // 1. Health check
        let (status, headers, body) = send_http(addr, "GET", "/api/v1/blobs/health", &[], None);
        assert_eq!(status, 200);
        assert_eq!(headers.get("cache-control").map(String::as_str), Some("no-store"));
        assert_eq!(headers.get("content-type").map(String::as_str), Some("application/json"));
        assert_eq!(body, "{\"ok\":true}");

        // 2. POST create blob
        let (status, headers, body) = send_http(
            addr,
            "POST",
            "/api/v1/blobs",
            &[],
            Some(r#"{"ciphertext":"ZW5jcnlwdGVkLXYx","iv":"aXYx","ttl_days":90}"#),
        );
        assert_eq!(status, 201);
        assert_eq!(headers.get("etag").map(String::as_str), Some("\"1\""));
        let created = json::parse(&body).unwrap();
        let obj = created.as_object().unwrap();
        let id = obj.get("id").unwrap().as_str().unwrap().to_string();
        let token = obj.get("write_token").unwrap().as_str().unwrap().to_string();
        assert_eq!(id.len(), 22);
        assert_eq!(token.len(), 43);
        assert_eq!(obj.get("revision").unwrap().as_u64(), Some(1));

        let blob_path = format!("/api/v1/blobs/{}", id);
        let auth = format!("Bearer {}", token);

        // 3. GET blob
        let (status, headers, body) = send_http(addr, "GET", &blob_path, &[], None);
        assert_eq!(status, 200);
        assert_eq!(headers.get("etag").map(String::as_str), Some("\"1\""));
        let fetched = json::parse(&body).unwrap();
        assert_eq!(
            fetched.as_object().unwrap().get("ciphertext").unwrap().as_str(),
            Some("ZW5jcnlwdGVkLXYx")
        );
        assert_eq!(
            fetched.as_object().unwrap().get("iv").unwrap().as_str(),
            Some("aXYx")
        );

        // 4. PUT missing auth -> 401
        let (status, _, _) = send_http(
            addr,
            "PUT",
            &blob_path,
            &[("If-Match", "\"1\"")],
            Some(r#"{"ciphertext":"v2","iv":"iv2"}"#),
        );
        assert_eq!(status, 401);

        // 5. PUT missing If-Match -> 428
        let (status, _, _) = send_http(
            addr,
            "PUT",
            &blob_path,
            &[("Authorization", &auth)],
            Some(r#"{"ciphertext":"v2","iv":"iv2"}"#),
        );
        assert_eq!(status, 428);

        // 6. PUT wrong token -> 403
        let (status, _, _) = send_http(
            addr,
            "PUT",
            &blob_path,
            &[
                ("Authorization", "Bearer wrong-token"),
                ("If-Match", "\"1\""),
            ],
            Some(r#"{"ciphertext":"v2","iv":"iv2"}"#),
        );
        assert_eq!(status, 403);

        // 7. PUT stale revision -> 412
        let (status, _, _) = send_http(
            addr,
            "PUT",
            &blob_path,
            &[("Authorization", &auth), ("If-Match", "\"99\"")],
            Some(r#"{"ciphertext":"v2","iv":"iv2"}"#),
        );
        assert_eq!(status, 412);

        // 8. PUT valid update -> 200 with ETag "2"
        let (status, headers, body) = send_http(
            addr,
            "PUT",
            &blob_path,
            &[("Authorization", &auth), ("If-Match", "\"1\"")],
            Some(r#"{"ciphertext":"ZW5jcnlwdGVkLXYy","iv":"aXYy","ttl_days":0}"#),
        );
        assert_eq!(status, 200);
        assert_eq!(headers.get("etag").map(String::as_str), Some("\"2\""));
        let updated = json::parse(&body).unwrap();
        assert_eq!(
            updated.as_object().unwrap().get("revision").unwrap().as_u64(),
            Some(2)
        );
        assert_eq!(
            updated.as_object().unwrap().get("expires_at").unwrap().as_u64(),
            Some(0)
        );

        // 9. DELETE wrong token -> 403
        let (status, _, _) = send_http(
            addr,
            "DELETE",
            &blob_path,
            &[("Authorization", "Bearer wrong-token")],
            None,
        );
        assert_eq!(status, 403);

        // 10. DELETE valid token -> 204, then GET -> 404
        let (status, headers, body) = send_http(
            addr,
            "DELETE",
            &blob_path,
            &[("Authorization", &auth)],
            None,
        );
        assert_eq!(status, 204);
        assert_eq!(headers.get("cache-control").map(String::as_str), Some("no-store"));
        assert!(body.is_empty());

        let (status, _, body) = send_http(addr, "GET", &blob_path, &[], None);
        assert_eq!(status, 404);
        assert_eq!(body, "{\"error\":\"Not found\"}");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn auth_flow_logout_and_attempt_limit() {
        let (addr, state, dir) = start_test_server("auth", false, false);

        // Invalid email -> 400
        let (status, _, _) = send_http(
            addr,
            "POST",
            "/api/v1/auth/request-code",
            &[],
            Some(r#"{"email":"not-an-email"}"#),
        );
        assert_eq!(status, 400);

        // Request code -> 200 with dev_code
        let (status, _, body) = send_http(
            addr,
            "POST",
            "/api/v1/auth/request-code",
            &[],
            Some(r#"{"email":"  Alice@Example.COM "}"#),
        );
        assert_eq!(status, 200);
        let parsed = json::parse(&body).unwrap();
        let obj = parsed.as_object().unwrap();
        assert_eq!(obj.get("ok").and_then(|v| v.as_bool()), Some(true));
        assert_eq!(obj.get("expires_in").and_then(|v| v.as_u64()), Some(600));
        let code = obj.get("dev_code").unwrap().as_str().unwrap().to_string();
        assert_eq!(code.len(), 6);

        // Wrong code 5 times -> 401, then 6th attempt even with right code -> 429
        let wrong = if code == "000000" { "111111" } else { "000000" };
        let wrong_body = format!(r#"{{"email":"alice@example.com","code":"{}"}}"#, wrong);
        for _ in 0..5 {
            let (status, _, _) = send_http(
                addr,
                "POST",
                "/api/v1/auth/verify-code",
                &[],
                Some(&wrong_body),
            );
            assert_eq!(status, 401);
        }
        let right_body = format!(r#"{{"email":"alice@example.com","code":"{}"}}"#, code);
        let (status, _, _) = send_http(
            addr,
            "POST",
            "/api/v1/auth/verify-code",
            &[],
            Some(&right_body),
        );
        assert_eq!(status, 429);

        // Requesting another code within the 30s cooldown -> 429
        let (status, _, _) = send_http(
            addr,
            "POST",
            "/api/v1/auth/request-code",
            &[],
            Some(r#"{"email":"alice@example.com"}"#),
        );
        assert_eq!(status, 429);

        // Advance past cooldown, then request a new code and verify successfully
        {
            let mut accounts = state.account_store.lock().unwrap();
            accounts.backdate_code_sent_at("alice@example.com", crate::accounts::AUTH_CODE_COOLDOWN_SECS);
        }
        let (status, _, body) = send_http(
            addr,
            "POST",
            "/api/v1/auth/request-code",
            &[],
            Some(r#"{"email":"alice@example.com"}"#),
        );
        assert_eq!(status, 200);
        let code2 = json::parse(&body)
            .unwrap()
            .as_object()
            .unwrap()
            .get("dev_code")
            .unwrap()
            .as_str()
            .unwrap()
            .to_string();

        let verify_body = format!(
            r#"{{"email":"alice@example.com","code":"{}","device_label":"iPhone 15"}}"#,
            code2
        );
        let (status, _, body) = send_http(
            addr,
            "POST",
            "/api/v1/auth/verify-code",
            &[],
            Some(&verify_body),
        );
        assert_eq!(status, 200);
        let v = json::parse(&body).unwrap();
        let vobj = v.as_object().unwrap();
        let token = vobj.get("session_token").unwrap().as_str().unwrap().to_string();
        assert_eq!(vobj.get("has_vault").and_then(|v| v.as_bool()), Some(false));
        assert_eq!(vobj.get("vault_revision").and_then(|v| v.as_u64()), Some(0));
        let uobj = vobj.get("user").unwrap().as_object().unwrap();
        assert_eq!(uobj.get("email").and_then(|v| v.as_str()), Some("alice@example.com"));
        assert_eq!(uobj.get("plan").and_then(|v| v.as_str()), Some("beta"));

        let auth = format!("Bearer {}", token);

        // GET /api/v1/auth/me
        let (status, _, body) = send_http(
            addr,
            "GET",
            "/api/v1/auth/me",
            &[("Authorization", &auth)],
            None,
        );
        assert_eq!(status, 200);
        let me = json::parse(&body).unwrap();
        let me_obj = me.as_object().unwrap();
        assert_eq!(me_obj.get("has_vault").and_then(|v| v.as_bool()), Some(false));
        let devices = me_obj.get("devices").unwrap().as_array().unwrap();
        assert_eq!(devices.len(), 1);
        assert_eq!(
            devices[0].as_object().unwrap().get("device_label").and_then(|v| v.as_str()),
            Some("iPhone 15")
        );

        // POST /api/v1/auth/logout -> 204
        let (status, _, _) = send_http(
            addr,
            "POST",
            "/api/v1/auth/logout",
            &[("Authorization", &auth)],
            None,
        );
        assert_eq!(status, 204);

        // Subsequent /auth/me -> 401
        let (status, _, _) = send_http(
            addr,
            "GET",
            "/api/v1/auth/me",
            &[("Authorization", &auth)],
            None,
        );
        assert_eq!(status, 401);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn vault_sync_isolation_and_account_deletion() {
        let (addr, state, dir) = start_test_server("vault", false, false);

        // Login
        let (_, _, body) = send_http(
            addr,
            "POST",
            "/api/v1/auth/request-code",
            &[],
            Some(r#"{"email":"vault@example.com"}"#),
        );
        let code = json::parse(&body)
            .unwrap()
            .as_object()
            .unwrap()
            .get("dev_code")
            .unwrap()
            .as_str()
            .unwrap()
            .to_string();
        let (_, _, body) = send_http(
            addr,
            "POST",
            "/api/v1/auth/verify-code",
            &[],
            Some(&format!(r#"{{"email":"vault@example.com","code":"{}"}}"#, code)),
        );
        let token = json::parse(&body)
            .unwrap()
            .as_object()
            .unwrap()
            .get("session_token")
            .unwrap()
            .as_str()
            .unwrap()
            .to_string();
        let auth = format!("Bearer {}", token);

        // GET /api/v1/vault before init -> 404
        let (status, _, _) = send_http(
            addr,
            "GET",
            "/api/v1/vault",
            &[("Authorization", &auth)],
            None,
        );
        assert_eq!(status, 404);

        // PUT without If-Match -> 428
        let (status, _, _) = send_http(
            addr,
            "PUT",
            "/api/v1/vault",
            &[("Authorization", &auth)],
            Some(r#"{"ciphertext":"Y3Qx","iv":"aXYx","kdf_salt":"c2FsdDE="}"#),
        );
        assert_eq!(status, 428);

        // PUT before init with If-Match != "0" -> 412
        let (status, _, _) = send_http(
            addr,
            "PUT",
            "/api/v1/vault",
            &[("Authorization", &auth), ("If-Match", "\"1\"")],
            Some(r#"{"ciphertext":"Y3Qx","iv":"aXYx","kdf_salt":"c2FsdDE="}"#),
        );
        assert_eq!(status, 412);

        // PUT with If-Match: "0" -> 200 revision 1, ETag "1"
        let (status, headers, body) = send_http(
            addr,
            "PUT",
            "/api/v1/vault",
            &[("Authorization", &auth), ("If-Match", "\"0\"")],
            Some(r#"{"ciphertext":"Y3Qx","iv":"aXYx","kdf_salt":"c2FsdDE="}"#),
        );
        assert_eq!(status, 200);
        assert_eq!(headers.get("etag").map(String::as_str), Some("\"1\""));
        let put1 = json::parse(&body).unwrap();
        assert_eq!(put1.as_object().unwrap().get("revision").and_then(|v| v.as_u64()), Some(1));

        // GET /api/v1/vault returns ciphertext + iv + kdf_salt + ETag "1"
        let (status, headers, body) = send_http(
            addr,
            "GET",
            "/api/v1/vault",
            &[("Authorization", &auth)],
            None,
        );
        assert_eq!(status, 200);
        assert_eq!(headers.get("etag").map(String::as_str), Some("\"1\""));
        let got = json::parse(&body).unwrap();
        let got_obj = got.as_object().unwrap();
        assert_eq!(got_obj.get("ciphertext").and_then(|v| v.as_str()), Some("Y3Qx"));
        assert_eq!(got_obj.get("iv").and_then(|v| v.as_str()), Some("aXYx"));
        assert_eq!(got_obj.get("kdf_salt").and_then(|v| v.as_str()), Some("c2FsdDE="));
        assert_eq!(got_obj.get("revision").and_then(|v| v.as_u64()), Some(1));

        // GET with If-None-Match: "1" -> 304 Not Modified
        let (status, headers, body) = send_http(
            addr,
            "GET",
            "/api/v1/vault",
            &[("Authorization", &auth), ("If-None-Match", "\"1\"")],
            None,
        );
        assert_eq!(status, 304);
        assert_eq!(headers.get("etag").map(String::as_str), Some("\"1\""));
        assert!(body.is_empty());

        // Vault blob is NOT accessible via public GET /api/v1/blobs/{id}
        let vault_blob_id = {
            let mut accounts = state.account_store.lock().unwrap();
            accounts
                .authenticate(&token)
                .unwrap()
                .vault_blob_id
                .unwrap()
        };
        let (status, _, _) = send_http(
            addr,
            "GET",
            &format!("/api/v1/blobs/{}", vault_blob_id),
            &[],
            None,
        );
        assert_eq!(status, 404);

        // PUT with stale If-Match: "0" -> 412
        let (status, _, _) = send_http(
            addr,
            "PUT",
            "/api/v1/vault",
            &[("Authorization", &auth), ("If-Match", "\"0\"")],
            Some(r#"{"ciphertext":"Y3Qy","iv":"aXYy","kdf_salt":"c2FsdDI="}"#),
        );
        assert_eq!(status, 412);

        // PUT with If-Match: "1" -> 200 revision 2, ETag "2"
        let (status, headers, body) = send_http(
            addr,
            "PUT",
            "/api/v1/vault",
            &[("Authorization", &auth), ("If-Match", "\"1\"")],
            Some(r#"{"ciphertext":"Y3Qy","iv":"aXYy","kdf_salt":"c2FsdDI="}"#),
        );
        assert_eq!(status, 200);
        assert_eq!(headers.get("etag").map(String::as_str), Some("\"2\""));
        let put2 = json::parse(&body).unwrap();
        assert_eq!(put2.as_object().unwrap().get("revision").and_then(|v| v.as_u64()), Some(2));

        // DELETE /api/v1/account -> 204; removes user, sessions, and vault blob
        let (status, _, body) = send_http(
            addr,
            "DELETE",
            "/api/v1/account",
            &[("Authorization", &auth)],
            None,
        );
        assert_eq!(status, 204);
        assert!(body.is_empty());

        // Session is now invalid
        let (status, _, _) = send_http(
            addr,
            "GET",
            "/api/v1/auth/me",
            &[("Authorization", &auth)],
            None,
        );
        assert_eq!(status, 401);

        // Vault blob is deleted from vault_store
        {
            let mut vaults = state.vault_store.lock().unwrap();
            assert!(matches!(vaults.get(&vault_blob_id), Err(StoreError::NotFound)));
        }

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn require_paid_and_production_dev_code_suppression() {
        let (addr, state, dir) = start_test_server("paid-prod", true, true);

        // In production mode, dev_code is omitted from response
        let (status, _, body) = send_http(
            addr,
            "POST",
            "/api/v1/auth/request-code",
            &[],
            Some(r#"{"email":"free@example.com"}"#),
        );
        assert_eq!(status, 200);
        let parsed = json::parse(&body).unwrap();
        assert!(parsed.as_object().unwrap().get("dev_code").is_none());

        // Request via store directly to get a code for login, then downgrade user to "free"
        let code = {
            let mut accounts = state.account_store.lock().unwrap();
            accounts.backdate_code_sent_at("free@example.com", crate::accounts::AUTH_CODE_COOLDOWN_SECS);
            accounts.request_code("free@example.com").unwrap().1
        };
        let (status, _, body) = send_http(
            addr,
            "POST",
            "/api/v1/auth/verify-code",
            &[],
            Some(&format!(r#"{{"email":"free@example.com","code":"{}"}}"#, code)),
        );
        assert_eq!(status, 200);
        let parsed = json::parse(&body).unwrap();
        let obj = parsed.as_object().unwrap();
        let token = obj.get("session_token").unwrap().as_str().unwrap().to_string();
        let user_id = obj
            .get("user")
            .unwrap()
            .as_object()
            .unwrap()
            .get("id")
            .unwrap()
            .as_str()
            .unwrap()
            .to_string();

        {
            let mut accounts = state.account_store.lock().unwrap();
            accounts.set_user_plan(&user_id, "free").unwrap();
        }

        let auth = format!("Bearer {}", token);
        let (status, _, _) = send_http(
            addr,
            "PUT",
            "/api/v1/vault",
            &[("Authorization", &auth), ("If-Match", "\"0\"")],
            Some(r#"{"ciphertext":"Y3Qx","iv":"aXYx","kdf_salt":"c2FsdDE="}"#),
        );
        assert_eq!(status, 402);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn cors_preflight_and_response_headers() {
        let (addr, _state, dir) = start_test_server("cors", false, false);

        // Allowed origin: OPTIONS preflight -> 204 with all CORS headers
        let (status, headers, body) = send_http(
            addr,
            "OPTIONS",
            "/api/v1/auth/request-code",
            &[("Origin", "https://eileapp.github.io")],
            None,
        );
        assert_eq!(status, 204);
        assert!(body.is_empty());
        assert_eq!(
            headers.get("access-control-allow-origin").map(String::as_str),
            Some("https://eileapp.github.io")
        );
        assert_eq!(
            headers.get("access-control-allow-methods").map(String::as_str),
            Some("GET, POST, PUT, DELETE, OPTIONS")
        );
        assert_eq!(
            headers.get("access-control-allow-headers").map(String::as_str),
            Some("Content-Type, Authorization, If-Match, If-None-Match")
        );
        assert_eq!(
            headers.get("access-control-expose-headers").map(String::as_str),
            Some("ETag")
        );
        assert_eq!(
            headers.get("access-control-max-age").map(String::as_str),
            Some("86400")
        );
        assert_eq!(headers.get("vary").map(String::as_str), Some("Origin"));

        // Disallowed origin: OPTIONS preflight -> 403 and no Allow-Origin header
        let (status, headers, _) = send_http(
            addr,
            "OPTIONS",
            "/api/v1/vault",
            &[("Origin", "https://evil.example")],
            None,
        );
        assert_eq!(status, 403);
        assert!(headers.get("access-control-allow-origin").is_none());

        // Allowed origin: normal GET -> includes Allow-Origin, Expose-Headers, Vary
        let (status, headers, body) = send_http(
            addr,
            "GET",
            "/api/v1/blobs/health",
            &[("Origin", "https://eileapp.github.io")],
            None,
        );
        assert_eq!(status, 200);
        assert_eq!(body, "{\"ok\":true}");
        assert_eq!(
            headers.get("access-control-allow-origin").map(String::as_str),
            Some("https://eileapp.github.io")
        );
        assert_eq!(
            headers.get("access-control-expose-headers").map(String::as_str),
            Some("ETag")
        );
        assert_eq!(headers.get("vary").map(String::as_str), Some("Origin"));
        assert!(headers.get("access-control-allow-methods").is_none());

        // Disallowed origin: normal GET -> 200 without CORS headers
        let (status, headers, _) = send_http(
            addr,
            "GET",
            "/api/v1/blobs/health",
            &[("Origin", "https://evil.example")],
            None,
        );
        assert_eq!(status, 200);
        assert!(headers.get("access-control-allow-origin").is_none());
        assert!(headers.get("access-control-expose-headers").is_none());

        // parse_cors_origins helper
        assert_eq!(parse_cors_origins(None), default_cors_origins());
        assert_eq!(parse_cors_origins(Some("  ,  ")), default_cors_origins());
        assert_eq!(
            parse_cors_origins(Some(" https://a.example , https://b.example ")),
            vec!["https://a.example".to_string(), "https://b.example".to_string()]
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn password_auth_end_to_end_flow() {
        let (addr, _state, dir) = start_test_server("password-auth", false, false);
        let auth_hash = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
        let wrong_hash = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

        // 1. Register -> 201
        let (status, _, body) = send_http(
            addr,
            "POST",
            "/api/v1/auth/register",
            &[],
            Some(&format!(
                r#"{{"email":"  Alice@Example.com ","auth_hash":"{}","device_label":"Device 1"}}"#,
                auth_hash
            )),
        );
        assert_eq!(status, 201);
        let reg = json::parse(&body).unwrap();
        let reg_obj = reg.as_object().unwrap();
        let token1 = reg_obj
            .get("session_token")
            .unwrap()
            .as_str()
            .unwrap()
            .to_string();
        assert_eq!(reg_obj.get("has_vault").and_then(|v| v.as_bool()), Some(false));
        assert_eq!(reg_obj.get("vault_revision").and_then(|v| v.as_u64()), Some(0));
        let user_obj = reg_obj.get("user").unwrap().as_object().unwrap();
        assert_eq!(
            user_obj.get("email").and_then(|v| v.as_str()),
            Some("alice@example.com")
        );
        assert_eq!(user_obj.get("plan").and_then(|v| v.as_str()), Some("beta"));

        // 2. Duplicate email -> 409
        let (status, _, _) = send_http(
            addr,
            "POST",
            "/api/v1/auth/register",
            &[],
            Some(&format!(
                r#"{{"email":"alice@example.com","auth_hash":"{}"}}"#,
                auth_hash
            )),
        );
        assert_eq!(status, 409);

        // 3. Wrong password -> 401
        let (status, _, _) = send_http(
            addr,
            "POST",
            "/api/v1/auth/login",
            &[],
            Some(&format!(
                r#"{{"email":"alice@example.com","auth_hash":"{}"}}"#,
                wrong_hash
            )),
        );
        assert_eq!(status, 401);

        // 4. Valid login -> 200 (before vault)
        let (status, _, body) = send_http(
            addr,
            "POST",
            "/api/v1/auth/login",
            &[],
            Some(&format!(
                r#"{{"email":"ALICE@EXAMPLE.COM","auth_hash":"{}","device_label":"Device 1b"}}"#,
                auth_hash
            )),
        );
        assert_eq!(status, 200);
        let login1 = json::parse(&body).unwrap();
        let login1_obj = login1.as_object().unwrap();
        assert_eq!(
            login1_obj.get("has_vault").and_then(|v| v.as_bool()),
            Some(false)
        );
        assert_eq!(
            login1_obj.get("vault_revision").and_then(|v| v.as_u64()),
            Some(0)
        );

        // 5. PUT /api/v1/vault -> 200 revision 1
        let auth1 = format!("Bearer {}", token1);
        let (status, headers, body) = send_http(
            addr,
            "PUT",
            "/api/v1/vault",
            &[("Authorization", &auth1), ("If-Match", "\"0\"")],
            Some(r#"{"ciphertext":"Y3Qx","iv":"aXYx","kdf_salt":"c2FsdDE="}"#),
        );
        assert_eq!(status, 200);
        assert_eq!(headers.get("etag").map(String::as_str), Some("\"1\""));
        let put1 = json::parse(&body).unwrap();
        assert_eq!(
            put1.as_object().unwrap().get("revision").and_then(|v| v.as_u64()),
            Some(1)
        );

        // 6. Login on second device -> 200 with has_vault: true, vault_revision: 1
        let (status, _, body) = send_http(
            addr,
            "POST",
            "/api/v1/auth/login",
            &[],
            Some(&format!(
                r#"{{"email":"alice@example.com","auth_hash":"{}","device_label":"Device 2"}}"#,
                auth_hash
            )),
        );
        assert_eq!(status, 200);
        let login2 = json::parse(&body).unwrap();
        let login2_obj = login2.as_object().unwrap();
        let token2 = login2_obj
            .get("session_token")
            .unwrap()
            .as_str()
            .unwrap()
            .to_string();
        assert_eq!(
            login2_obj.get("has_vault").and_then(|v| v.as_bool()),
            Some(true)
        );
        assert_eq!(
            login2_obj.get("vault_revision").and_then(|v| v.as_u64()),
            Some(1)
        );

        // 7. DELETE /api/v1/account -> 204
        let auth2 = format!("Bearer {}", token2);
        let (status, _, _) = send_http(
            addr,
            "DELETE",
            "/api/v1/account",
            &[("Authorization", &auth2)],
            None,
        );
        assert_eq!(status, 204);

        // 8. Login after account deletion -> 401
        let (status, _, _) = send_http(
            addr,
            "POST",
            "/api/v1/auth/login",
            &[],
            Some(&format!(
                r#"{{"email":"alice@example.com","auth_hash":"{}"}}"#,
                auth_hash
            )),
        );
        assert_eq!(status, 401);

        let _ = fs::remove_dir_all(&dir);
    }
}

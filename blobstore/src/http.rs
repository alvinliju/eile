use std::collections::HashMap;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use crate::store::json::{self, escape_str};
use crate::store::{ChunkStore, StoreError};

const MAX_HEADER_BYTES: usize = 16 * 1024;
const MAX_BODY_BYTES: usize = 512 * 1024;
const IO_TIMEOUT: Duration = Duration::from_secs(10);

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
}

impl Response {
    fn json(status: u16, reason: &'static str, body: String) -> Self {
        Self {
            status,
            reason,
            etag: None,
            body: Some(body),
        }
    }

    fn json_with_etag(status: u16, reason: &'static str, etag: String, body: String) -> Self {
        Self {
            status,
            reason,
            etag: Some(etag),
            body: Some(body),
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
        }
    }
}

pub fn serve(listener: TcpListener, store: Arc<Mutex<ChunkStore>>) -> io::Result<()> {
    for incoming in listener.incoming() {
        match incoming {
            Ok(stream) => {
                let store = Arc::clone(&store);
                thread::spawn(move || {
                    let _ = handle_connection(stream, store);
                });
            }
            Err(err) => {
                eprintln!("accept error: {}", err);
            }
        }
    }
    Ok(())
}

pub fn handle_connection(mut stream: TcpStream, store: Arc<Mutex<ChunkStore>>) -> io::Result<()> {
    let _ = stream.set_read_timeout(Some(IO_TIMEOUT));
    let _ = stream.set_write_timeout(Some(IO_TIMEOUT));

    let resp = match read_request(&stream) {
        Ok(req) => route_request(&req, &store),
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

    let parts: Vec<&str> = request_line.trim_end_matches(&['\r', '\n'][..]).split_whitespace().collect();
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
    let token = val.strip_prefix("Bearer ").or_else(|| val.strip_prefix("bearer "))?;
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

struct BlobInput {
    ciphertext: String,
    iv: String,
    ttl_days: Option<u64>,
}

fn parse_blob_input(body: &[u8]) -> Result<BlobInput, Response> {
    let text = std::str::from_utf8(body)
        .map_err(|_| Response::error(400, "Bad Request", "Request body must be valid UTF-8"))?;
    let val = json::parse(text)
        .map_err(|_| Response::error(400, "Bad Request", "Invalid JSON body"))?;
    let obj = val
        .as_object()
        .ok_or_else(|| Response::error(400, "Bad Request", "JSON body must be an object"))?;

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

fn map_store_err(err: StoreError) -> Response {
    match err {
        StoreError::InvalidId => Response::error(400, "Bad Request", "Invalid blob id"),
        StoreError::BadRequest(msg) => Response::error(400, "Bad Request", msg),
        StoreError::PayloadTooLarge => {
            Response::error(413, "Payload Too Large", "Payload exceeds 256 KB limit")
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

fn route_request(req: &Request, store: &Arc<Mutex<ChunkStore>>) -> Response {
    if req.path == "/api/v1/blobs/health" {
        return match req.method.as_str() {
            "GET" => Response::json(200, "OK", "{\"ok\":true}".to_string()),
            _ => Response::error(405, "Method Not Allowed", "Method not allowed"),
        };
    }

    if req.path == "/api/v1/blobs" {
        return match req.method.as_str() {
            "POST" => handle_create(req, store),
            _ => Response::error(405, "Method Not Allowed", "Method not allowed"),
        };
    }

    if let Some(id) = req.path.strip_prefix("/api/v1/blobs/") {
        if id.is_empty() || id.contains('/') {
            return Response::error(404, "Not Found", "Not found");
        }
        return match req.method.as_str() {
            "GET" => handle_get(id, req, store),
            "PUT" => handle_put(id, req, store),
            "DELETE" => handle_delete(id, req, store),
            _ => Response::error(405, "Method Not Allowed", "Method not allowed"),
        };
    }

    Response::error(404, "Not Found", "Not found")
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
                let client_rev = inm.trim().strip_prefix("W/").unwrap_or(inm.trim()).trim_matches('"').trim();
                if client_rev == b.revision.to_string() {
                    return Response {
                        status: 304,
                        reason: "Not Modified",
                        etag: Some(etag),
                        body: None,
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sha256::generate_id;
    use std::fs;
    use std::net::SocketAddr;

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
        let dir = std::env::temp_dir().join(format!(
            "eile-blobstore-http-{}-{}",
            std::process::id(),
            generate_id().unwrap()
        ));
        let store = Arc::new(Mutex::new(ChunkStore::open(&dir).unwrap()));
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();

        let server_store = Arc::clone(&store);
        thread::spawn(move || {
            let _ = serve(listener, server_store);
        });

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
        assert_eq!(updated.as_object().unwrap().get("revision").unwrap().as_u64(), Some(2));
        assert_eq!(updated.as_object().unwrap().get("expires_at").unwrap().as_u64(), Some(0));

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
}

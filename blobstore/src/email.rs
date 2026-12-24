use std::env;
use std::io::Write;
use std::process::{Command, Stdio};

use crate::store::json::escape_str;

pub const DEFAULT_RESEND_FROM: &str = "Eile <onboarding@resend.dev>";
const RESEND_API_URL: &str = "https://api.resend.com/emails";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResendConfig {
    pub api_key: String,
    pub from: String,
}

impl ResendConfig {
    pub fn from_env() -> Option<Self> {
        let api_key = env::var("RESEND_API_KEY")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())?;
        let from = env::var("RESEND_FROM")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| DEFAULT_RESEND_FROM.to_string());
        Some(Self { api_key, from })
    }
}

/// Escapes a string for use inside a double-quoted value in a `curl -K` config file.
fn escape_curl_config_value(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for ch in s.chars() {
        match ch {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c => out.push(c),
        }
    }
    out
}

pub fn build_login_email_payload(from: &str, to_email: &str, code: &str) -> String {
    let text = format!(
        "Hi,\n\nYour Eile sign-in code is: {}\n\nThis code expires in 10 minutes. If you did not request it, you can safely ignore this email.",
        code
    );
    format!(
        "{{\"from\":\"{}\",\"to\":[\"{}\"],\"subject\":\"Your Eile sign-in code\",\"text\":\"{}\"}}",
        escape_str(from),
        escape_str(to_email),
        escape_str(&text),
    )
}

pub fn format_curl_config(cfg: &ResendConfig, payload: &str) -> String {
    let auth_header = format!("Authorization: Bearer {}", cfg.api_key);
    format!(
        "url = \"{}\"\nrequest = \"POST\"\nheader = \"{}\"\nheader = \"Content-Type: application/json\"\ndata-raw = \"{}\"\nmax-time = 10\nsilent\nshow-error\nfail-with-body\n",
        RESEND_API_URL,
        escape_curl_config_value(&auth_header),
        escape_curl_config_value(payload),
    )
}

pub fn send_login_code(cfg: &ResendConfig, to_email: &str, code: &str) -> Result<(), String> {
    let payload = build_login_email_payload(&cfg.from, to_email, code);
    let config = format_curl_config(cfg, &payload);

    let mut child = Command::new("curl")
        .arg("-K")
        .arg("-")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("failed to spawn curl: {}", e))?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(config.as_bytes())
            .map_err(|e| format!("failed to write curl config to stdin: {}", e))?;
    }

    let output = child
        .wait_with_output()
        .map_err(|e| format!("failed to wait for curl: {}", e))?;

    if output.status.success() {
        Ok(())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        Err(format!(
            "resend request failed (status {}): stderr='{}' body='{}'",
            output.status, stderr, stdout
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::json;

    #[test]
    fn payload_is_valid_json_with_expected_fields() {
        let payload = build_login_email_payload(
            "Eile <hello@eile.app>",
            "alice@example.com",
            "482910",
        );
        let parsed = json::parse(&payload).expect("payload must be valid JSON");
        let obj = parsed.as_object().expect("payload must be JSON object");

        assert_eq!(
            obj.get("from").and_then(|v| v.as_str()),
            Some("Eile <hello@eile.app>")
        );
        let to = obj
            .get("to")
            .and_then(|v| v.as_array())
            .expect("to must be array");
        assert_eq!(to.len(), 1);
        assert_eq!(to[0].as_str(), Some("alice@example.com"));
        assert_eq!(
            obj.get("subject").and_then(|v| v.as_str()),
            Some("Your Eile sign-in code")
        );
        let text = obj
            .get("text")
            .and_then(|v| v.as_str())
            .expect("text must be string");
        assert!(text.contains("482910"));
        assert!(text.contains("10 minutes"));
        assert!(!text.contains('\u{2014}'), "text must not contain em dashes");
    }

    #[test]
    fn curl_config_escapes_quotes_and_backslashes() {
        let cfg = ResendConfig {
            api_key: "re_test_key_123".to_string(),
            from: "Eile \"App\" <hello@eile.app>".to_string(),
        };
        let payload = build_login_email_payload(&cfg.from, "user@example.com", "123456");
        let config = format_curl_config(&cfg, &payload);

        assert!(config.contains("url = \"https://api.resend.com/emails\"\n"));
        assert!(config.contains("request = \"POST\"\n"));
        assert!(config.contains("header = \"Authorization: Bearer re_test_key_123\"\n"));
        assert!(config.contains("header = \"Content-Type: application/json\"\n"));
        assert!(config.contains("max-time = 10\n"));
        assert!(config.contains("silent\n"));
        assert!(config.contains("show-error\n"));
        assert!(config.contains("fail-with-body\n"));

        // Verify data-raw line unescapes cleanly back to the exact JSON payload.
        let data_line = config
            .lines()
            .find(|l| l.starts_with("data-raw = \""))
            .expect("missing data-raw line");
        let inner = data_line
            .strip_prefix("data-raw = \"")
            .and_then(|s| s.strip_suffix('"'))
            .expect("data-raw must be double-quoted");
        let unescaped = unescape_curl_config_value(inner);
        assert_eq!(unescaped, payload);
        assert!(json::parse(&unescaped).is_ok());
    }

    fn unescape_curl_config_value(s: &str) -> String {
        let mut out = String::new();
        let mut chars = s.chars();
        while let Some(c) = chars.next() {
            if c == '\\' {
                match chars.next() {
                    Some('\\') => out.push('\\'),
                    Some('"') => out.push('"'),
                    Some('n') => out.push('\n'),
                    Some('r') => out.push('\r'),
                    Some('t') => out.push('\t'),
                    Some(other) => {
                        out.push('\\');
                        out.push(other);
                    }
                    None => out.push('\\'),
                }
            } else {
                out.push(c);
            }
        }
        out
    }
}

mod accounts;
mod email;
mod http;
mod sha256;
mod store;

use std::env;
use std::net::TcpListener;
use std::path::Path;
use std::sync::{Arc, Mutex};

use crate::accounts::AccountStore;
use crate::email::ResendConfig;
use crate::http::{parse_cors_origins, AppState};
use crate::store::ChunkStore;

fn main() {
    let addr = env::var("EILE_BLOB_ADDR").unwrap_or_else(|_| "127.0.0.1:8081".to_string());
    let data_dir = env::var("EILE_BLOB_DIR").unwrap_or_else(|_| "./blobstore-data".to_string());
    let is_production = env::var("EILE_ENV").ok().as_deref() == Some("production");
    let require_paid = env::var("EILE_REQUIRE_PAID").ok().as_deref() == Some("1");
    let resend = ResendConfig::from_env();
    let cors_origins = parse_cors_origins(env::var("EILE_CORS_ORIGINS").ok().as_deref());

    let blob_store = match ChunkStore::open(&data_dir) {
        Ok(s) => Arc::new(Mutex::new(s)),
        Err(e) => {
            eprintln!("failed to open blobstore at {}: {}", data_dir, e);
            std::process::exit(1);
        }
    };

    let vault_dir = Path::new(&data_dir).join("vaults");
    let vault_store = match ChunkStore::open(&vault_dir) {
        Ok(s) => Arc::new(Mutex::new(s)),
        Err(e) => {
            eprintln!("failed to open vault store at {}: {}", vault_dir.display(), e);
            std::process::exit(1);
        }
    };

    let account_store = match AccountStore::open(&data_dir) {
        Ok(s) => Arc::new(Mutex::new(s)),
        Err(e) => {
            eprintln!("failed to open account store at {}: {}", data_dir, e);
            std::process::exit(1);
        }
    };

    let state = AppState {
        blob_store,
        vault_store,
        account_store,
        is_production,
        require_paid,
        resend,
        cors_origins,
    };

    let listener = match TcpListener::bind(&addr) {
        Ok(l) => l,
        Err(e) => {
            eprintln!("failed to bind {}: {}", addr, e);
            std::process::exit(1);
        }
    };

    eprintln!(
        "eile-blobstore listening on http://{} (data dir: {})",
        addr, data_dir
    );

    if let Err(e) = http::serve(listener, state) {
        eprintln!("server error: {}", e);
        std::process::exit(1);
    }
}

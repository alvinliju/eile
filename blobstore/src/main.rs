mod http;
mod sha256;
mod store;

use std::env;
use std::net::TcpListener;
use std::sync::{Arc, Mutex};

use crate::store::ChunkStore;

fn main() {
    let addr = env::var("EILE_BLOB_ADDR").unwrap_or_else(|_| "127.0.0.1:8081".to_string());
    let data_dir = env::var("EILE_BLOB_DIR").unwrap_or_else(|_| "./blobstore-data".to_string());

    let chunk_store = match ChunkStore::open(&data_dir) {
        Ok(s) => Arc::new(Mutex::new(s)),
        Err(e) => {
            eprintln!("failed to open blobstore at {}: {}", data_dir, e);
            std::process::exit(1);
        }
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

    if let Err(e) = http::serve(listener, chunk_store) {
        eprintln!("server error: {}", e);
        std::process::exit(1);
    }
}

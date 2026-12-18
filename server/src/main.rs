mod auth;
mod handlers;
mod models;
mod routes;
mod server;
mod services;
mod state;

use std::sync::Arc;
use tokio::sync::RwLock;

use state::{AppState, SharedState};

#[tokio::main]
async fn main() {
    let state: SharedState = Arc::new(RwLock::new(AppState::new()));

    println!("Rust server initialized");
}

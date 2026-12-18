mod auth;
mod engine;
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
    dotenvy::dotenv().ok(); // JWT_SECRET_KEY, PORT, ENGINE_BIN
    tracing_subscriber::fmt::init();
    let state: SharedState = Arc::new(RwLock::new(AppState::new()));

    let port = std::env::var("PORT").unwrap_or("7070".to_string());
    let listener = tokio::net::TcpListener::bind(format!("0.0.0.0:{port}"))
        .await
        .expect("Port is in use");
    println!("Rust server initialized on port {port}");
    axum::serve(listener, server::create_router(state))
        .await
        .unwrap();
}

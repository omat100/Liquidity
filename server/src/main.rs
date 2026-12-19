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

    // stopping the server stops the session engines too
    let shutdown = state.clone();
    tokio::spawn(async move {
        #[cfg(unix)]
        {
            let mut terminate =
                tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()).unwrap();
            tokio::select! {
                _ = tokio::signal::ctrl_c() => {}
                _ = terminate.recv() => {}
            }
        }
        #[cfg(not(unix))]
        {
            let _ = tokio::signal::ctrl_c().await;
        }
        shutdown.write().await.engines.clear();
        std::process::exit(0);
    });

    let port = std::env::var("PORT").unwrap_or("7080".to_string());
    let listener = tokio::net::TcpListener::bind(format!("0.0.0.0:{port}"))
        .await
        .expect("Port is in use");
    println!("Rust server initialized on port {port}");
    axum::serve(listener, server::create_router(state))
        .await
        .unwrap();
}

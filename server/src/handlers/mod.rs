pub mod chat;
pub mod session_handlers;
pub mod ws_handlers;

// how often open websockets get a ping
pub const KEEPALIVE: std::time::Duration = std::time::Duration::from_secs(60);

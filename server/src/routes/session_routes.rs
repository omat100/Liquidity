use axum::{Router, routing::post};

use crate::{handlers::session_handlers, state::SharedState};

pub fn session_routes() -> Router<SharedState> {
    Router::new().route("/", post(session_handlers::create_session))
}

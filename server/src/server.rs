use crate::routes::session_routes;
use crate::state::SharedState;
use axum::Router;

pub fn create_router(state: SharedState) -> Router {
    Router::new()
        .nest("/sessions", session_routes::session_routes())
        .with_state(state)
}

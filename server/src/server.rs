use crate::auth::middleware::auth_middleware;
use crate::routes::session_routes;
use crate::state::SharedState;
use axum::{Router, middleware};
use tower_http::cors::CorsLayer;

pub fn create_router(state: SharedState) -> Router {
    Router::new()
        .nest("/sessions", session_routes::session_routes())
        .layer(middleware::from_fn(auth_middleware)) // every route needs a flask token
        .layer(CorsLayer::permissive())
        .with_state(state)
}

use crate::state::SharedState;
use axum::Router;

pub fn create_router(state: SharedState) -> Router {
    Router::new().with_state(state)
}

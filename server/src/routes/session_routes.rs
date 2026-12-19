use axum::{
    Router,
    routing::{delete, get, post},
};

use crate::{
    handlers::{chat, session_handlers, ws_handlers},
    state::SharedState,
};

pub fn session_routes() -> Router<SharedState> {
    Router::new()
        .route("/", post(session_handlers::create_session))
        .route("/{session_id}", get(session_handlers::get_session))
        .route("/{session_id}/join", post(session_handlers::join_session))
        .route("/{session_id}/leave", post(session_handlers::leave_session))
        .route("/{session_id}/start", post(session_handlers::start_session))
        .route("/{session_id}/end", post(session_handlers::end_session))
        .route(
            "/{session_id}/members/{member_id}",
            delete(session_handlers::remove_member).patch(session_handlers::change_role),
        )
        .route("/{session_id}/ws", get(ws_handlers::session_socket))
        .route("/{session_id}/chat", get(chat::chat_handler))
}

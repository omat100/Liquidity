use axum::{Extension, Json, extract::State};
use serde::Deserialize;
use serde_json::json;

use crate::state::SharedState;

#[derive(Deserialize)]
pub struct CreateSessionRequest {
    pub name: String,
}

pub async fn create_session(
    State(state): State<SharedState>,
    Extension(user_id): Extension<String>,
    Json(payload): Json<CreateSessionRequest>,
) -> Json<serde_json::Value> {
    let mut state = state.write().await;

    match state.create_session(user_id, payload.name) {
        Ok(session_id) => Json(json!({
            "status": true,
            "session_id": session_id,
            "message": "Session created successfully"
        })),
        Err(error) => Json(json!({
            "status": false,
            "error": error
        })),
    }
}

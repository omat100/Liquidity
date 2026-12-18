use axum::{Json, extract::State};
use serde::Deserialize;
use serde_json::json;

use crate::state::SharedState;

#[derive(Deserialize)]
pub struct CreateSessionRequest {
    pub name: String,
}

pub async fn create_session(
    State(state): State<SharedState>,
    Json(payload): Json<CreateSessionRequest>,
) -> Json<serde_json::Value> {
    let user_id = "temporary-user-id".to_string();

    let mut state = state.write().await;

    match state.create_session(user_id, payload.name) {
        Ok(session_id) => Json(json!({
            "session_id": session_id,
            "message": "Session created successfully"
        })),
        Err(error) => Json(json!({
            "error": error
        })),
    }
}

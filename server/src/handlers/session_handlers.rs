use axum::{
    Extension, Json,
    extract::{Path, State},
};
use serde::Deserialize;
use serde_json::json;
use uuid::Uuid;

use crate::{
    auth::jwt::Username,
    engine,
    models::{member::Role, session::SessionStatus},
    state::{AppState, SharedState},
};

#[derive(Deserialize)]
pub struct CreateSessionRequest {
    pub name: String,
}

pub async fn create_session(
    State(state): State<SharedState>,
    Extension(user_id): Extension<String>,
    Extension(Username(username)): Extension<Username>,
    Json(payload): Json<CreateSessionRequest>,
) -> Json<serde_json::Value> {
    let mut state = state.write().await;

    match state.create_session(user_id, username, payload.name) {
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

#[derive(Deserialize)]
pub struct ChangeRoleRequest {
    pub role: Role,
}

fn reply(result: Result<serde_json::Value, String>) -> Json<serde_json::Value> {
    match result {
        Ok(mut data) => {
            data["status"] = json!(true);
            Json(data)
        }
        Err(error) => Json(json!({
            "status": false,
            "error": error
        })),
    }
}

// the caller's member id in this session
fn my_member_id(state: &AppState, session_id: Uuid, user_id: &str) -> Result<Uuid, String> {
    state
        .members
        .get_member_by_user(session_id, user_id)
        .map(|m| m.member_id)
        .ok_or("You are not in this session".to_string())
}

pub async fn get_session(
    State(state): State<SharedState>,
    Path(session_id): Path<Uuid>,
) -> Json<serde_json::Value> {
    let state = state.read().await;
    reply(
        state
            .sessions
            .get_session(session_id)
            .map(|session| {
                json!({
                    "session": session,
                    "members": state.members.get_members(session_id)
                })
            })
            .ok_or("No Session Found".to_string()),
    )
}

pub async fn join_session(
    State(state): State<SharedState>,
    Extension(user_id): Extension<String>,
    Extension(Username(username)): Extension<Username>,
    Path(session_id): Path<Uuid>,
) -> Json<serde_json::Value> {
    let mut state = state.write().await;
    reply(
        state
            .add_member(session_id, user_id, username, Role::Editor)
            .map(|member_id| {
                let member = state.members.get_member(session_id, member_id);
                state.broadcast(session_id, json!({"type": "member.joined", "member": member}));
                json!({ "member_id": member_id })
            }),
    )
}

pub async fn leave_session(
    State(state): State<SharedState>,
    Extension(user_id): Extension<String>,
    Path(session_id): Path<Uuid>,
) -> Json<serde_json::Value> {
    let mut state = state.write().await;
    reply((|| {
        let member_id = my_member_id(&state, session_id, &user_id)?;
        if state.permissions.can_close_session(&state.members, session_id, member_id) {
            return Err("The owner can't leave, end the session instead".to_string());
        }
        state.members.remove_member(session_id, member_id)?;
        state.broadcast(session_id, json!({"type": "member.left", "member_id": member_id}));
        Ok(json!({}))
    })())
}

pub async fn start_session(
    State(shared): State<SharedState>,
    Extension(user_id): Extension<String>,
    Path(session_id): Path<Uuid>,
) -> Json<serde_json::Value> {
    let room = {
        let mut state = shared.write().await;
        let started = (|| {
            let member_id = my_member_id(&state, session_id, &user_id)?;
            let status = state.sessions.get_session(session_id).map(|s| s.status.clone());
            if status != Some(SessionStatus::Waiting) {
                return Err("Session has already started or ended".to_string());
            }
            state.start_session(session_id, member_id)?;
            state.rooms.get(&session_id).cloned().ok_or("No Session Found".to_string())
        })();
        match started {
            Ok(room) => room,
            Err(error) => return reply(Err(error)),
        }
    };

    // starting the engine takes a moment, so the state isn't locked meanwhile
    let engine = engine::start(shared.clone(), session_id, room).await;
    let mut state = shared.write().await;
    reply(match engine {
        Ok(engine) => {
            state.engines.insert(session_id, engine);
            state.broadcast(session_id, json!({"type": "session.started"}));
            Ok(json!({}))
        }
        Err(error) => {
            if let Some(session) = state.sessions.get_session_mut(session_id) {
                session.status = SessionStatus::Waiting;
            }
            Err(error)
        }
    })
}

pub async fn end_session(
    State(state): State<SharedState>,
    Extension(user_id): Extension<String>,
    Path(session_id): Path<Uuid>,
) -> Json<serde_json::Value> {
    let mut state = state.write().await;
    reply((|| {
        let member_id = my_member_id(&state, session_id, &user_id)?;
        state.end_session(session_id, member_id)?;
        state.engines.remove(&session_id); // stops the engine
        state.broadcast(session_id, json!({"type": "session.ended"}));
        state.rooms.remove(&session_id); // closes everyone's connection
        Ok(json!({}))
    })())
}

pub async fn remove_member(
    State(state): State<SharedState>,
    Extension(user_id): Extension<String>,
    Path((session_id, nikal_member_id)): Path<(Uuid, Uuid)>,
) -> Json<serde_json::Value> {
    let mut state = state.write().await;
    reply((|| {
        let member_id = my_member_id(&state, session_id, &user_id)?;
        if member_id == nikal_member_id {
            return Err("You can't remove yourself".to_string());
        }
        state.remove_member(session_id, member_id, nikal_member_id)?;
        state.broadcast(session_id, json!({"type": "member.left", "member_id": nikal_member_id}));
        Ok(json!({}))
    })())
}

pub async fn change_role(
    State(state): State<SharedState>,
    Extension(user_id): Extension<String>,
    Path((session_id, badal_member_id)): Path<(Uuid, Uuid)>,
    Json(payload): Json<ChangeRoleRequest>,
) -> Json<serde_json::Value> {
    let mut state = state.write().await;
    reply((|| {
        let member_id = my_member_id(&state, session_id, &user_id)?;
        if member_id == badal_member_id {
            return Err("You can't change your own role".to_string());
        }
        state.change_role(session_id, member_id, badal_member_id, payload.role.clone())?;
        state.broadcast(
            session_id,
            json!({"type": "member.role", "member_id": badal_member_id, "role": payload.role}),
        );
        Ok(json!({}))
    })())
}

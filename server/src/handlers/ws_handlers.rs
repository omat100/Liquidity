use axum::{
    Extension,
    extract::{
        Path, State,
        ws::{Message, WebSocket, WebSocketUpgrade},
    },
    http::StatusCode,
    response::Response,
};
use futures_util::{SinkExt, StreamExt};
use serde_json::json;
use tokio::sync::broadcast;
use uuid::Uuid;

use crate::state::SharedState;

// a player's live connection to their session's room
pub async fn session_socket(
    State(state): State<SharedState>,
    Extension(user_id): Extension<String>,
    Path(session_id): Path<Uuid>,
    ws: WebSocketUpgrade,
) -> Result<Response, StatusCode> {
    let (member_id, room, welcome) = {
        let state = state.read().await;
        let member = state
            .members
            .get_member_by_user(session_id, &user_id)
            .ok_or(StatusCode::FORBIDDEN)?;
        let room = state.rooms.get(&session_id).ok_or(StatusCode::NOT_FOUND)?;
        let session = state.sessions.get_session(session_id).ok_or(StatusCode::NOT_FOUND)?;
        let welcome = json!({
            "type": "room.welcome",
            "member_id": member.member_id,
            "session": session,
            "members": state.members.get_members(session_id),
            "online": state.online.get(&session_id),
            "park": session.park,
            "game": session.game
        });
        (member.member_id, room.subscribe(), welcome)
    };
    Ok(ws.on_upgrade(move |socket| run_socket(socket, state, session_id, member_id, room, welcome)))
}

async fn run_socket(
    socket: WebSocket,
    state: SharedState,
    session_id: Uuid,
    member_id: Uuid,
    mut room: broadcast::Receiver<String>,
    welcome: serde_json::Value,
) {
    let (mut sender, mut receiver) = socket.split();
    if sender.send(Message::Text(welcome.to_string().into())).await.is_err() {
        return;
    }
    let online = |kind: &str| json!({"type": kind, "member_id": member_id});
    {
        let mut state = state.write().await;
        state.online.entry(session_id).or_default().push(member_id);
        state.broadcast(session_id, online("member.online"));
    }

    let mut keepalive = tokio::time::interval(super::KEEPALIVE);
    loop {
        tokio::select! {
            // an idle connection gets closed on the way through CloudFront
            _ = keepalive.tick() => {
                if sender.send(Message::Ping(Default::default())).await.is_err() {
                    break;
                }
            }
            message = room.recv() => match message {
                Ok(text) => {
                    // a kicked player gets disconnected
                    if text.contains("\"member.left\"")
                        && state.read().await.members.get_member(session_id, member_id).is_none()
                    {
                        break;
                    }
                    if sender.send(Message::Text(text.into())).await.is_err() {
                        break;
                    }
                }
                Err(broadcast::error::RecvError::Lagged(_)) => {}
                Err(_) => break, // session ended
            },
            message = receiver.next() => match message {
                Some(Ok(Message::Text(text))) => {
                    if let Some(answer) = handle_message(&state, session_id, member_id, text.as_str()).await {
                        if sender.send(Message::Text(answer.to_string().into())).await.is_err() {
                            break;
                        }
                    }
                }
                Some(Ok(_)) => {}
                _ => break,
            },
        }
    }
    let mut state = state.write().await;
    if let Some(ids) = state.online.get_mut(&session_id) {
        // one connection less, the same player may still have another tab open
        if let Some(at) = ids.iter().position(|id| *id == member_id) {
            ids.remove(at);
        }
    }
    state.broadcast(session_id, online("member.offline"));
}

// returns an answer for this player only, edits go to the engine and come back to everyone
async fn handle_message(
    state: &SharedState,
    session_id: Uuid,
    member_id: Uuid,
    text: &str,
) -> Option<serde_json::Value> {
    let message: serde_json::Value = match serde_json::from_str(text) {
        Ok(message) => message,
        Err(_) => return Some(json!({"type": "error", "message": "Message must be JSON"})),
    };
    let request_id = message.get("requestId").cloned();
    let error = |text: &str| Some(json!({"type": "error", "message": text, "requestId": request_id}));
    let kind = message["type"].as_str().unwrap_or_default().to_string();
    // game messages stay in the room, the owner's browser runs the game
    if kind == "game.park" || kind == "game.action" {
        let mut state = state.write().await;
        let allowed = if kind == "game.park" {
            state.permissions.can_manage_members(&state.members, session_id, member_id)
        } else {
            state.permissions.can_edit(&state.members, session_id, member_id)
        };
        if !allowed {
            return error("You can't change this park");
        }
        let mut message = message;
        message["member_id"] = json!(member_id);
        if kind == "game.park" {
            if let Some(session) = state.sessions.get_session_mut(session_id) {
                session.game = message["park"].clone();
            }
        }
        state.broadcast(session_id, message);
        return None;
    }
    let state = state.read().await;
    match message["type"].as_str() {
        Some("ping") => Some(json!({"type": "pong", "requestId": request_id})),
        // a running engine answers with its current state
        Some("state.get") if state.engines.contains_key(&session_id) => {
            let _ = state.engines[&session_id].tx.send(text.to_string());
            None
        }
        Some("state.get") => Some(json!({
            "type": "state.snapshot",
            "requestId": request_id,
            "state": state.sessions.get_session(session_id).map(|s| &s.park)
        })),
        Some(_) => {
            if !state.permissions.can_edit(&state.members, session_id, member_id) {
                return error("Viewers can't edit");
            }
            match state.engines.get(&session_id) {
                Some(engine) => {
                    let _ = engine.tx.send(text.to_string());
                    None
                }
                None => error("Session hasn't started"),
            }
        }
        None => error("Missing message type"),
    }
}

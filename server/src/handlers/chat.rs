// ok so this is a bit complex
// what i will try to do here will be
// use auth from auth to handle chats and websocket
// This is like the main chat file
// where i will combine everything and put it together
// mainly using chat services

use std::sync::Arc;

use axum::{
    Extension,
    extract::{
        Path, State,
        ws::{Message, WebSocket, WebSocketUpgrade},
    },
    http::StatusCode,
    response::IntoResponse,
};
use futures_util::{SinkExt, StreamExt};
use serde_json::json;
use tokio::sync::mpsc;
use uuid::Uuid;

use crate::{
    models::chat::ChatMessage, services::chat::chat_service::ChatService, state::SharedState,
};

pub async fn chat_handler(
    wsu: WebSocketUpgrade,
    State(state): State<SharedState>,
    Path(session_id): Path<Uuid>,
    Extension(user_id): Extension<String>,
) -> Result<impl IntoResponse, StatusCode> {
    let (member_id, chat) = {
        let state = state.read().await;

        let member = state
            .members
            .get_member_by_user(session_id, &user_id)
            .ok_or(StatusCode::FORBIDDEN)?;

        (member.member_id, state.chat.clone())
    };
    Ok(wsu.on_upgrade(move |socket| handle_socket(socket, state, chat, session_id, member_id)))
}

async fn handle_socket(
    socket: WebSocket,
    state: SharedState,
    chat: Arc<ChatService>,
    session_id: Uuid,
    member_id: Uuid,
) {
    let (mut sender, mut receiver) = socket.split();
    let (tx, mut rx) = mpsc::channel::<ChatMessage>(32);
    let error = |text: &str| Message::Text(json!({"type": "error", "message": text}).to_string().into());

    if let Err(e) = chat.manager.register(session_id, member_id, tx).await {
        let _ = sender.send(error(&e)).await;
        return;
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
            // messages from other members
            message = rx.recv() => match message {
                Some(message) => {
                    let mut out = json!(message);
                    out["type"] = json!("chat.message");
                    if sender.send(Message::Text(out.to_string().into())).await.is_err() {
                        break;
                    }
                }
                None => break,
            },
            // messages from this member, expects {"message": "..."}
            message = receiver.next() => match message {
                Some(Ok(Message::Text(text))) => {
                    let body: serde_json::Value = serde_json::from_str(text.as_str()).unwrap_or_default();
                    let Some(text) = body["message"].as_str() else {
                        if sender.send(error("Expected {\"message\": \"...\"}")).await.is_err() {
                            break;
                        }
                        continue;
                    };
                    let message = ChatMessage::new(member_id, text.to_string());
                    let valid = chat.validate_message(&state.read().await.members, session_id, member_id, &message);
                    let result = match valid {
                        Ok(()) => chat.send_message(session_id, message).await,
                        Err(e) => Err(e),
                    };
                    if let Err(e) = result {
                        if sender.send(error(&e)).await.is_err() {
                            break;
                        }
                    }
                }
                Some(Ok(_)) => {}
                _ => break,
            },
        }
    }
    chat.manager.unregister(session_id, member_id).await;
}

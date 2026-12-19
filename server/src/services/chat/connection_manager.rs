use std::collections::HashMap;
use std::collections::hash_map::Entry;
use tokio::sync::{RwLock, mpsc};
use uuid::Uuid;

use crate::models::chat::ChatMessage;

pub struct ConnectionManager {
    connections: RwLock<HashMap<Uuid, HashMap<Uuid, mpsc::Sender<ChatMessage>>>>,
    // Session ID -> Member ID -> Message Sender
}

impl ConnectionManager {
    pub fn new() -> Self {
        Self {
            connections: RwLock::new(HashMap::new()),
        }
    }

    pub async fn register(
        &self,
        session_id: Uuid,
        member_id: Uuid,
        sender: mpsc::Sender<ChatMessage>,
    ) -> Result<(), String> {
        let mut connections = self.connections.write().await;
        let chat = connections
            .get_mut(&session_id)
            .ok_or("No such session found".to_string())?;
        // chat.insert(member_id, sender);
        match chat.entry(member_id) {
            Entry::Occupied(_) => {
                return Err("Member already exists".to_string());
            }
            Entry::Vacant(entry) => {
                chat.insert(member_id, sender);
            }
        }
        Ok(())
    }
    pub async fn unregister(&self, session_id: Uuid, member_id: Uuid) {
        let mut connections = self.connections.write().await;

        let remove_session = if let Some(chat) = connections.get_mut(&session_id) {
            chat.remove(&member_id);
            chat.is_empty()
        } else {
            false
        };

        if remove_session {
            connections.remove(&session_id);
        }
    }
    pub async fn broadcast(&self, session_id: Uuid, message: ChatMessage) -> Result<(), String> {
        let senders = {
            let connections = self.connections.read().await;
            let chat = connections
                .get(&session_id)
                .ok_or("No such session found".to_string())?;
            chat.iter()
                .filter(|(member_id, _)| **member_id != message.sender_member_id)
                .map(|(_, sender)| sender.clone())
                .collect::<Vec<_>>()
        };
        for sender in senders {
            let _ = sender.send(message.clone()).await;
        }
        Ok(())
    }
}

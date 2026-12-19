use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    pub id: Uuid,
    pub sender_member_id: Uuid,
    pub message: String,
    pub timestamp: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Conversation {
    pub session_id: Uuid,
    pub participants: Vec<Uuid>,
}

impl ChatMessage {
    pub fn get_message(&self) -> &str {
        &self.message
    }
}

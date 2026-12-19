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
    pub fn new(sender_member_id: Uuid, message: String) -> Self {
        let timestamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as i64)
            .unwrap_or_default();
        Self {
            id: Uuid::new_v4(),
            sender_member_id,
            message,
            timestamp,
        }
    }

    pub fn get_message(&self) -> &str {
        &self.message
    }
}

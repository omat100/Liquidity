use uuid::Uuid;

use crate::models::member::SessionMember;

pub struct ChatMessage {
    pub id: Uuid,
    pub sender_member_id: Uuid,
    pub message: String,
    pub timestamp: i64,
}

pub struct Conversation {
    pub session_id: Uuid,
    pub participants: Vec<Uuid>,
}

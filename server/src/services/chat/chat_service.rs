use crate::{
    models::chat::ChatMessage,
    services::{chat::connection_manager::ConnectionManager, member_services::MemberService},
};
use uuid::Uuid;

pub struct ChatService {
    pub manager: ConnectionManager,
}

impl ChatService {
    pub fn new() -> Self {
        Self {
            manager: ConnectionManager::new(),
        }
    }

    pub fn validate_message(
        &self,
        members: &MemberService,
        session_id: Uuid,
        member_id: Uuid,
        message: &ChatMessage,
    ) -> Result<(), String> {
        let content = message.get_message().trim();
        let length = content.chars().count();
        if 0 == length || length > 50 {
            Err("Message too big".to_string())
        } else {
            members
                .get_member(session_id, member_id)
                .ok_or("No such member found".to_string())?;
            Ok(())
        }
    }

    // validate first with validate_message, this only delivers it
    pub async fn send_message(&self, session_id: Uuid, message: ChatMessage) -> Result<(), String> {
        self.manager.broadcast(session_id, message).await
    }
}

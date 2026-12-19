use crate::{
    models::{self, chat::ChatMessage, session},
    services::{chat::connection_manager::ConnectionManager, member_services::MemberService},
};
use tokio::sync::{RwLock, mpsc};
use uuid::Uuid;

pub struct ChatService {
    members: MemberService,
    manager: ConnectionManager,
}

impl ChatService {
    pub fn validate_message(
        &self,
        session_id: Uuid,
        member_id: Uuid,
        message: &ChatMessage,
    ) -> Result<(), String> {
        let content = message.get_message().trim();
        let length = content.chars().count();
        if 0 == length || length > 50 {
            Err("Message too big".to_string())
        } else {
            self.members
                .get_member(session_id, member_id)
                .ok_or("No such member found".to_string())?;
            Ok(())
        }
    }

    pub async fn send_message(
        &self,
        session_id: Uuid,
        member_id: Uuid,
        message: ChatMessage,
    ) -> Result<(), String> {
        self.validate_message(session_id, member_id, &message)?;
        self.manager.broadcast(session_id, message).await?;
        Ok(())
    }
}

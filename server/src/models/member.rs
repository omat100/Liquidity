use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub enum Role {
    Owner,
    Editor,
    Viewer,
}

// user_id is string because it comes from flask
#[derive(Debug, Clone, Serialize)]
pub struct SessionMember {
    pub member_id: Uuid,
    pub user_id: String,
    pub username: String,
    pub session_id: Uuid,
    pub role: Role,
}

impl SessionMember {
    pub fn new(user_id: String, username: String, session_id: Uuid, role: Role) -> Self {
        Self {
            member_id: Uuid::new_v4(),
            user_id,
            username,
            session_id,
            role,
        }
    }

    pub fn is_owner(&self) -> bool {
        self.role == Role::Owner
    }
}

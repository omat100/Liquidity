use uuid::Uuid;

#[derive(Debug, Clone)]
pub enum Role {
    Owner,
    Editor,
    Viewer,
}

#[derive(Debug, Clone)]
pub struct SessionMember {
    pub member_id: Uuid,
    pub user_id: String,
    pub session_id: Uuid,
    pub role: Role,
}

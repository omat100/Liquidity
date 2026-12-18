use uuid::Uuid;

#[derive(Debug, Clone)]
pub enum Role {
    Owner,
    Editor,
    Viewer,
}

// user_id is string because it comes from flask
#[derive(Debug, Clone)]
pub struct SessionMember {
    pub member_id: Uuid,
    pub user_id: String,
    pub session_id: Uuid,
    pub role: Role,
}

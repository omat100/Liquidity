use uuid::Uuid;

#[derive(Debug, Clone)]
pub enum SessionStatus {
    Waiting,
    Active,
    Closed,
}

// owner_id is string because it comes from flask
#[derive(Debug, Clone)]
pub struct Session {
    pub session_id: Uuid,
    pub owner_id: String,
    pub name: String,
    pub status: SessionStatus,
    pub max_players: usize,
}

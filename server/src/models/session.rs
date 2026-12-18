use serde::Serialize;
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub enum SessionStatus {
    Waiting,
    Active,
    Closed,
}

// owner_id is string because it comes from flask
#[derive(Debug, Clone, Serialize)]
pub struct Session {
    pub session_id: Uuid,
    pub owner_id: String,
    pub name: String,
    pub status: SessionStatus,
    pub max_players: usize,
    #[serde(skip)]
    pub park: serde_json::Value, // latest engine snapshot, sent to players when they join
    #[serde(skip)]
    pub game: serde_json::Value, // latest game park from the owner's browser
}

impl Session {
    pub fn new(owner_id: String, name: String) -> Self {
        Self {
            session_id: Uuid::new_v4(),
            owner_id,
            name,
            status: SessionStatus::Waiting,
            max_players: 8,
            park: serde_json::Value::Null,
            game: serde_json::Value::Null,
        }
    }

    pub fn is_full(&self, current_players: usize) -> bool {
        current_players >= self.max_players
    }

    pub fn is_active(&self) -> bool {
        self.status == SessionStatus::Active
    }
}

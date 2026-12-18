use crate::models::session::{self, Session};
use std::collections::HashMap;
use uuid::Uuid;

pub struct SessionService {
    sessions: HashMap<Uuid, Session>,
}

impl SessionService {
    pub fn new() -> Self {
        Self {
            sessions: HashMap::new(),
        }
    }

    pub fn create_session(&mut self, owner_id: String, name: String) -> Uuid {
        let session = Session::new(owner_id, name);
        let session_id = session.session_id;
        self.sessions.insert(session_id, session);
        session_id
    }

    pub fn get_session(&self, session_id: Uuid) -> Option<&Session> {
        self.sessions.get(&session_id)
    }

    pub fn get_session_mut(&mut self, session_id: Uuid) -> Option<&mut Session> {
        self.sessions.get_mut(&session_id)
    }

    pub fn start_session(&mut self, session_id: Uuid) -> Result<(), String> {
        let session = self
            .sessions
            .get_mut(&session_id)
            .ok_or("No Such Session".to_string())?;
        session.status = session::SessionStatus::Active;
        Ok(())
    }

    pub fn end_session(&mut self, session_id: Uuid) -> Result<(), String> {
        let session = self
            .sessions
            .get_mut(&session_id)
            .ok_or("No Such Session".to_string())?;
        session.status = session::SessionStatus::Closed;
        Ok(())
    }

    pub fn remove_session(&mut self, session_id: Uuid) -> Result<(), String> {
        self.sessions
            .remove(&session_id)
            .ok_or("No such Session".to_string())?;
        Ok(())
    }
}

use std::collections::HashMap;
use std::collections::hash_map::Entry;
use tokio::sync::{RwLock, mpsc};
use uuid::Uuid;

pub struct ConnectionManager {
    connections: RwLock<HashMap<Uuid, HashMap<Uuid, mpsc::Sender<String>>>>,
    // Session ID -> Member ID -> Message Sender
}

impl ConnectionManager {
    pub fn new() -> Self {
        Self {
            connections: RwLock::new(HashMap::new()),
        }
    }

    pub async fn register(
        &self,
        session_id: Uuid,
        member_id: Uuid,
        sender: mpsc::Sender<String>,
    ) -> Result<(), String> {
        let mut connections = self.connections.write().await;
        let chat = connections
            .get_mut(&session_id)
            .ok_or("No such session found".to_string())?;
        // chat.insert(member_id, sender);
        match chat.entry(member_id) {
            Entry::Occupied(_) => {
                return Err("Member already exists".to_string());
            }
            Entry::Vacant(entry) => {
                chat.insert(member_id, sender);
            }
        }
        Ok(())
    }
}

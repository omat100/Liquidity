use std::collections::HashMap;
use tokio::sync::{RwLock, mpsc};
use uuid::Uuid;

pub struct ConnectionManager {
    connections: RwLock<HashMap<Uuid, HashMap<Uuid, mpsc::Sender<String>>>>,
    // bahar session ID andar member ID
    // Sender String message hai
}

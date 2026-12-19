use crate::{
    engine::Engine,
    models::{member::Role, session::SessionStatus},
    services::{
        chat::chat_service::ChatService, member_services::MemberService, permission_service::PermissionService,
        session_service::SessionService,
    },
};
use std::{collections::HashMap, sync::Arc};
use tokio::sync::{RwLock, broadcast};
use uuid::Uuid;

pub struct AppState {
    pub sessions: SessionService,
    pub members: MemberService,
    pub permissions: PermissionService,
    pub rooms: HashMap<Uuid, broadcast::Sender<String>>, // session id -> live channel of its players
    pub engines: HashMap<Uuid, Engine>,                  // session id -> its running simulation
    pub online: HashMap<Uuid, Vec<Uuid>>,                // session id -> members connected right now
    pub chat: Arc<ChatService>,
}

impl AppState {
    pub fn new() -> Self {
        Self {
            sessions: SessionService::new(),
            members: MemberService::new(),
            permissions: PermissionService::new(),
            rooms: HashMap::new(),
            engines: HashMap::new(),
            online: HashMap::new(),
            chat: Arc::new(ChatService::new()),
        }
    }
    pub fn add_member(
        &mut self,
        session_id: Uuid,
        user_id: String,
        username: String,
        role: Role,
    ) -> Result<Uuid, String> {
        let session = self
            .sessions
            .get_session(session_id)
            .ok_or("No Session Found")?;
        if session.status == SessionStatus::Closed {
            return Err("Session has ended".to_string());
        }
        if self.members.get_member_count(session_id) >= session.max_players {
            return Err("Session is full".to_string());
        }
        if self.members.is_member(session_id, &user_id) {
            return Err("User is already a member".to_string());
        }
        self.members.add_member(session_id, user_id, username, role)
    }

    pub fn create_session(
        &mut self,
        user_id: String,
        username: String,
        name: String,
    ) -> Result<Uuid, String> {
        let session_id = self.sessions.create_session(user_id.clone(), name);
        self.add_member(session_id, user_id, username, Role::Owner)?;
        self.rooms.insert(session_id, broadcast::channel(256).0);
        Ok(session_id)
    }

    // send a message to everyone connected to the session
    pub fn broadcast(&self, session_id: Uuid, message: serde_json::Value) {
        if let Some(room) = self.rooms.get(&session_id) {
            let _ = room.send(message.to_string());
        }
    }
    pub fn start_session(&mut self, session_id: Uuid, member_id: Uuid) -> Result<(), String> {
        // let member = self
        //     .members
        //     .get_member(session_id, member_id)
        //     .ok_or("No Such member session found");
        if self
            .permissions
            .can_start_session(&self.members, session_id, member_id)
        {
            self.sessions.start_session(session_id)
        } else {
            Err("You cann't start session".to_string())
        }
    }
    pub fn end_session(&mut self, session_id: Uuid, member_id: Uuid) -> Result<(), String> {
        if self
            .permissions
            .can_close_session(&self.members, session_id, member_id)
        {
            self.sessions.end_session(session_id)
        } else {
            Err("You cann't end session".to_string())
        }
    }

    pub fn remove_member(
        &mut self,
        session_id: Uuid,
        member_id: Uuid,
        nikal_member_id: Uuid,
    ) -> Result<(), String> {
        if self
            .permissions
            .can_manage_members(&self.members, session_id, member_id)
        {
            self.members.remove_member(session_id, nikal_member_id)
        } else {
            Err("You can't remove members".to_string())
        }
    }

    pub fn change_role(
        &mut self,
        session_id: Uuid,
        member_id: Uuid,
        badal_member_id: Uuid,
        role: Role,
    ) -> Result<(), String> {
        if self
            .permissions
            .can_change_roles(&self.members, session_id, member_id)
        {
            if role == Role::Owner {
                Err("You cant change ownership".to_string())
            } else {
                self.members.change_role(session_id, badal_member_id, role)
            }
        } else {
            Err("You cant change roles".to_string())
        }
    }
}

pub type SharedState = Arc<RwLock<AppState>>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creator_is_owner_and_users_join_once() {
        let mut state = AppState::new();
        let session_id = state.create_session("a".to_string(), "Ann".to_string(), "park".to_string()).unwrap();
        let owner = state.members.get_member_by_user(session_id, "a").unwrap().clone();
        assert_eq!(owner.role, Role::Owner);
        assert_eq!(owner.username, "Ann");
        assert!(state.rooms.contains_key(&session_id));

        let b = state.add_member(session_id, "b".to_string(), "name".to_string(), Role::Viewer).unwrap();
        assert!(state.add_member(session_id, "b".to_string(), "name".to_string(), Role::Viewer).is_err());
        assert!(!state.permissions.can_edit(&state.members, session_id, b));
        assert!(state.change_role(session_id, owner.member_id, b, Role::Editor).is_ok());
        assert!(state.permissions.can_edit(&state.members, session_id, b));
        assert!(state.start_session(session_id, b).is_err());
    }

    #[test]
    fn full_and_ended_sessions_refuse_players() {
        let mut state = AppState::new();
        let session_id = state.create_session("a".to_string(), "Ann".to_string(), "park".to_string()).unwrap();
        for i in 1..8 {
            state.add_member(session_id, i.to_string(), "name".to_string(), Role::Editor).unwrap();
        }
        assert!(state.add_member(session_id, "late".to_string(), "name".to_string(), Role::Editor).is_err());

        let other = state.create_session("a".to_string(), "Ann".to_string(), "park 2".to_string()).unwrap();
        let owner = state.members.get_member_by_user(other, "a").unwrap().member_id;
        state.end_session(other, owner).unwrap();
        assert!(state.add_member(other, "b".to_string(), "name".to_string(), Role::Editor).is_err());
    }
}

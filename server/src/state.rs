use crate::{
    models::{member::Role, session::Session},
    services::{
        member_services::MemberService, permission_service::PermissionService,
        session_service::SessionService,
    },
};
use std::sync::Arc;
use tokio::sync::RwLock;
use uuid::Uuid;

pub struct AppState {
    pub sessions: SessionService,
    pub members: MemberService,
    pub permissions: PermissionService,
}

impl AppState {
    pub fn new() -> Self {
        Self {
            sessions: SessionService::new(),
            members: MemberService::new(),
            permissions: PermissionService::new(),
        }
    }
    pub fn add_member(
        &mut self,
        session_id: Uuid,
        user_id: String,
        role: Role,
    ) -> Result<Uuid, String> {
        let session = self
            .sessions
            .get_session(session_id)
            .ok_or("No Session Found")?;
        if self.members.get_member_count(session_id) >= session.max_players {
            return Err("Session is full".to_string());
        }
        if self.members.is_member(session_id, &user_id) {
            return Err("User is already a member".to_string());
        }
        self.members.add_member(session_id, user_id, role)
    }

    pub fn create_session(&mut self, user_id: String, name: String) -> Result<Uuid, String> {
        let session_id = self.sessions.create_session(user_id.clone(), name);
        self.add_member(session_id, user_id, Role::Owner)?;
        Ok(session_id)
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

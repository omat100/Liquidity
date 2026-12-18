use crate::models::member::{Role, SessionMember};
use std::collections::HashMap;
use uuid::Uuid;

pub struct MemberService {
    members: HashMap<Uuid, Vec<SessionMember>>, // session id
                                                // value -> all members belonging to the session
}

impl MemberService {
    pub fn new() -> Self {
        Self {
            members: HashMap::new(),
        }
    }

    pub fn add_member(
        &mut self,
        session_id: Uuid,
        user_id: String,
        username: String,
        role: Role,
    ) -> Result<Uuid, String> {
        let member = SessionMember::new(user_id, username, session_id, role);
        let member_id = member.member_id;
        self.members.entry(session_id).or_default().push(member);

        Ok(member_id)
    }

    pub fn remove_member(&mut self, session_id: Uuid, member_id: Uuid) -> Result<(), String> {
        let members = self
            .members
            .get_mut(&session_id)
            .ok_or("No Session found")?;
        let initial_len = members.len();
        members.retain(|x| x.member_id != member_id);
        if members.len() == initial_len {
            return Err("Member not found".to_string());
        }
        Ok(())
    }

    pub fn get_member(&self, session_id: Uuid, member_id: Uuid) -> Option<&SessionMember> {
        let members = self.members.get(&session_id)?;
        members.iter().find(|m| m.member_id == member_id)
    }

    pub fn get_member_by_user(&self, session_id: Uuid, user_id: &str) -> Option<&SessionMember> {
        let members = self.members.get(&session_id)?;
        members.iter().find(|m| m.user_id == user_id)
    }

    pub fn get_members(&self, session_id: Uuid) -> Option<&Vec<SessionMember>> {
        self.members.get(&session_id)
    }

    pub fn is_member(&self, session_id: Uuid, user_id: &str) -> bool {
        self.members.get(&session_id).map_or(false, |members| {
            members.iter().any(|m| m.user_id == user_id)
        })
    }

    pub fn get_member_count(&self, session_id: Uuid) -> usize {
        self.members
            .get(&session_id)
            .map_or(0, |members| members.len())
    }

    pub fn change_role(
        &mut self,
        session_id: Uuid,
        member_id: Uuid,
        role: Role,
    ) -> Result<(), String> {
        let members = self
            .members
            .get_mut(&session_id)
            .ok_or("Session not found".to_string())?;

        let member = members
            .iter_mut()
            .find(|m| m.member_id == member_id)
            .ok_or("Member not found".to_string())?;

        member.role = role;

        Ok(())
    }
}

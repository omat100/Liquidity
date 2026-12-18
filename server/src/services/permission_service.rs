use crate::{models::member::Role, services::member_services::MemberService};
use uuid::Uuid;
pub struct PermissionService;

impl PermissionService {
    pub fn new() -> Self {
        Self
    }
    pub fn can_edit(&self, members: &MemberService, session_id: Uuid, member_id: Uuid) -> bool {
        members
            .get_member(session_id, member_id)
            .map_or(false, |member| {
                member.role == Role::Owner || member.role == Role::Editor
            })
    }

    pub fn can_manage_members(
        &self,
        members: &MemberService,
        session_id: Uuid,
        member_id: Uuid,
    ) -> bool {
        members
            .get_member(session_id, member_id)
            .map_or(false, |member| member.role == Role::Owner)
    }
    pub fn can_start_session(
        &self,
        members: &MemberService,
        session_id: Uuid,
        member_id: Uuid,
    ) -> bool {
        members
            .get_member(session_id, member_id)
            .map_or(false, |member| member.role == Role::Owner)
    }
    pub fn can_close_session(
        &self,
        members: &MemberService,
        session_id: Uuid,
        member_id: Uuid,
    ) -> bool {
        members
            .get_member(session_id, member_id)
            .map_or(false, |member| member.role == Role::Owner)
    }
    pub fn can_change_roles(
        &self,
        members: &MemberService,
        session_id: Uuid,
        member_id: Uuid,
    ) -> bool {
        members
            .get_member(session_id, member_id)
            .map_or(false, |member| member.role == Role::Owner)
    }
}

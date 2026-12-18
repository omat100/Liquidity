use crate::services::{
    member_services::MemberService, permission_services::PermissionService,
    session_services::SessionService,
};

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
}

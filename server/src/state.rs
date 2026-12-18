use crate::services::{
    member_services::MemberService, permission_service::PermissionService,
    session_service::SessionService,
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

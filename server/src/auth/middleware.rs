use axum::{extract::Request, http::StatusCode, middleware::Next, response::Response};
// imported middleware from learning project
use crate::auth::jwt::verify_token;

pub async fn auth_middleware(mut request: Request, next: Next) -> Result<Response, StatusCode> {
    // Extract Authorization header
    let auth_header = request
        .headers()
        .get("Authorization")
        .and_then(|value| value.to_str().ok())
        .ok_or(StatusCode::UNAUTHORIZED)?;

    // Extract Bearer token
    let token = auth_header
        .strip_prefix("Bearer ")
        .ok_or(StatusCode::UNAUTHORIZED)?;

    // Verify JWT
    let claims = verify_token(token).map_err(|_| StatusCode::UNAUTHORIZED)?;

    // Make authenticated user ID available to handlers
    request.extensions_mut().insert(claims.sub);

    Ok(next.run(request).await)
}

use axum::{extract::Request, http::StatusCode, middleware::Next, response::Response};
// imported middleware from learning project
use crate::auth::jwt::{Username, verify_token};

pub async fn auth_middleware(mut request: Request, next: Next) -> Result<Response, StatusCode> {
    // Extract Bearer token, or ?token= for websockets since browsers can't set headers there
    let token = request
        .headers()
        .get("Authorization")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
        .or_else(|| {
            request
                .uri()
                .query()?
                .split('&')
                .find_map(|pair| pair.strip_prefix("token="))
        })
        .ok_or(StatusCode::UNAUTHORIZED)?
        .to_string();

    // Verify JWT
    let claims = verify_token(&token).map_err(|_| StatusCode::UNAUTHORIZED)?;

    // Make authenticated user ID available to handlers
    request.extensions_mut().insert(Username(claims.username));
    request.extensions_mut().insert(claims.sub);

    Ok(next.run(request).await)
}

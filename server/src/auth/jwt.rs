use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode};
use serde::Deserialize;

#[derive(Debug, Deserialize)]
pub struct Claims {
    pub sub: String, // user id
    pub exp: usize,  // over time
    #[serde(rename = "type")] // token type
    pub token_type: String,
    #[serde(default)] // older tokens have no name
    pub username: String,
}

// the player's name from the token, kept apart from the user id String
#[derive(Clone)]
pub struct Username(pub String);

pub fn verify_token(token: &str) -> Result<Claims, String> {
    let env = std::env::var("JWT_SECRET_KEY").map_err(|e| e.to_string())?;
    let token_data = decode::<Claims>(
        token,
        &DecodingKey::from_secret(env.as_bytes()),
        &Validation::new(Algorithm::HS256),
    );
    match token_data {
        Ok(data) => {
            if data.claims.token_type != "access" {
                return Err("Invalid token type".to_string());
            }

            Ok(data.claims)
        }
        Err(e) => Err(e.to_string()),
    }
}

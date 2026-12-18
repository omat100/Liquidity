use serde::Deserialize;

#[derive(Debug, Deserialize)]
pub struct Claims {
    pub sub: String,    // user id
    pub exp: usize,     // over time
    pub r#type: String, // token type
}

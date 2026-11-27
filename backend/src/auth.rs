use anyhow::{bail, Result};
use argon2::{
    password_hash::{rand_core::OsRng, SaltString},
    Argon2, PasswordHash, PasswordHasher, PasswordVerifier,
};
use fred::prelude::*;
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::time::{SystemTime, UNIX_EPOCH};
use uuid::Uuid;
#[derive(Serialize, Deserialize)]
pub struct Claims {
    pub sub: Uuid,
    pub exp: usize,
    pub iat: usize,
    pub iss: String,
    pub aud: String,
}
#[derive(Serialize)]
pub struct Tokens {
    pub access_token: String,
    pub refresh_token: String,
    pub expires_in: u32,
}
pub fn now() -> usize {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as usize
}
pub fn verify(token: &str, key: &str) -> Result<Uuid> {
    let mut validation = Validation::new(Algorithm::HS256);
    validation.set_issuer(&["menocorp"]);
    validation.set_audience(&["meno-desktop"]);
    Ok(decode::<Claims>(
        token,
        &DecodingKey::from_secret(key.as_bytes()),
        &validation,
    )?
    .claims
    .sub)
}
fn refresh_key(token: &str) -> String {
    format!("refresh:{}", hex::encode(Sha256::digest(token.as_bytes())))
}
pub async fn issue(user: Uuid, key: &str, redis: &Client) -> Result<Tokens> {
    let access_token = encode(
        &Header::new(Algorithm::HS256),
        &Claims {
            sub: user,
            exp: now() + 900,
            iat: now(),
            iss: "menocorp".into(),
            aud: "meno-desktop".into(),
        },
        &EncodingKey::from_secret(key.as_bytes()),
    )?;
    let refresh_token = format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple());
    redis
        .set::<(), _, _>(
            refresh_key(&refresh_token),
            user.to_string(),
            Some(Expiration::EX(86400 * 30)),
            None,
            false,
        )
        .await?;
    Ok(Tokens {
        access_token,
        refresh_token,
        expires_in: 900,
    })
}
pub async fn rotate(token: &str, key: &str, redis: &Client) -> Result<Tokens> {
    if token.len() != 64 {
        bail!("invalid refresh token")
    }
    let user: Option<String> = redis.getdel(refresh_key(token)).await?;
    let user = user.ok_or_else(|| anyhow::anyhow!("refresh token expired or reused"))?;
    issue(Uuid::parse_str(&user)?, key, redis).await
}
pub async fn revoke(token: &str, redis: &Client) -> Result<()> {
    if token.len() != 64 {
        bail!("invalid refresh token")
    }
    let _: Option<String> = redis.getdel(refresh_key(token)).await?;
    Ok(())
}
pub async fn password_hash(password: String) -> Result<String> {
    if password.len() < 12 || password.len() > 1024 {
        bail!("password must be 12..1024 bytes")
    }
    tokio::task::spawn_blocking(move || {
        Argon2::default()
            .hash_password(password.as_bytes(), &SaltString::generate(&mut OsRng))
            .map(|h| h.to_string())
            .map_err(|_| anyhow::anyhow!("password hashing failed"))
    })
    .await?
}
pub async fn password_check(password: String, hash: String) -> Result<bool> {
    if password.len() > 1024 {
        return Ok(false);
    }
    tokio::task::spawn_blocking(move || {
        Ok(Argon2::default()
            .verify_password(
                password.as_bytes(),
                &PasswordHash::new(&hash).map_err(|_| anyhow::anyhow!("invalid password hash"))?,
            )
            .is_ok())
    })
    .await?
}
/// Atomic Redis token bucket per user; fails closed if Redis is unavailable.
pub async fn rate_limit(redis: &Client, key: &str, max: i64) -> Result<bool> {
    let count:i64=redis.eval("local t=redis.call('TIME'); local ms=t[1]*1000+math.floor(t[2]/1000); redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',ms-60000); local n=redis.call('ZCARD',KEYS[1]); if n<tonumber(ARGV[1]) then redis.call('ZADD',KEYS[1],ms,ARGV[2]); redis.call('PEXPIRE',KEYS[1],60000); return n+1 end; return n+1",vec![format!("rate:{key}")],vec![max.to_string(),Uuid::new_v4().to_string()]).await?;
    Ok(count <= max)
}

use aes_gcm::{aead::Aead, Aes256Gcm, KeyInit, Nonce};
use anyhow::{bail, Context, Result};
use rand::RngCore;
use sqlx::PgPool;
pub fn seal(plaintext: &str, key: &[u8]) -> Result<(Vec<u8>, Vec<u8>)> {
    if plaintext.is_empty() || plaintext.len() > 4096 || plaintext.chars().any(char::is_control) {
        bail!("invalid secret")
    }
    let cipher =
        Aes256Gcm::new_from_slice(key).map_err(|_| anyhow::anyhow!("invalid master key"))?;
    let mut nonce = [0u8; 12];
    rand::rngs::OsRng.fill_bytes(&mut nonce);
    let ciphertext = cipher
        .encrypt(Nonce::from_slice(&nonce), plaintext.as_bytes())
        .map_err(|_| anyhow::anyhow!("encryption failed"))?;
    Ok((ciphertext, nonce.to_vec()))
}
pub fn unseal(ciphertext: &[u8], nonce: &[u8], key: &[u8]) -> Result<String> {
    if nonce.len() != 12 {
        bail!("invalid nonce")
    }
    let cipher =
        Aes256Gcm::new_from_slice(key).map_err(|_| anyhow::anyhow!("invalid master key"))?;
    let data = cipher
        .decrypt(Nonce::from_slice(nonce), ciphertext)
        .map_err(|_| anyhow::anyhow!("secret authentication failed"))?;
    Ok(String::from_utf8(data)?)
}
pub fn master_key() -> Result<Vec<u8>> {
    let key = hex::decode(
        std::env::var("MENO_SECRETS_MASTER_KEY").context("secret manager key not configured")?,
    )?;
    if key.len() != 32 {
        bail!("master key must be 32 bytes")
    };
    Ok(key)
}
pub async fn provider_key(pool: &PgPool) -> Result<String> {
    let secret =
        sqlx::query!("SELECT ciphertext,nonce FROM provider_secrets WHERE name='video-provider'")
            .fetch_optional(pool)
            .await?;
    if let Some(secret) = secret {
        unseal(&secret.ciphertext, &secret.nonce, &master_key()?)
    } else {
        Ok(std::env::var("DECART_API_KEY").context("provider not configured")?)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn authenticated_encryption_rejects_tampering() {
        let key = [7u8; 32];
        let (mut c, n) = seal("private-api-key", &key).unwrap();
        assert_eq!(unseal(&c, &n, &key).unwrap(), "private-api-key");
        c[0] ^= 1;
        assert!(unseal(&c, &n, &key).is_err());
        assert!(unseal(&c, &n, &[8u8; 32]).is_err());
    }
}

use anyhow::{bail, Context, Result};
use async_trait::async_trait;
use futures_util::StreamExt;
use meno_core::{Frame, Transform};
use serde::{Deserialize, Serialize};
use std::{path::Path, sync::Arc, time::Duration};

pub trait TokenProvider: Send + Sync {
    fn token(&self) -> Result<String>;
}
pub struct KeychainToken;
impl TokenProvider for KeychainToken {
    fn token(&self) -> Result<String> {
        Ok(keyring::Entry::new("com.menocorp.meno", "provider-api-key")?.get_password()?)
    }
}
pub fn store_token(token: &str) -> Result<()> {
    if token.is_empty() || token.len() > 4096 || token.chars().any(char::is_control) {
        bail!("Invalid token");
    }
    keyring::Entry::new("com.menocorp.meno", "provider-api-key")?.set_password(token)?;
    Ok(())
}
pub fn delete_token() -> Result<()> {
    keyring::Entry::new("com.menocorp.meno", "provider-api-key")?.delete_credential()?;
    Ok(())
}
#[derive(Debug)]
pub struct BalanceExhausted;
impl std::fmt::Display for BalanceExhausted {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Credit balance exhausted; session stopped")
    }
}
impl std::error::Error for BalanceExhausted {}
#[derive(Clone, Serialize, Deserialize)]
pub struct Balance {
    pub credits: u64,
    pub estimated_credits_per_minute: u64,
}
/// Proposed MenoCorp protocol, not a claim about Lucy's actual API.
/// No retry of paid POSTs: avoids double debit until server idempotency is agreed.
pub struct Backend {
    client: reqwest::Client,
    base: reqwest::Url,
    token: Arc<dyn TokenProvider>,
    effect: String,
}
impl Backend {
    pub fn new(base: &str, token: Arc<dyn TokenProvider>, effect: &str) -> Result<Self> {
        let base = reqwest::Url::parse(base)?;
        if base.scheme() != "https"
            || base.host_str().is_none()
            || !base.username().is_empty()
            || base.password().is_some()
            || base.query().is_some()
            || base.fragment().is_some()
        {
            bail!("Backend must be an HTTPS origin without credentials, query or fragment");
        }
        Self::build(base, token, effect)
    }
    fn build(base: reqwest::Url, token: Arc<dyn TokenProvider>, effect: &str) -> Result<Self> {
        if effect.is_empty()
            || effect.len() > 64
            || !effect
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
        {
            bail!("Invalid effect identifier");
        }
        Ok(Self {
            client: reqwest::Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .connect_timeout(Duration::from_secs(3))
                .timeout(Duration::from_secs(10))
                .build()?,
            base,
            token,
            effect: effect.into(),
        })
    }
    #[doc(hidden)]
    pub fn for_loopback_test(base: &str, token: Arc<dyn TokenProvider>) -> Result<Self> {
        let base = reqwest::Url::parse(base)?;
        if base.scheme() != "http" || base.host_str() != Some("127.0.0.1") {
            bail!("Test endpoint must be loopback");
        }
        Self::build(base, token, "mock")
    }
    pub async fn balance(&self) -> Result<Balance> {
        let token = self.token.token()?;
        let r = self
            .client
            .get(self.base.join("api/desktop/balance")?)
            .bearer_auth(token)
            .send()
            .await?
            .error_for_status()?;
        let bytes = limited_body(r, 4096).await?;
        Ok(serde_json_from_slice(&bytes)?)
    }
}
fn serde_json_from_slice(data: &[u8]) -> Result<Balance> {
    // Reuse reqwest's re-export-free JSON decoding via serde_json dependency.
    Ok(serde_json::from_slice(data)?)
}
async fn limited_body(response: reqwest::Response, limit: usize) -> Result<Vec<u8>> {
    if response.content_length().is_some_and(|n| n > limit as u64) {
        bail!("Oversized response");
    }
    let mut stream = response.bytes_stream();
    let mut data = Vec::new();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        if data.len() + chunk.len() > limit {
            bail!("Oversized response");
        }
        data.extend_from_slice(&chunk);
    }
    Ok(data)
}
#[async_trait]
impl Transform for Backend {
    async fn apply(&self, mut frame: Frame) -> Result<Frame> {
        frame.validate()?;
        let token = self.token.token()?;
        let response = self
            .client
            .post(self.base.join("api/desktop/frames")?)
            .bearer_auth(token)
            .header("content-type", "application/octet-stream")
            .header("x-frame-width", frame.width)
            .header("x-frame-height", frame.height)
            .header("x-effect", &self.effect)
            .body(frame.rgb.clone())
            .send()
            .await?;
        if response.status() == reqwest::StatusCode::PAYMENT_REQUIRED {
            return Err(BalanceExhausted.into());
        }
        let response = response.error_for_status()?;
        frame.rgb = limited_body(response, frame.rgb.len()).await?.into();
        frame.validate()?;
        Ok(frame)
    }
}
#[derive(Serialize)]
pub struct Job {
    pub id: i64,
    pub started_at: String,
    pub effect: String,
    pub status: String,
}
pub struct Cache(rusqlite::Connection);
impl Cache {
    pub fn open(path: &Path) -> Result<Self> {
        let entry = keyring::Entry::new("com.menocorp.meno", "cache-encryption")?;
        let key = match entry.get_password() {
            Ok(key) => key,
            Err(keyring::Error::NoEntry) => {
                if path.exists() {
                    bail!(
                        "Cache key is missing; restore keychain or explicitly remove the old cache"
                    );
                }
                use rand::RngCore;
                let mut raw = [0u8; 32];
                rand::rngs::OsRng.fill_bytes(&mut raw);
                let key = hex::encode(raw);
                entry.set_password(&key)?;
                key
            }
            Err(e) => return Err(e.into()),
        };
        if key.len() != 64 || !key.bytes().all(|c| c.is_ascii_hexdigit()) {
            bail!("Invalid cache key");
        }
        let db = rusqlite::Connection::open(path)?;
        db.pragma_update(None, "key", format!("x'{key}'"))?;
        let cipher: String = db
            .query_row("PRAGMA cipher_version", [], |r| r.get(0))
            .context("SQLCipher is required")?;
        if cipher.is_empty() {
            bail!("Encryption unavailable");
        }
        db.execute_batch("PRAGMA journal_mode=DELETE; CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY, started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, effect TEXT NOT NULL, status TEXT NOT NULL); CREATE TABLE IF NOT EXISTS balance(id INTEGER PRIMARY KEY CHECK(id=1), credits INTEGER NOT NULL);")?;
        Ok(Self(db))
    }
    pub fn record(&self, effect: &str, status: &str) -> Result<()> {
        self.0.execute(
            "INSERT INTO jobs(effect,status) VALUES (?1,?2)",
            [effect, status],
        )?;
        Ok(())
    }
    pub fn history(&self) -> Result<Vec<Job>> {
        let mut stmt = self.0.prepare(
            "SELECT id, started_at, effect, status FROM jobs ORDER BY id DESC LIMIT 100",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(Job {
                id: r.get(0)?,
                started_at: r.get(1)?,
                effect: r.get(2)?,
                status: r.get(3)?,
            })
        })?;
        Ok(rows.collect::<std::result::Result<Vec<_>, _>>()?)
    }
    pub fn cache_balance(&self, balance: u64) -> Result<()> {
        self.0.execute("INSERT INTO balance(id,credits) VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET credits=excluded.credits", [i64::try_from(balance)?])?;
        Ok(())
    }
}

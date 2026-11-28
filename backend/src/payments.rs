use anyhow::{bail, Context, Result};
use hmac::{Hmac, Mac};
use sha2::Sha256;
use sqlx::{PgPool, Row};
use uuid::Uuid;
/// Verify exact raw Stripe body BEFORE parsing; accepts rotated v1 signatures.
pub fn verify_signature(body: &[u8], header: &str, secret: &str, now: i64) -> Result<()> {
    let mut timestamp = None;
    let mut signatures = Vec::new();
    for item in header.split(',') {
        if let Some((name, value)) = item.trim().split_once('=') {
            match name {
                "t" => timestamp = Some(value.parse::<i64>()?),
                "v1" => signatures.push(value),
                _ => {}
            }
        }
    }
    let timestamp = timestamp.context("missing signature timestamp")?;
    if now.abs_diff(timestamp) > 300 {
        bail!("stale webhook")
    }
    for signature in signatures {
        let Ok(sig) = hex::decode(signature) else {
            continue;
        };
        let mut mac = Hmac::<Sha256>::new_from_slice(secret.as_bytes())?;
        mac.update(timestamp.to_string().as_bytes());
        mac.update(b".");
        mac.update(body);
        if mac.verify_slice(&sig).is_ok() {
            return Ok(());
        }
    }
    bail!("invalid webhook signature")
}
pub async fn apply_paid(
    pool: &PgPool,
    event_id: &str,
    checkout: &str,
    amount: i64,
    currency: &str,
) -> Result<()> {
    if currency != "usd" {
        bail!("unexpected currency")
    }
    let mut tx = pool.begin().await?;
    let purchase = sqlx::query(
        "SELECT id,user_id,credits,amount_cents,status,provider,currency FROM purchases WHERE checkout_id=$1",
    )
    .bind(checkout)
    .fetch_optional(&mut *tx)
    .await?
    .context("unknown checkout")?;
    if purchase.try_get::<String, _>("provider")? != "stripe_test"
        || purchase.try_get::<String, _>("currency")? != "usd"
    {
        bail!("unexpected payment provider")
    }
    let user: Uuid = purchase.try_get("user_id")?;
    let purchase_id: Uuid = purchase.try_get("id")?;
    let credits: i64 = purchase.try_get("credits")?;
    let purchase_amount: i64 = purchase.try_get("amount_cents")?;
    sqlx::query!(
        "SELECT user_id FROM wallets WHERE user_id=$1 FOR UPDATE",
        user
    )
    .fetch_one(&mut *tx)
    .await?;
    let inserted = sqlx::query!(
        "INSERT INTO stripe_events(id) VALUES($1) ON CONFLICT DO NOTHING",
        event_id
    )
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if inserted == 0 {
        tx.commit().await?;
        return Ok(());
    }
    if purchase_amount != amount {
        bail!("unexpected amount")
    }
    // Conditional transition also prevents duplicate distinct event IDs from crediting twice.
    let paid = sqlx::query!(
        "UPDATE purchases SET status='paid' WHERE id=$1 AND status='pending'",
        purchase_id
    )
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if paid == 1 {
        sqlx::query!(
            "INSERT INTO entitlements(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING",
            user
        )
        .execute(&mut *tx)
        .await?;
        sqlx::query!(
            "UPDATE wallets SET available=available+$2,version=version+1 WHERE user_id=$1",
            user,
            credits
        )
        .execute(&mut *tx)
        .await?;
        sqlx::query!("INSERT INTO ledger_entries(user_id,event,available_delta,reserved_delta) VALUES($1,'purchase',$2,0)",user,credits).execute(&mut *tx).await?;
        crate::operations::notify_in_tx(&mut tx, crate::operations::NotificationEvent {
            recipient_id: user,
            event_key: &format!("stripe-payment:{event_id}"),
            event_type: "payment_received",
            title: "Payment confirmed",
            body: &format!("{} Meno credits were added to your wallet.", credits),
            source_type: "purchase",
            source_id: purchase_id,
            details: serde_json::json!({"provider":"stripe_test","amount":amount,"currency":"usd"}),
        })
        .await?;
        sqlx::query!("SELECT pg_notify('wallet_changed',$1)", user.to_string())
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(())
}
pub async fn checkout(
    pool: &PgPool,
    http: &reqwest::Client,
    user: Uuid,
    key: &str,
    pack_id: &str,
    stripe_key: &str,
    return_origin: &str,
) -> Result<String> {
    if key.is_empty() || key.len() > 128 || !key.bytes().all(|b| b.is_ascii_graphic()) {
        bail!("invalid idempotency key")
    }
    let pack = sqlx::query!(
        "SELECT amount_cents,credits,name FROM credit_packs WHERE id=$1 AND active",
        pack_id
    )
    .fetch_optional(pool)
    .await?
    .context("unknown credit pack")?;
    let id = Uuid::new_v4();
    let row=sqlx::query!("INSERT INTO purchases(id,user_id,idempotency_key,amount_cents,credits,pack_id) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(user_id,idempotency_key) DO UPDATE SET idempotency_key=EXCLUDED.idempotency_key RETURNING id,checkout_id,pack_id,amount_cents,credits,(created_at < now() - interval '23 hours') AS \"retry_expired!\"",id,user,key,pack.amount_cents,pack.credits,pack_id).fetch_one(pool).await?;
    if row.pack_id.as_deref() != Some(pack_id) {
        bail!("idempotency key conflicts with another pack")
    }
    if let Some(checkout_id) = &row.checkout_id {
        if !checkout_id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_')
        {
            bail!("invalid persisted checkout id")
        }
        let existing: serde_json::Value = http
            .get(format!(
                "https://api.stripe.com/v1/checkout/sessions/{checkout_id}"
            ))
            .bearer_auth(stripe_key)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        if existing["payment_status"] == "paid" {
            bail!("purchase already completed; refresh your balance")
        }
        let url = existing["url"]
            .as_str()
            .context("checkout is no longer available")?;
        if !url.starts_with("https://checkout.stripe.com/") {
            bail!("unexpected checkout URL")
        }
        return Ok(url.to_string());
    }
    if row.retry_expired {
        bail!("checkout recovery requires reconciliation; no new charge was created")
    }
    // The Stripe key is based on the persisted purchase ID, so an ambiguous HTTP failure can be retried safely.
    let response = http
        .post("https://api.stripe.com/v1/checkout/sessions")
        .bearer_auth(stripe_key)
        .header("Idempotency-Key", format!("meno-{}", row.id))
        .form(&[
            ("mode", "payment".to_string()),
            ("success_url", format!("{return_origin}/billing/success")),
            ("cancel_url", format!("{return_origin}/billing/cancel")),
            ("line_items[0][price_data][currency]", "usd".into()),
            (
                "line_items[0][price_data][unit_amount]",
                row.amount_cents.to_string(),
            ),
            (
                "line_items[0][price_data][product_data][name]",
                format!("Meno {} credits", row.credits),
            ),
            ("line_items[0][quantity]", "1".into()),
            ("metadata[purchase_id]", row.id.to_string()),
        ])
        .send()
        .await?
        .error_for_status()?;
    let response: serde_json::Value = response.json().await?;
    let checkout = response["id"].as_str().context("missing checkout id")?;
    let url = response["url"]
        .as_str()
        .context("missing checkout URL")?
        .to_string();
    if !url.starts_with("https://checkout.stripe.com/") {
        bail!("unexpected checkout URL")
    }
    sqlx::query!("UPDATE purchases SET checkout_id=$2 WHERE id=$1 AND (checkout_id IS NULL OR checkout_id=$2)",row.id,checkout).execute(pool).await?;
    Ok(url)
}

/// Notch Pay checkout is sandbox-only until Meno's production service gate is lifted.
pub struct NotchPay {
    pub api_key: String,
    pub webhook_hash: String,
    pub origin: String,
}

impl NotchPay {
    pub fn from_env() -> Option<Self> {
        let api_key = std::env::var("NOTCHPAY_API_KEY").ok()?;
        let webhook_hash = std::env::var("NOTCHPAY_WEBHOOK_HASH").ok()?;
        let origin = reqwest::Url::parse(&std::env::var("MENO_PUBLIC_ORIGIN").ok()?).ok()?;
        if !api_key.starts_with("test_")
            || api_key.len() <= 5
            || webhook_hash.trim().is_empty()
            || origin.scheme() != "https"
            || origin.host_str().is_none()
            || !origin.username().is_empty()
            || origin.password().is_some()
            || origin.path() != "/"
            || origin.query().is_some()
            || origin.fragment().is_some()
        {
            return None;
        }
        Some(Self {
            api_key,
            webhook_hash,
            origin: origin
                .origin()
                .ascii_serialization()
                .trim_end_matches('/')
                .to_string(),
        })
    }
}

pub fn verify_notchpay_signature(body: &[u8], signature: &str, hash_key: &str) -> Result<()> {
    let supplied = hex::decode(signature.trim()).context("invalid Notch Pay signature encoding")?;
    let mut mac = Hmac::<Sha256>::new_from_slice(hash_key.as_bytes())?;
    mac.update(body);
    mac.verify_slice(&supplied)
        .map_err(|_| anyhow::anyhow!("invalid Notch Pay signature"))
}

pub async fn notchpay_checkout(
    pool: &PgPool,
    http: &reqwest::Client,
    user: Uuid,
    key: &str,
    pack_id: &str,
    config: &NotchPay,
) -> Result<String> {
    if key.is_empty() || key.len() > 128 || !key.bytes().all(|b| b.is_ascii_graphic()) {
        bail!("invalid idempotency key")
    }
    let pack = sqlx::query("SELECT amount_xaf,credits,name,active FROM credit_packs WHERE id=$1")
        .bind(pack_id)
        .fetch_optional(pool)
        .await?
        .context("unknown credit pack")?;
    let pack_amount = pack
        .try_get::<Option<i64>, _>("amount_xaf")?
        .context("XAF price is not configured for this pack")?;
    let credits: i64 = pack.try_get("credits")?;
    let name: String = pack.try_get("name")?;
    let email: String = sqlx::query_scalar("SELECT email FROM users WHERE id=$1")
        .bind(user)
        .fetch_one(pool)
        .await?;
    let existing = sqlx::query(
        "SELECT id,provider,currency,pack_id,provider_reference,authorization_url,status,amount_cents,credits FROM purchases WHERE user_id=$1 AND idempotency_key=$2",
    )
    .bind(user)
    .bind(key)
    .fetch_optional(pool)
    .await?;
    let row = if let Some(row) = existing {
        if row.try_get::<String, _>("provider")? != "notchpay"
            || row.try_get::<String, _>("currency")? != "xaf"
            || row.try_get::<Option<String>, _>("pack_id")?.as_deref() != Some(pack_id)
        {
            bail!("idempotency key conflicts with another purchase")
        }
        row
    } else {
        if !pack.try_get::<bool, _>("active")? {
            bail!("credit pack is not available")
        }
        let id = Uuid::new_v4();
        let reference = format!("meno_{}", Uuid::new_v4().simple());
        sqlx::query(
            "INSERT INTO purchases(id,user_id,idempotency_key,amount_cents,credits,pack_id,provider,currency,provider_reference) VALUES($1,$2,$3,$4,$5,$6,'notchpay','xaf',$7) ON CONFLICT(user_id,idempotency_key) DO NOTHING",
        )
        .bind(id)
        .bind(user)
        .bind(key)
        .bind(pack_amount)
        .bind(credits)
        .bind(pack_id)
        .bind(reference)
        .execute(pool)
        .await?;
        sqlx::query(
            "SELECT id,provider,currency,pack_id,provider_reference,authorization_url,status,amount_cents,credits FROM purchases WHERE user_id=$1 AND idempotency_key=$2",
        )
        .bind(user)
        .bind(key)
        .fetch_one(pool)
        .await?
    };
    if row.try_get::<String, _>("status")? == "paid" {
        bail!("purchase already completed; refresh your balance")
    }
    // A retry must always re-use the original price and credit snapshot, even if an admin
    // changed the pack after the first checkout attempt.
    let amount: i64 = row.try_get("amount_cents")?;
    if let Some(url) = row.try_get::<Option<String>, _>("authorization_url")? {
        return Ok(url);
    }
    let reference: String = row
        .try_get::<Option<String>, _>("provider_reference")?
        .context("missing Notch Pay reference")?;
    let callback = format!("{}/billing/notchpay", config.origin);
    let response: serde_json::Value = http
        .post("https://api.notchpay.co/payments")
        .header("Authorization", &config.api_key)
        .json(&serde_json::json!({
            "amount": amount,
            "currency": "XAF",
            "customer": { "email": email },
            "description": format!("Meno {name} credits"),
            "callback": callback,
            "reference": reference,
        }))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let url = response["authorization_url"]
        .as_str()
        .context("Notch Pay response omitted authorization URL")?;
    let parsed = reqwest::Url::parse(url)?;
    if parsed.scheme() != "https"
        || parsed.host_str() != Some("pay.notchpay.co")
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        bail!("unexpected Notch Pay authorization URL")
    }
    let response_ref = response["transaction"]["reference"]
        .as_str()
        .context("Notch Pay response omitted payment reference")?;
    let response_amount = response["transaction"]["amount"]
        .as_i64()
        .context("Notch Pay response omitted amount")?;
    let response_currency = response["transaction"]["currency"]
        .as_str()
        .context("Notch Pay response omitted currency")?;
    if response_ref != reference || response_amount != amount || response_currency != "XAF" {
        bail!("Notch Pay response did not match the purchase")
    }
    let payment_id = response["transaction"]["id"]
        .as_str()
        .context("Notch Pay response omitted payment ID")?;
    let updated = sqlx::query(
        "UPDATE purchases SET authorization_url=$2,provider_payment_id=$3,status='processing' WHERE id=$1 AND status IN ('pending','processing') AND (provider_payment_id IS NULL OR provider_payment_id=$3)",
    )
    .bind(row.try_get::<Uuid, _>("id")?)
    .bind(url)
    .bind(payment_id)
    .execute(pool)
    .await?;
    if updated.rows_affected() != 1 {
        bail!("Notch Pay payment could not be bound to this purchase")
    }
    Ok(url.to_string())
}

/// The provider response is fetched server-side for both the signed webhook and customer return.
pub async fn verify_notchpay_reference(
    http: &reqwest::Client,
    config: &NotchPay,
    reference: &str,
) -> Result<serde_json::Value> {
    if reference.len() != 37
        || !reference.starts_with("meno_")
        || !reference[5..].bytes().all(|b| b.is_ascii_hexdigit())
    {
        bail!("invalid Notch Pay reference")
    }
    let response: serde_json::Value = http
        .get(format!("https://api.notchpay.co/payments/{reference}"))
        .header("Authorization", &config.api_key)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let transaction = response
        .get("transaction")
        .context("Notch Pay response omitted transaction")?;
    if transaction["reference"].as_str() != Some(reference) {
        bail!("Notch Pay reference mismatch")
    }
    Ok(transaction.clone())
}

pub struct NotchPayEvent<'a> {
    pub event_key: &'a str,
    pub event_type: &'a str,
    pub payment_id: &'a str,
    pub reference: &'a str,
    pub amount: i64,
    pub currency: &'a str,
    pub status: &'a str,
    pub payload_sha256: &'a str,
}

pub async fn apply_notchpay_event(pool: &PgPool, event: NotchPayEvent<'_>) -> Result<()> {
    let NotchPayEvent {
        event_key,
        event_type,
        payment_id,
        reference,
        amount,
        currency,
        status,
        payload_sha256,
    } = event;
    if event_key.is_empty()
        || event_key.len() > 512
        || event_type.len() > 128
        || payment_id.len() > 128
    {
        bail!("invalid Notch Pay event")
    }
    let mut tx = pool.begin().await?;
    let purchase = sqlx::query(
        "SELECT id,user_id,credits,amount_cents,currency,status,provider_payment_id FROM purchases WHERE provider='notchpay' AND provider_reference=$1 FOR UPDATE",
    )
    .bind(reference)
    .fetch_optional(&mut *tx)
    .await?
    .context("unknown Notch Pay purchase")?;
    if purchase.try_get::<i64, _>("amount_cents")? != amount
        || purchase.try_get::<String, _>("currency")? != currency.to_ascii_lowercase()
        || purchase
            .try_get::<Option<String>, _>("provider_payment_id")?
            .as_deref()
            != Some(payment_id)
    {
        bail!("Notch Pay amount or currency mismatch")
    }
    let inserted = sqlx::query(
        "INSERT INTO notchpay_events(event_key,event_type,payment_id,reference,payload_sha256) VALUES($1,$2,$3,$4,$5) ON CONFLICT(event_key) DO NOTHING",
    )
    .bind(event_key)
    .bind(event_type)
    .bind(payment_id)
    .bind(reference)
    .bind(payload_sha256)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if inserted == 0 {
        tx.commit().await?;
        return Ok(());
    }
    let purchase_id: Uuid = purchase.try_get("id")?;
    let user: Uuid = purchase.try_get("user_id")?;
    let credits: i64 = purchase.try_get("credits")?;
    let current: String = purchase.try_get("status")?;
    match status {
        "complete" if current != "paid" => {
            let transitioned = sqlx::query("UPDATE purchases SET status='paid' WHERE id=$1 AND status IN ('pending','processing')")
                .bind(purchase_id).execute(&mut *tx).await?;
            if transitioned.rows_affected() != 1 {
                tx.commit().await?;
                return Ok(());
            }
            sqlx::query("SELECT user_id FROM wallets WHERE user_id=$1 FOR UPDATE")
                .bind(user)
                .fetch_one(&mut *tx)
                .await?;
            sqlx::query(
                "INSERT INTO entitlements(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING",
            )
            .bind(user)
            .execute(&mut *tx)
            .await?;
            sqlx::query(
                "UPDATE wallets SET available=available+$2,version=version+1 WHERE user_id=$1",
            )
            .bind(user)
            .bind(credits)
            .execute(&mut *tx)
            .await?;
            sqlx::query("INSERT INTO ledger_entries(user_id,event,available_delta,reserved_delta) VALUES($1,'purchase',$2,0)")
                .bind(user).bind(credits).execute(&mut *tx).await?;
            sqlx::query("SELECT pg_notify('wallet_changed',$1)")
                .bind(user.to_string())
                .execute(&mut *tx)
                .await?;
            crate::operations::notify_in_tx(&mut tx, crate::operations::NotificationEvent {
                recipient_id: user,
                event_key: &format!("notchpay-payment:{event_key}"),
                event_type: "payment_received",
                title: "Payment confirmed",
                body: &format!("{credits} Meno credits were added to your wallet."),
                source_type: "purchase",
                source_id: purchase_id,
                details: serde_json::json!({"provider":"notchpay","amount":amount,"currency":"xaf"}),
            })
            .await?;
        }
        "failed" | "canceled" | "expired" if current != "paid" => {
            let changed = sqlx::query(
                "UPDATE purchases SET status=$2 WHERE id=$1 AND status IN ('pending','processing')",
            )
            .bind(purchase_id)
            .bind(status)
            .execute(&mut *tx)
            .await?
            .rows_affected();
            if changed == 1 {
                crate::operations::notify_in_tx(&mut tx, crate::operations::NotificationEvent {
                    recipient_id: user,
                    event_key: &format!("notchpay-status:{event_key}"),
                    event_type: "payment_failed",
                    title: "Local payment did not complete",
                    body: "No credits were added. Start a new checkout from your Meno wallet if you want to try again.",
                    source_type: "purchase",
                    source_id: purchase_id,
                    details: serde_json::json!({"provider":"notchpay","status":status,"amount":amount,"currency":"xaf"}),
                }).await?;
            }
        }
        _ => {}
    }
    tx.commit().await?;
    Ok(())
}

pub(crate) struct TestCheckout {
    pub key: String,
    pub origin: String,
}

impl TestCheckout {
    pub fn from_env() -> Option<Self> {
        let key = std::env::var("STRIPE_SECRET_KEY").ok()?;
        let webhook = std::env::var("STRIPE_WEBHOOK_SECRET").ok()?;
        let origin = reqwest::Url::parse(&std::env::var("MENO_PUBLIC_ORIGIN").ok()?).ok()?;
        if !key.starts_with("sk_test_")
            || key.len() <= 8
            || !webhook.starts_with("whsec_")
            || webhook.len() <= 6
            || origin.scheme() != "https"
            || origin.host_str().is_none()
            || !origin.username().is_empty()
            || origin.password().is_some()
            || origin.path() != "/"
            || origin.query().is_some()
            || origin.fragment().is_some()
        {
            return None;
        }
        Some(Self {
            key,
            origin: origin.origin().ascii_serialization(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn notchpay_signature_authenticates_the_exact_body() {
        let body = br#"{"type":"payment.complete","data":{"reference":"meno_example"}}"#;
        let mut mac = Hmac::<Sha256>::new_from_slice(b"notch-hook-secret").unwrap();
        mac.update(body);
        let signature = hex::encode(mac.finalize().into_bytes());
        assert!(verify_notchpay_signature(body, &signature, "notch-hook-secret").is_ok());
        assert!(verify_notchpay_signature(
            b"{\"type\":\"payment.failed\"}",
            &signature,
            "notch-hook-secret"
        )
        .is_err());
        assert!(verify_notchpay_signature(body, &signature, "wrong-secret").is_err());
    }
    #[test]
    fn signature_rejects_tampering_and_replay() {
        let body = b"{\"type\":\"test\"}";
        let mut mac = Hmac::<Sha256>::new_from_slice(b"secret").unwrap();
        mac.update(b"1000.");
        mac.update(body);
        let signature = hex::encode(mac.finalize().into_bytes());
        let header = format!("t=1000,v1={signature}");
        assert!(verify_signature(body, &header, "secret", 1000).is_ok());
        assert!(verify_signature(b"{}", &header, "secret", 1000).is_err());
        assert!(verify_signature(body, &header, "secret", 1301).is_err());
    }
}

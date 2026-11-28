use crate::{auth, ledger, payments};
use axum::{
    body::Bytes,
    extract::{
        ws::{Message, WebSocket},
        Path, State, WebSocketUpgrade,
    },
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use fred::prelude::*;
use meno_shared::ReserveRequest;
use serde::Deserialize;
use sha2::Digest;
use sqlx::{postgres::PgListener, PgPool};
use std::{sync::Arc, time::Duration};
use tokio::sync::{broadcast, Semaphore};
use uuid::Uuid;
#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub redis: Client,
    pub jwt_key: Arc<String>,
    pub http: reqwest::Client,
    pub updates: broadcast::Sender<Uuid>,
    pub hash_slots: Arc<Semaphore>,
    pub streams: Arc<Semaphore>,
}
pub struct ApiError(pub StatusCode, pub &'static str);
impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, Json(serde_json::json!({"error":self.1}))).into_response()
    }
}
type ApiResult<T> = Result<T, ApiError>;
fn internal(_: impl std::fmt::Display) -> ApiError {
    ApiError(StatusCode::INTERNAL_SERVER_ERROR, "operation failed")
}
pub fn user(headers: &HeaderMap, key: &str) -> ApiResult<Uuid> {
    let token = headers
        .get("authorization")
        .and_then(|s| s.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .ok_or(ApiError(
            StatusCode::UNAUTHORIZED,
            "authentication required",
        ))?;
    auth::verify(token, key).map_err(|_| ApiError(StatusCode::UNAUTHORIZED, "invalid access token"))
}
pub async fn authorize(s: &AppState, h: &HeaderMap) -> ApiResult<Uuid> {
    let user = user(h, &s.jwt_key)?;
    let account = sqlx::query!("SELECT suspended FROM users WHERE id=$1", user)
        .fetch_optional(&s.pool)
        .await
        .map_err(internal)?
        .ok_or(ApiError(StatusCode::UNAUTHORIZED, "account not found"))?;
    if account.suspended {
        return Err(ApiError(StatusCode::FORBIDDEN, "account suspended"));
    }
    if !auth::rate_limit(&s.redis, &user.to_string(), 120)
        .await
        .map_err(internal)?
    {
        return Err(ApiError(
            StatusCode::TOO_MANY_REQUESTS,
            "rate limit exceeded",
        ));
    }
    Ok(user)
}
fn idem(h: &HeaderMap) -> ApiResult<&str> {
    h.get("idempotency-key")
        .and_then(|s| s.to_str().ok())
        .ok_or(ApiError(
            StatusCode::BAD_REQUEST,
            "Idempotency-Key required",
        ))
}
pub fn router(state: AppState) -> Router {
    Router::new()
        .merge(crate::commerce::routes())
        .merge(crate::operations::routes())
        .route("/health", get(|| async { "ok" }))
        .route("/api/v1/auth/register", post(register))
        .route("/api/v1/auth/login", post(login))
        .route("/api/v1/auth/refresh", post(refresh))
        .route("/api/v1/auth/logout", post(logout))
        .route("/api/v1/balance", get(get_balance))
        .route("/api/v1/balance/stream", get(balance_stream))
        .route("/api/v1/reservations", post(reserve))
        .route("/api/v1/reservations/{id}", get(get_reservation))
        .route("/api/v1/purchases", post(purchase))
        .route("/api/v1/stripe/webhook", post(webhook))
        .route("/api/v1/notchpay/purchases", post(notchpay_purchase))
        .route("/api/v1/notchpay/webhook", post(notchpay_webhook))
        .route("/api/v1/notchpay/verify", post(notchpay_verify_return))
        .route("/api/v1/realtime-token", post(admin_realtime_token))
        .route("/api/realtime-token", post(local_token))
        .layer(axum::extract::DefaultBodyLimit::max(65536))
        .with_state(state)
}
#[derive(Deserialize)]
struct Credentials {
    email: String,
    password: String,
}
async fn auth_limit(s: &AppState) -> ApiResult<()> {
    // Global cap protects Argon2 work in this prototype; edge must add per-IP limits in production.
    if !auth::rate_limit(&s.redis, "auth-global", 30)
        .await
        .map_err(internal)?
    {
        return Err(ApiError(
            StatusCode::TOO_MANY_REQUESTS,
            "authentication rate limit",
        ));
    }
    Ok(())
}
async fn register(
    State(s): State<AppState>,
    Json(c): Json<Credentials>,
) -> ApiResult<Json<auth::Tokens>> {
    auth_limit(&s).await?;
    let email = c.email.trim().to_lowercase();
    if email.len() > 254 || !email.contains('@') || email.chars().any(char::is_control) {
        return Err(ApiError(StatusCode::BAD_REQUEST, "invalid email"));
    }
    let permit = s
        .hash_slots
        .clone()
        .try_acquire_owned()
        .map_err(|_| ApiError(StatusCode::TOO_MANY_REQUESTS, "authentication busy"))?;
    let hash = auth::password_hash(c.password)
        .await
        .map_err(|_| ApiError(StatusCode::BAD_REQUEST, "password must be 12..1024 bytes"))?;
    drop(permit);
    let mut tx = s.pool.begin().await.map_err(internal)?;
    let id = Uuid::new_v4();
    sqlx::query!(
        "INSERT INTO users(id,email,password_hash) VALUES($1,$2,$3)",
        id,
        email,
        hash
    )
    .execute(&mut *tx)
    .await
    .map_err(|_| ApiError(StatusCode::CONFLICT, "registration unavailable"))?;
    sqlx::query!("INSERT INTO wallets(user_id) VALUES($1)", id)
        .execute(&mut *tx)
        .await
        .map_err(internal)?;
    tx.commit().await.map_err(internal)?;
    let welcome_http = s.http.clone();
    tokio::spawn(async move {
        crate::email::send_template_email(welcome_http, email, crate::email::EmailTemplate::Welcome).await;
    });
    Ok(Json(
        auth::issue(id, &s.jwt_key, &s.redis)
            .await
            .map_err(internal)?,
    ))
}
async fn login(
    State(s): State<AppState>,
    Json(c): Json<Credentials>,
) -> ApiResult<Json<auth::Tokens>> {
    auth_limit(&s).await?;
    let email = c.email.trim().to_lowercase();
    let row = sqlx::query!("SELECT id,password_hash FROM users WHERE email=$1", email)
        .fetch_optional(&s.pool)
        .await
        .map_err(internal)?;
    let permit = s
        .hash_slots
        .clone()
        .try_acquire_owned()
        .map_err(|_| ApiError(StatusCode::TOO_MANY_REQUESTS, "authentication busy"))?;
    // Fixed valid Argon2 hash makes unknown-account checks perform a comparable password verification.
    let fallback="$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$LUVMdT10I6wY9w7Y0p6z5JwEjJrT8CkDSj9WBJ1Q4KY";
    let valid = auth::password_check(
        c.password,
        row.as_ref()
            .map(|r| r.password_hash.clone())
            .unwrap_or(fallback.into()),
    )
    .await
    .map_err(internal)?;
    drop(permit);
    let row = row
        .filter(|_| valid)
        .ok_or(ApiError(StatusCode::UNAUTHORIZED, "invalid credentials"))?;
    Ok(Json(
        auth::issue(row.id, &s.jwt_key, &s.redis)
            .await
            .map_err(internal)?,
    ))
}
#[derive(Deserialize)]
struct Refresh {
    refresh_token: String,
}
async fn refresh(
    State(s): State<AppState>,
    Json(r): Json<Refresh>,
) -> ApiResult<Json<auth::Tokens>> {
    auth_limit(&s).await?;
    Ok(Json(
        auth::rotate(&r.refresh_token, &s.jwt_key, &s.redis)
            .await
            .map_err(|_| ApiError(StatusCode::UNAUTHORIZED, "invalid refresh token"))?,
    ))
}
async fn logout(State(s): State<AppState>, Json(r): Json<Refresh>) -> ApiResult<StatusCode> {
    auth::revoke(&r.refresh_token, &s.redis)
        .await
        .map_err(|_| ApiError(StatusCode::BAD_REQUEST, "invalid refresh token"))?;
    Ok(StatusCode::NO_CONTENT)
}
async fn get_balance(
    State(s): State<AppState>,
    h: HeaderMap,
) -> ApiResult<Json<meno_shared::Balance>> {
    let user = authorize(&s, &h).await?;
    Ok(Json(
        ledger::balance(&s.pool, user).await.map_err(internal)?,
    ))
}
async fn reserve(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(r): Json<ReserveRequest>,
) -> ApiResult<Json<meno_shared::Reservation>> {
    let user = authorize(&s, &h).await?;
    let result = ledger::reserve(&s.pool, user, idem(&h)?, &r)
        .await
        .map_err(reserve_error)?;
    Ok(Json(result))
}

fn reserve_error(error: ledger::ReserveError) -> ApiError {
    use ledger::ReserveError as Reserve;
    match error {
        Reserve::InsufficientCredits => {
            ApiError(StatusCode::PAYMENT_REQUIRED, "insufficient credits")
        }
        Reserve::IdempotencyConflict => ApiError(StatusCode::CONFLICT, "idempotency conflict"),
        Reserve::AccountNotFound => ApiError(StatusCode::NOT_FOUND, "account not found"),
        Reserve::InvalidIdempotencyKey
        | Reserve::InvalidDuration
        | Reserve::InvalidReservation
        | Reserve::UnknownModel => ApiError(StatusCode::BAD_REQUEST, "invalid reservation"),
        Reserve::Database(error) => internal(error),
    }
}

#[cfg(test)]
mod reservation_error_tests {
    use super::{ledger::ReserveError, reserve_error};
    use axum::http::StatusCode;

    #[test]
    fn maps_domain_failures_to_stable_http_statuses() {
        assert_eq!(
            reserve_error(ReserveError::InsufficientCredits).0,
            StatusCode::PAYMENT_REQUIRED
        );
        assert_eq!(
            reserve_error(ReserveError::IdempotencyConflict).0,
            StatusCode::CONFLICT
        );
        assert_eq!(
            reserve_error(ReserveError::AccountNotFound).0,
            StatusCode::NOT_FOUND
        );
        for error in [
            ReserveError::InvalidIdempotencyKey,
            ReserveError::InvalidDuration,
            ReserveError::InvalidReservation,
            ReserveError::UnknownModel,
        ] {
            assert_eq!(reserve_error(error).0, StatusCode::BAD_REQUEST);
        }
    }
}
async fn get_reservation(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<meno_shared::Reservation>> {
    let user = authorize(&s, &h).await?;
    let r=sqlx::query!("SELECT id,user_id,model,reserved,consumed,status,duration_seconds FROM reservations WHERE id=$1 AND user_id=$2",id,user).fetch_optional(&s.pool).await.map_err(internal)?.ok_or(ApiError(StatusCode::NOT_FOUND,"reservation not found"))?;
    Ok(Json(meno_shared::Reservation {
        id: r.id,
        user_id: r.user_id,
        model: r.model,
        reserved: r.reserved,
        consumed: r.consumed,
        status: r.status,
        duration_seconds: r.duration_seconds,
    }))
}
async fn balance_stream(
    State(s): State<AppState>,
    h: HeaderMap,
    ws: WebSocketUpgrade,
) -> ApiResult<Response> {
    let user = authorize(&s, &h).await?;
    let expiry = h
        .get("authorization")
        .and_then(|h| h.to_str().ok())
        .and_then(|h| h.strip_prefix("Bearer "))
        .and_then(|t| {
            jsonwebtoken::decode::<auth::Claims>(
                t,
                &jsonwebtoken::DecodingKey::from_secret(s.jwt_key.as_bytes()),
                &jsonwebtoken::Validation::new(jsonwebtoken::Algorithm::HS256),
            )
            .ok()
        })
        .map(|d| d.claims.exp)
        .unwrap_or(auth::now() + 60);
    let permit = s
        .streams
        .clone()
        .try_acquire_owned()
        .map_err(|_| ApiError(StatusCode::SERVICE_UNAVAILABLE, "stream capacity reached"))?;
    Ok(ws.on_upgrade(move |socket| async move {
        let _permit = permit;
        push_balance(socket, s, user, expiry).await
    }))
}
async fn push_balance(mut socket: WebSocket, s: AppState, user: Uuid, expiry: usize) {
    let mut updates = s.updates.subscribe();
    let mut version = -1;
    let timeout = tokio::time::sleep(Duration::from_secs(
        expiry.saturating_sub(auth::now()) as u64
    ));
    tokio::pin!(timeout);
    loop {
        let Ok(balance) = ledger::balance(&s.pool, user).await else {
            break;
        };
        if balance.version != version {
            version = balance.version;
            let Ok(json) = serde_json::to_string(&balance) else {
                break;
            };
            if tokio::time::timeout(
                Duration::from_secs(5),
                socket.send(Message::Text(json.into())),
            )
            .await
            .map_or(true, |r| r.is_err())
            {
                break;
            }
        }
        loop {
            tokio::select! {
             _=&mut timeout=>return,
             message=socket.recv()=>match message{Some(Ok(Message::Close(_)))|None|Some(Err(_))=>return,_=>{}},
             update=updates.recv()=>match update{Ok(id)if id==user=>break,Err(broadcast::error::RecvError::Lagged(_))=>break,Err(_)=>return,_=>{}}
            }
        }
    }
}
pub async fn listen_wallets(pool: &PgPool, updates: broadcast::Sender<Uuid>) -> anyhow::Result<()> {
    let mut listener = PgListener::connect_with(pool).await?;
    listener.listen("wallet_changed").await?;
    loop {
        let notification = listener.recv().await?;
        if let Ok(id) = notification.payload().parse() {
            let _ = updates.send(id);
        }
    }
}
#[derive(Deserialize)]
struct PurchaseRequest {
    pack_id: String,
}
async fn purchase(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(request): Json<PurchaseRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let user = authorize(&s, &h).await?;
    let checkout = payments::TestCheckout::from_env().ok_or(ApiError(
        StatusCode::SERVICE_UNAVAILABLE,
        "Stripe test checkout is unavailable",
    ))?;
    let url = payments::checkout(
        &s.pool,
        &s.http,
        user,
        idem(&h)?,
        &request.pack_id,
        &checkout.key,
        &checkout.origin,
    )
    .await
    .map_err(internal)?;
    Ok(Json(serde_json::json!({"url":url})))
}
async fn webhook(State(s): State<AppState>, h: HeaderMap, body: Bytes) -> ApiResult<StatusCode> {
    let secret = std::env::var("STRIPE_WEBHOOK_SECRET")
        .ok()
        .filter(|value| value.starts_with("whsec_") && value.len() > 6)
        .ok_or(ApiError(
            StatusCode::SERVICE_UNAVAILABLE,
            "Stripe is not configured",
        ))?;
    let signature = h
        .get("stripe-signature")
        .and_then(|h| h.to_str().ok())
        .ok_or(ApiError(StatusCode::BAD_REQUEST, "missing signature"))?;
    payments::verify_signature(&body, signature, &secret, auth::now() as i64)
        .map_err(|_| ApiError(StatusCode::BAD_REQUEST, "invalid signature"))?;
    let event: serde_json::Value = serde_json::from_slice(&body)
        .map_err(|_| ApiError(StatusCode::BAD_REQUEST, "invalid event"))?;
    if event["livemode"] != false {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            "expected a Stripe test event",
        ));
    }
    if matches!(
        event["type"].as_str(),
        Some("checkout.session.completed" | "checkout.session.async_payment_succeeded")
    ) && event["data"]["object"]["payment_status"] == "paid"
    {
        let object = &event["data"]["object"];
        payments::apply_paid(
            &s.pool,
            event["id"]
                .as_str()
                .ok_or(ApiError(StatusCode::BAD_REQUEST, "missing event id"))?,
            object["id"]
                .as_str()
                .ok_or(ApiError(StatusCode::BAD_REQUEST, "missing checkout id"))?,
            object["amount_total"]
                .as_i64()
                .ok_or(ApiError(StatusCode::BAD_REQUEST, "missing amount"))?,
            object["currency"].as_str().unwrap_or(""),
        )
        .await
        .map_err(internal)?;
    }
    Ok(StatusCode::OK)
}

async fn notchpay_purchase(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(request): Json<PurchaseRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let user = authorize(&s, &h).await?;
    let config = payments::NotchPay::from_env().ok_or(ApiError(
        StatusCode::SERVICE_UNAVAILABLE,
        "Notch Pay sandbox checkout is unavailable",
    ))?;
    let url = payments::notchpay_checkout(
        &s.pool,
        &s.http,
        user,
        idem(&h)?,
        &request.pack_id,
        &config,
    )
    .await
    .map_err(internal)?;
    Ok(Json(serde_json::json!({"url":url})))
}

async fn notchpay_webhook(
    State(s): State<AppState>,
    h: HeaderMap,
    body: Bytes,
) -> ApiResult<StatusCode> {
    let config = payments::NotchPay::from_env().ok_or(ApiError(
        StatusCode::SERVICE_UNAVAILABLE,
        "Notch Pay sandbox webhook is unavailable",
    ))?;
    let signature = h
        .get("x-notch-signature")
        .and_then(|value| value.to_str().ok())
        .ok_or(ApiError(StatusCode::BAD_REQUEST, "missing signature"))?;
    payments::verify_notchpay_signature(&body, signature, &config.webhook_hash)
        .map_err(|_| ApiError(StatusCode::BAD_REQUEST, "invalid signature"))?;
    let event: serde_json::Value = serde_json::from_slice(&body)
        .map_err(|_| ApiError(StatusCode::BAD_REQUEST, "invalid event"))?;
    let event_type = event["type"]
        .as_str()
        .ok_or(ApiError(StatusCode::BAD_REQUEST, "missing event type"))?;
    if !matches!(event_type, "payment.complete" | "payment.failed" | "payment.canceled" | "payment.expired") {
        return Ok(StatusCode::OK);
    }
    let data = &event["data"];
    let payment_id = data["id"]
        .as_str()
        .ok_or(ApiError(StatusCode::BAD_REQUEST, "missing payment id"))?;
    let reference = data["reference"]
        .as_str()
        .ok_or(ApiError(StatusCode::BAD_REQUEST, "missing payment reference"))?;
    let transaction = payments::verify_notchpay_reference(&s.http, &config, reference)
        .await
        .map_err(internal)?;
    if transaction["id"].as_str() != Some(payment_id) {
        return Err(ApiError(StatusCode::BAD_REQUEST, "Notch Pay payment ID mismatch"));
    }
    let amount = transaction["amount"]
        .as_i64()
        .ok_or(ApiError(StatusCode::BAD_REQUEST, "missing payment amount"))?;
    let currency = transaction["currency"]
        .as_str()
        .ok_or(ApiError(StatusCode::BAD_REQUEST, "missing payment currency"))?;
    let status = transaction["status"]
        .as_str()
        .ok_or(ApiError(StatusCode::BAD_REQUEST, "missing payment status"))?;
    let event_key = format!("{payment_id}:{event_type}:{status}");
    let body_hash = hex::encode(sha2::Sha256::digest(&body));
    payments::apply_notchpay_event(&s.pool, payments::NotchPayEvent {
        event_key: &event_key,
        event_type,
        payment_id,
        reference,
        amount,
        currency,
        status,
        payload_sha256: &body_hash,
    })
    .await
    .map_err(internal)?;
    Ok(StatusCode::OK)
}

#[derive(Deserialize)]
struct NotchPayReturnRequest {
    reference: String,
}

/// Public callback uses a random, single-purchase reference and verifies status against Notch Pay.
/// It never trusts query parameters as proof of payment or reveals customer information.
async fn notchpay_verify_return(
    State(s): State<AppState>,
    Json(request): Json<NotchPayReturnRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    if !auth::rate_limit(&s.redis, "notchpay-return", 120)
        .await
        .map_err(internal)?
    {
        return Err(ApiError(StatusCode::TOO_MANY_REQUESTS, "payment status rate limit"));
    }
    let config = payments::NotchPay::from_env().ok_or(ApiError(
        StatusCode::SERVICE_UNAVAILABLE,
        "Notch Pay sandbox verification is unavailable",
    ))?;
    let transaction = payments::verify_notchpay_reference(&s.http, &config, &request.reference)
        .await
        .map_err(|_| ApiError(StatusCode::BAD_REQUEST, "payment reference could not be verified"))?;
    let payment_id = transaction["id"]
        .as_str()
        .ok_or(ApiError(StatusCode::BAD_REQUEST, "missing payment ID"))?;
    let amount = transaction["amount"]
        .as_i64()
        .ok_or(ApiError(StatusCode::BAD_REQUEST, "missing payment amount"))?;
    let currency = transaction["currency"]
        .as_str()
        .ok_or(ApiError(StatusCode::BAD_REQUEST, "missing payment currency"))?;
    let status = transaction["status"]
        .as_str()
        .ok_or(ApiError(StatusCode::BAD_REQUEST, "missing payment status"))?;
    let event_type = match status {
        "complete" => "payment.complete",
        "failed" => "payment.failed",
        "canceled" => "payment.canceled",
        "expired" => "payment.expired",
        _ => "payment.status_checked",
    };
    let event_key = format!("{payment_id}:{event_type}:{status}");
    let body_hash = hex::encode(sha2::Sha256::digest(serde_json::to_vec(&transaction).map_err(internal)?));
    payments::apply_notchpay_event(&s.pool, payments::NotchPayEvent {
        event_key: &event_key,
        event_type,
        payment_id,
        reference: &request.reference,
        amount,
        currency,
        status,
        payload_sha256: &body_hash,
    })
    .await
    .map_err(internal)?;
    Ok(Json(serde_json::json!({"status":status})))
}
/// Personal, loopback-only broker for the first SDK version. NO Meno credit billing is asserted.
async fn local_token(
    State(s): State<AppState>,
    h: HeaderMap,
) -> ApiResult<Json<serde_json::Value>> {
    if std::env::var("MENO_LOCAL_TOKEN_BROKER").as_deref() != Ok("1") {
        return Err(ApiError(
            StatusCode::SERVICE_UNAVAILABLE,
            "local token broker disabled",
        ));
    }
    if h.get("origin").and_then(|h| h.to_str().ok()) != Some("http://localhost:4173") {
        return Err(ApiError(StatusCode::FORBIDDEN, "origin denied"));
    }
    if !auth::rate_limit(&s.redis, "local-token", 4)
        .await
        .map_err(internal)?
    {
        return Err(ApiError(StatusCode::TOO_MANY_REQUESTS, "token rate limit"));
    }
    let key = crate::secrets::provider_key(&s.pool).await.map_err(|_| {
        ApiError(
            StatusCode::SERVICE_UNAVAILABLE,
            "video service is not configured",
        )
    })?;
    let response=s.http.post("https://api.decart.ai/v1/client/tokens").header("X-API-KEY",key).json(&serde_json::json!({"expiresIn":60,"allowedModels":["lucy-2.6"],"allowedOrigins":["http://localhost:4173"],"constraints":{"realtime":{"maxSessionDuration":120}}})).send().await.map_err(internal)?.error_for_status().map_err(internal)?;
    let token: serde_json::Value = response.json().await.map_err(internal)?;
    Ok(Json(
        serde_json::json!({"apiKey":token["apiKey"],"expiresAt":token["expiresAt"]}),
    ))
}
async fn admin_realtime_token(
    State(s): State<AppState>,
    h: HeaderMap,
) -> ApiResult<Json<serde_json::Value>> {
    let user = authorize(&s, &h).await?;
    let role: Option<String> = sqlx::query_scalar("SELECT role FROM users WHERE id=$1")
        .bind(user)
        .fetch_optional(&s.pool)
        .await
        .map_err(internal)?;
    if role.as_deref() != Some("admin") {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "administrator access required",
        ));
    }
    let key = match crate::secrets::provider_key(&s.pool).await {
        Ok(k) if !k.trim().is_empty() => k,
        _ => std::env::var("DECART_API_KEY").map_err(|_| {
            ApiError(
                StatusCode::SERVICE_UNAVAILABLE,
                "video service is not configured",
            )
        })?,
    };
    let response = s
        .http
        .post("https://api.decart.ai/v1/client/tokens")
        .header("X-API-KEY", key)
        .json(&serde_json::json!({
            "expiresIn": 60,
            "allowedModels": ["lucy-2.6"],
            "constraints": {"realtime": {"maxSessionDuration": 120}}
        }))
        .send()
        .await
        .map_err(internal)?
        .error_for_status()
        .map_err(internal)?;
    let token: serde_json::Value = response.json().await.map_err(internal)?;
    Ok(Json(
        serde_json::json!({"apiKey":token["apiKey"],"expiresAt":token["expiresAt"]}),
    ))
}

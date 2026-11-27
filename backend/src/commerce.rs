use crate::server::{authorize, ApiError, AppState};
use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post, put},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlx::Row;
use uuid::Uuid;
type Result<T> = std::result::Result<T, ApiError>;
fn error(_: impl std::fmt::Display) -> ApiError {
    ApiError(StatusCode::INTERNAL_SERVER_ERROR, "operation unavailable")
}
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/capabilities", get(templates))
        .route("/api/v1/admin/templates/{id}", put(save_template))
        .route("/api/v1/admin/packs/{id}", put(save_pack))
        .route("/api/v1/me", get(me))
        .route("/api/v1/me/usage", get(me_usage))
        .route("/api/v1/packs", get(packs))
        .route("/api/v1/licenses/activate", post(activate))
        .route(
            "/api/v1/licenses/devices/{device}",
            axum::routing::delete(deactivate),
        )
        .route("/api/v1/admin/packs", get(admin_packs))
        .route("/api/v1/admin/overview", get(overview))
        .route("/api/v1/admin/accounts", get(accounts))
        .route("/api/v1/admin/accounts/{id}/credits", post(adjust_credits))
        .route("/api/v1/admin/accounts/{id}/license", put(license))
        .route("/api/v1/admin/accounts/{id}/suspension", put(suspension))
        .route("/api/v1/admin/integrations", get(integrations))
        .route("/api/v1/admin/integrations/video-key", put(save_key))
        .route("/api/v1/admin/audit", get(audit))
}
async fn admin(s: &AppState, h: &HeaderMap) -> Result<Uuid> {
    let id = authorize(s, h).await?;
    let row = sqlx::query!("SELECT role FROM users WHERE id=$1", id)
        .fetch_one(&s.pool)
        .await
        .map_err(error)?;
    if row.role != "admin" {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "administrator access required",
        ));
    }
    Ok(id)
}
async fn me(State(s): State<AppState>, h: HeaderMap) -> Result<Json<serde_json::Value>> {
    let id = authorize(&s, &h).await?;
    let row = sqlx::query!("SELECT email,role FROM users WHERE id=$1", id)
        .fetch_one(&s.pool)
        .await
        .map_err(error)?;
    let balance = crate::ledger::balance(&s.pool, id).await.map_err(error)?;
    let entitlement = sqlx::query!(
        "SELECT active,seats,version FROM entitlements WHERE user_id=$1",
        id
    )
    .fetch_optional(&s.pool)
    .await
    .map_err(error)?;
    let devices = sqlx::query!(
        "SELECT device_id,device_name FROM activations WHERE user_id=$1",
        id
    )
    .fetch_all(&s.pool)
    .await
    .map_err(error)?;
    let license = if row.role == "admin" {
        Some(match entitlement {
            Some(e) if e.active => serde_json::json!({"active":true,"seats":e.seats.max(99),"version":e.version}),
            Some(e) => serde_json::json!({"active":true,"seats":99,"version":e.version}),
            None => serde_json::json!({"active":true,"seats":99,"version":1}),
        })
    } else {
        entitlement.map(|e| serde_json::json!({"active":e.active,"seats":e.seats,"version":e.version}))
    };
    Ok(Json(
        serde_json::json!({"id":id,"email":row.email,"role":row.role,"balance":balance,"license":license,"devices":devices.into_iter().map(|d|serde_json::json!({"id":d.device_id,"name":d.device_name})).collect::<Vec<_>>()}),
    ))
}
#[derive(Deserialize)]
struct UsageRange {
    days: Option<i32>,
}
async fn me_usage(
    State(s): State<AppState>,
    h: HeaderMap,
    Query(range): Query<UsageRange>,
) -> Result<Json<serde_json::Value>> {
    let user = authorize(&s, &h).await?;
    let days = range.days.unwrap_or(30);
    if !(7..=90).contains(&days) {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            "days must be between 7 and 90",
        ));
    }
    let rows = sqlx::query(r#"
        WITH dates AS (
          SELECT generate_series(current_date - ($2::int - 1), current_date, interval '1 day')::date AS day
        )
        SELECT to_char(d.day, 'YYYY-MM-DD') AS "date",
          COALESCE((SELECT SUM(r.consumed) FROM reservations r WHERE r.user_id=$1 AND r.status='consumed' AND r.settled_at >= d.day AND r.settled_at < d.day + interval '1 day'),0)::bigint AS "used",
          COALESCE((SELECT SUM(le.available_delta) FROM ledger_entries le WHERE le.user_id=$1 AND le.event='purchase' AND le.created_at >= d.day AND le.created_at < d.day + interval '1 day'),0)::bigint AS "purchased",
          COALESCE((SELECT SUM(le.available_delta) FROM ledger_entries le WHERE le.user_id=$1 AND le.event='admin_adjustment' AND le.created_at >= d.day AND le.created_at < d.day + interval '1 day'),0)::bigint AS "adjusted"
        FROM dates d ORDER BY d.day
    "#)
        .bind(user)
        .bind(days)
        .fetch_all(&s.pool).await.map_err(error)?;
    Ok(Json(
        serde_json::json!({"days":days,"activity":rows.into_iter().map(|r| Ok(serde_json::json!({"date":r.try_get::<String,_>("date")?,"used":r.try_get::<i64,_>("used")?,"purchased":r.try_get::<i64,_>("purchased")?,"adjusted":r.try_get::<i64,_>("adjusted")?}))).collect::<std::result::Result<Vec<_>,sqlx::Error>>().map_err(error)?}),
    ))
}
async fn packs(State(s): State<AppState>) -> Result<Json<serde_json::Value>> {
    let rows = sqlx::query(
        "SELECT id,name,amount_cents,amount_xaf,credits FROM credit_packs WHERE active ORDER BY amount_cents",
    )
    .fetch_all(&s.pool)
    .await
    .map_err(error)?;
    let packs = rows
        .into_iter()
        .map(|p| {
            Ok(serde_json::json!({
                "id":p.try_get::<String,_>("id")?,
                "name":p.try_get::<String,_>("name")?,
                "amount_cents":p.try_get::<i64,_>("amount_cents")?,
                "amount_xaf":p.try_get::<Option<i64>,_>("amount_xaf")?,
                "credits":p.try_get::<i64,_>("credits")?,
            }))
        })
        .collect::<std::result::Result<Vec<_>, sqlx::Error>>()
        .map_err(error)?;
    Ok(Json(
        serde_json::json!({"packs":packs,"standard_credits_per_minute":120,"fast_credits_per_minute":240,"checkout_enabled":crate::payments::TestCheckout::from_env().is_some(),"notchpay_checkout_enabled":crate::payments::NotchPay::from_env().is_some(),"commercial_launch_enabled":false}),
    ))
}
#[derive(Deserialize)]
struct Activation {
    device_id: Uuid,
    device_name: String,
}
#[derive(Serialize, Deserialize)]
pub struct LicenseClaims {
    pub user_id: Uuid,
    pub device_id: Uuid,
    pub version: i64,
    pub expires_at: u64,
    pub product: String,
}
async fn activate(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(r): Json<Activation>,
) -> Result<Json<serde_json::Value>> {
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
    use ed25519_dalek::{Signer, SigningKey};
    let user = authorize(&s, &h).await?;
    if r.device_name.is_empty() || r.device_name.len() > 64 {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            "device name must be 1..64 bytes",
        ));
    }
    let raw = std::env::var("MENO_LICENSE_SIGNING_KEY").map_err(|_| {
        ApiError(
            StatusCode::SERVICE_UNAVAILABLE,
            "license signing is not configured",
        )
    })?;
    let key: [u8; 32] = hex::decode(raw).map_err(error)?.try_into().map_err(|_| {
        ApiError(
            StatusCode::SERVICE_UNAVAILABLE,
            "license signing unavailable",
        )
    })?;
    let signing = SigningKey::from_bytes(&key);
    let mut tx = s.pool.begin().await.map_err(error)?;
    let role: String = sqlx::query_scalar("SELECT role FROM users WHERE id=$1")
        .bind(user)
        .fetch_one(&mut *tx)
        .await
        .map_err(error)?;
    let entitlement = sqlx::query!(
        "SELECT active,seats,version FROM entitlements WHERE user_id=$1 FOR UPDATE",
        user
    )
    .fetch_optional(&mut *tx)
    .await
    .map_err(error)?;
    let (ent_seats, ent_version) = if role == "admin" {
        match entitlement {
            Some(e) => (e.seats.max(99), e.version),
            None => (99, 1),
        }
    } else {
        let e = entitlement.ok_or(ApiError(
            StatusCode::PAYMENT_REQUIRED,
            "studio license required",
        ))?;
        if !e.active {
            return Err(ApiError(StatusCode::FORBIDDEN, "license is revoked"));
        }
        (e.seats, e.version)
    };
    let exists = sqlx::query!(
        "SELECT device_id FROM activations WHERE user_id=$1 AND device_id=$2",
        user,
        r.device_id
    )
    .fetch_optional(&mut *tx)
    .await
    .map_err(error)?
    .is_some();
    let count = sqlx::query_scalar!("SELECT COUNT(*) FROM activations WHERE user_id=$1", user)
        .fetch_one(&mut *tx)
        .await
        .map_err(error)?
        .unwrap_or(0);
    if !exists && count >= ent_seats as i64 {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "device limit reached; deactivate another device",
        ));
    }
    sqlx::query!("INSERT INTO activations(user_id,device_id,device_name) VALUES($1,$2,$3) ON CONFLICT(user_id,device_id) DO UPDATE SET device_name=EXCLUDED.device_name",user,r.device_id,r.device_name).execute(&mut *tx).await.map_err(error)?;
    let claims = LicenseClaims {
        user_id: user,
        device_id: r.device_id,
        version: ent_version,
        expires_at: crate::auth::now() as u64 + 86400,
        product: "meno-studio".into(),
    };
    let payload = serde_json::to_vec(&claims).map_err(error)?;
    let signature = signing.sign(&payload);
    tx.commit().await.map_err(error)?;
    Ok(Json(
        serde_json::json!({"license":format!("{}.{}",URL_SAFE_NO_PAD.encode(payload),URL_SAFE_NO_PAD.encode(signature.to_bytes())),"expires_at":claims.expires_at}),
    ))
}
async fn deactivate(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(device): Path<Uuid>,
) -> Result<StatusCode> {
    let user = authorize(&s, &h).await?;
    sqlx::query!(
        "DELETE FROM activations WHERE user_id=$1 AND device_id=$2",
        user,
        device
    )
    .execute(&s.pool)
    .await
    .map_err(error)?;
    Ok(StatusCode::NO_CONTENT)
}
async fn overview(State(s): State<AppState>, h: HeaderMap) -> Result<Json<serde_json::Value>> {
    admin(&s, &h).await?;
    let accounts = sqlx::query_scalar!("SELECT COUNT(*) FROM users")
        .fetch_one(&s.pool)
        .await
        .map_err(error)?
        .unwrap_or(0);
    let totals=sqlx::query!("SELECT COALESCE(SUM(available),0)::bigint AS \"available!\",COALESCE(SUM(reserved),0)::bigint AS \"reserved!\" FROM wallets").fetch_one(&s.pool).await.map_err(error)?;
    let paid = sqlx::query(
        "SELECT COALESCE(SUM(amount_cents) FILTER (WHERE currency='usd'),0)::bigint AS usd, COALESCE(SUM(amount_cents) FILTER (WHERE currency='xaf'),0)::bigint AS xaf FROM purchases WHERE status='paid'",
    )
    .fetch_one(&s.pool)
    .await
    .map_err(error)?;
    let paid_usd: i64 = paid.try_get("usd").map_err(error)?;
    let paid_xaf: i64 = paid.try_get("xaf").map_err(error)?;
    let activity = sqlx::query(r#"
        WITH dates AS (
          SELECT generate_series(current_date - 29, current_date, interval '1 day')::date AS day
        )
        SELECT to_char(d.day, 'YYYY-MM-DD') AS "date",
          COALESCE((SELECT SUM(r.consumed) FROM reservations r WHERE r.status='consumed' AND r.settled_at >= d.day AND r.settled_at < d.day + interval '1 day'),0)::bigint AS "used",
          COALESCE((SELECT SUM(le.available_delta) FROM ledger_entries le WHERE le.event='purchase' AND le.created_at >= d.day AND le.created_at < d.day + interval '1 day'),0)::bigint AS "purchased",
          COALESCE((SELECT SUM(le.available_delta) FROM ledger_entries le WHERE le.event='admin_adjustment' AND le.created_at >= d.day AND le.created_at < d.day + interval '1 day'),0)::bigint AS "adjusted"
        FROM dates d ORDER BY d.day
    "#).fetch_all(&s.pool).await.map_err(error)?;
    Ok(Json(
        serde_json::json!({"accounts":accounts,"available_credits":totals.available,"reserved_credits":totals.reserved,"paid_usd_cents":paid_usd,"paid_xaf":paid_xaf,"commercial_launch_enabled":false,"activity":activity.into_iter().map(|r| Ok(serde_json::json!({"date":r.try_get::<String,_>("date")?,"used":r.try_get::<i64,_>("used")?,"purchased":r.try_get::<i64,_>("purchased")?,"adjusted":r.try_get::<i64,_>("adjusted")?}))).collect::<std::result::Result<Vec<_>,sqlx::Error>>().map_err(error)?}),
    ))
}
#[derive(Deserialize)]
struct AccountsQuery {
    q: Option<String>,
    cursor: Option<String>,
    limit: Option<i64>,
}
#[derive(Serialize, Deserialize)]
struct AccountCursor {
    created_at: String,
    id: Uuid,
}
async fn accounts(
    State(s): State<AppState>,
    h: HeaderMap,
    Query(query): Query<AccountsQuery>,
) -> Result<Json<serde_json::Value>> {
    admin(&s, &h).await?;
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
    let limit = query.limit.unwrap_or(25);
    if !(1..=100).contains(&limit) {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            "limit must be between 1 and 100",
        ));
    }
    let search = query.q.unwrap_or_default().trim().to_lowercase();
    if search.len() > 254 || search.chars().any(char::is_control) {
        return Err(ApiError(StatusCode::BAD_REQUEST, "invalid account search"));
    }
    let search = search
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    let cursor = match query.cursor {
        Some(value) if value.len() <= 512 => {
            let bytes = URL_SAFE_NO_PAD
                .decode(value)
                .map_err(|_| ApiError(StatusCode::BAD_REQUEST, "invalid account cursor"))?;
            Some(
                serde_json::from_slice::<AccountCursor>(&bytes)
                    .map_err(|_| ApiError(StatusCode::BAD_REQUEST, "invalid account cursor"))?,
            )
        }
        Some(_) => return Err(ApiError(StatusCode::BAD_REQUEST, "invalid account cursor")),
        None => None,
    };
    let rows = sqlx::query(
        r#"
        SELECT u.id,u.email,u.role,u.suspended,w.available,w.reserved,
          e.active AS "license_active?",u.created_at::text AS "created_at!"
        FROM users u
        JOIN wallets w ON w.user_id=u.id
        LEFT JOIN entitlements e ON e.user_id=u.id
        WHERE ($1='' OR u.email LIKE $1 || '%' ESCAPE chr(92))
          AND ($2::text IS NULL OR (u.created_at,u.id) < ($2::timestamptz,$3::uuid))
        ORDER BY u.created_at DESC,u.id DESC
        LIMIT $4
    "#,
    )
    .bind(&search)
    .bind(cursor.as_ref().map(|c| c.created_at.clone()))
    .bind(cursor.as_ref().map(|c| c.id))
    .bind(limit + 1)
    .fetch_all(&s.pool)
    .await
    .map_err(error)?;
    let has_more = rows.len() as i64 > limit;
    let mut rows = rows;
    if has_more {
        rows.pop();
    }
    let next_cursor = if has_more {
        let row = rows.last().expect("has_more requires a retained row");
        let cursor = AccountCursor {
            created_at: row.try_get("created_at").map_err(error)?,
            id: row.try_get("id").map_err(error)?,
        };
        Some(
            URL_SAFE_NO_PAD
                .encode(serde_json::to_vec(&cursor).expect("cursor serialization is infallible")),
        )
    } else {
        None
    };
    Ok(Json(
        serde_json::json!({"accounts":rows.into_iter().map(|r| Ok(serde_json::json!({"id":r.try_get::<Uuid,_>("id")?,"email":r.try_get::<String,_>("email")?,"role":r.try_get::<String,_>("role")?,"suspended":r.try_get::<bool,_>("suspended")?,"available":r.try_get::<i64,_>("available")?,"reserved":r.try_get::<i64,_>("reserved")?,"license_active":r.try_get::<Option<bool>,_>("license_active")?}))).collect::<std::result::Result<Vec<_>,sqlx::Error>>().map_err(error)?,"next_cursor":next_cursor}),
    ))
}
#[derive(Deserialize, Serialize)]
struct CreditAdjustment {
    delta: i64,
    reason: String,
}
fn action_key(h: &HeaderMap) -> Result<&str> {
    let key = h
        .get("idempotency-key")
        .and_then(|h| h.to_str().ok())
        .ok_or(ApiError(
            StatusCode::BAD_REQUEST,
            "Idempotency-Key required",
        ))?;
    if key.is_empty() || key.len() > 128 {
        return Err(ApiError(StatusCode::BAD_REQUEST, "invalid idempotency key"));
    }
    Ok(key)
}
async fn adjust_credits(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(target): Path<Uuid>,
    Json(r): Json<CreditAdjustment>,
) -> Result<StatusCode> {
    let actor = admin(&s, &h).await?;
    if r.delta == 0
        || r.delta.unsigned_abs() > 1_000_000
        || r.reason.len() < 5
        || r.reason.len() > 500
    {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            "provide a nonzero adjustment and a reason",
        ));
    }
    let key = action_key(&h)?;
    let hash = hex::encode(Sha256::digest(format!("{target}:{}:{}", r.delta, r.reason)));
    let mut tx = s.pool.begin().await.map_err(error)?;
    let wallet = sqlx::query!(
        "SELECT available FROM wallets WHERE user_id=$1 FOR UPDATE",
        target
    )
    .fetch_one(&mut *tx)
    .await
    .map_err(error)?;
    if let Some(existing) = sqlx::query!(
        "SELECT request_hash FROM admin_audit WHERE actor=$1 AND idempotency_key=$2",
        actor,
        key
    )
    .fetch_optional(&mut *tx)
    .await
    .map_err(error)?
    {
        if existing.request_hash != hash {
            return Err(ApiError(StatusCode::CONFLICT, "idempotency conflict"));
        }
        return Ok(StatusCode::NO_CONTENT);
    }
    if wallet
        .available
        .checked_add(r.delta)
        .filter(|v| *v >= 0)
        .is_none()
    {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "adjustment would overdraw wallet",
        ));
    }
    sqlx::query!(
        "UPDATE wallets SET available=available+$2,version=version+1 WHERE user_id=$1",
        target,
        r.delta
    )
    .execute(&mut *tx)
    .await
    .map_err(error)?;
    sqlx::query!("INSERT INTO ledger_entries(user_id,event,available_delta,reserved_delta) VALUES($1,'admin_adjustment',$2,0)",target,r.delta).execute(&mut *tx).await.map_err(error)?;
    sqlx::query!("INSERT INTO admin_audit(actor,target,action,reason,idempotency_key,request_hash) VALUES($1,$2,'credits.adjust',$3,$4,$5)",actor,target,r.reason,key,hash).execute(&mut *tx).await.map_err(error)?;
    crate::operations::notify_in_tx(
        &mut tx,
        target,
        &format!("credit-adjustment:{key}"),
        "credit_adjustment",
        "Credit balance adjusted",
        &format!("Your available balance changed by {} credits.", r.delta),
        "credit_adjustment",
        actor,
        serde_json::json!({"credits_delta":r.delta}),
    )
    .await
    .map_err(error)?;
    sqlx::query!("SELECT pg_notify('wallet_changed',$1)", target.to_string())
        .execute(&mut *tx)
        .await
        .map_err(error)?;
    tx.commit().await.map_err(error)?;
    Ok(StatusCode::NO_CONTENT)
}
#[derive(Deserialize)]
struct LicenseChange {
    active: bool,
    seats: i32,
    reason: String,
}
async fn license(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(target): Path<Uuid>,
    Json(r): Json<LicenseChange>,
) -> Result<StatusCode> {
    let actor = admin(&s, &h).await?;
    if !(1..=100).contains(&r.seats) || r.reason.len() < 5 || r.reason.len() > 500 {
        return Err(ApiError(StatusCode::BAD_REQUEST, "invalid license change"));
    }
    let mut tx = s.pool.begin().await.map_err(error)?;
    sqlx::query!("INSERT INTO entitlements(user_id,active,seats) VALUES($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET active=EXCLUDED.active,seats=EXCLUDED.seats,version=entitlements.version+1",target,r.active,r.seats).execute(&mut *tx).await.map_err(error)?;
    let key = Uuid::new_v4().to_string();
    sqlx::query!("INSERT INTO admin_audit(actor,target,action,reason,idempotency_key,request_hash) VALUES($1,$2,'license.update',$3,$4,'')",actor,target,r.reason,key).execute(&mut *tx).await.map_err(error)?;
    tx.commit().await.map_err(error)?;
    Ok(StatusCode::NO_CONTENT)
}
#[derive(Deserialize)]
struct Suspension {
    suspended: bool,
    reason: String,
}
async fn suspension(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(target): Path<Uuid>,
    Json(r): Json<Suspension>,
) -> Result<StatusCode> {
    let actor = admin(&s, &h).await?;
    if target == actor || r.reason.len() < 5 || r.reason.len() > 500 {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            "invalid suspension request",
        ));
    }
    let mut tx = s.pool.begin().await.map_err(error)?;
    sqlx::query!(
        "UPDATE users SET suspended=$2 WHERE id=$1",
        target,
        r.suspended
    )
    .execute(&mut *tx)
    .await
    .map_err(error)?;
    let key = Uuid::new_v4().to_string();
    sqlx::query!("INSERT INTO admin_audit(actor,target,action,reason,idempotency_key,request_hash) VALUES($1,$2,'account.suspension',$3,$4,'')",actor,target,r.reason,key).execute(&mut *tx).await.map_err(error)?;
    tx.commit().await.map_err(error)?;
    Ok(StatusCode::NO_CONTENT)
}
async fn integrations(State(s): State<AppState>, h: HeaderMap) -> Result<Json<serde_json::Value>> {
    admin(&s, &h).await?;
    let row = sqlx::query!(
        "SELECT name,updated_at::text FROM provider_secrets WHERE name='video-provider'"
    )
    .fetch_optional(&s.pool)
    .await
    .map_err(error)?;
    Ok(Json(
        serde_json::json!({"video_provider_configured":row.is_some()||std::env::var("DECART_API_KEY").is_ok_and(|key| !key.trim().is_empty()),"updated_at":row.and_then(|r|r.updated_at),"master_key_configured":crate::secrets::master_key().is_ok(),"stripe_configured":crate::payments::TestCheckout::from_env().is_some(),"notchpay_configured":crate::payments::NotchPay::from_env().is_some(),"license_signing_configured":std::env::var("MENO_LICENSE_SIGNING_KEY").ok().and_then(|key| hex::decode(key).ok()).is_some_and(|seed| seed.len()==32),"commercial_launch_enabled":false}),
    ))
}
#[derive(Deserialize)]
struct SecretInput {
    api_key: String,
}
async fn save_key(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(r): Json<SecretInput>,
) -> Result<StatusCode> {
    let actor = admin(&s, &h).await?;
    let master = crate::secrets::master_key().map_err(|_| {
        ApiError(
            StatusCode::SERVICE_UNAVAILABLE,
            "secret manager master key is not configured",
        )
    })?;
    let (ciphertext, nonce) = crate::secrets::seal(&r.api_key, &master)
        .map_err(|_| ApiError(StatusCode::BAD_REQUEST, "invalid API key"))?;
    let mut tx = s.pool.begin().await.map_err(error)?;
    sqlx::query!("INSERT INTO provider_secrets(name,ciphertext,nonce,updated_by) VALUES('video-provider',$1,$2,$3) ON CONFLICT(name) DO UPDATE SET ciphertext=EXCLUDED.ciphertext,nonce=EXCLUDED.nonce,updated_by=EXCLUDED.updated_by,updated_at=now()",ciphertext,nonce,actor).execute(&mut *tx).await.map_err(error)?;
    let key = Uuid::new_v4().to_string();
    sqlx::query!("INSERT INTO admin_audit(actor,action,reason,idempotency_key,request_hash) VALUES($1,'integration.rotate','Video provider credential rotated',$2,'')",actor,key).execute(&mut *tx).await.map_err(error)?;
    tx.commit().await.map_err(error)?;
    Ok(StatusCode::NO_CONTENT)
}
async fn audit(State(s): State<AppState>, h: HeaderMap) -> Result<Json<serde_json::Value>> {
    admin(&s, &h).await?;
    let rows=sqlx::query!("SELECT a.id,u.email AS actor,a.action,a.reason,a.created_at::text FROM admin_audit a JOIN users u ON u.id=a.actor ORDER BY a.id DESC LIMIT 100").fetch_all(&s.pool).await.map_err(error)?;
    Ok(Json(serde_json::json!(rows.into_iter().map(|r|serde_json::json!({"id":r.id,"actor":r.actor,"action":r.action,"reason":r.reason,"created_at":r.created_at})).collect::<Vec<_>>())))
}

async fn templates(State(s): State<AppState>) -> Result<Json<serde_json::Value>> {
    let rows = sqlx::query!("SELECT id,label,prompt,enhance FROM prompt_templates ORDER BY id")
        .fetch_all(&s.pool)
        .await
        .map_err(error)?;
    Ok(Json(serde_json::json!(rows
        .into_iter()
        .map(
            |r| serde_json::json!({"id":r.id,"label":r.label,"prompt":r.prompt,"enhance":r.enhance})
        )
        .collect::<Vec<_>>())))
}
#[derive(Deserialize)]
struct TemplateChange {
    prompt: String,
    enhance: bool,
    reason: String,
}
async fn save_template(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    Json(r): Json<TemplateChange>,
) -> Result<StatusCode> {
    let actor = admin(&s, &h).await?;
    if r.prompt.is_empty() || r.prompt.len() > 650 || r.reason.len() < 5 || r.reason.len() > 500 {
        return Err(ApiError(StatusCode::BAD_REQUEST, "invalid prompt template"));
    }
    let mut tx = s.pool.begin().await.map_err(error)?;
    if sqlx::query!(
        "UPDATE prompt_templates SET prompt=$2,enhance=$3,updated_at=now() WHERE id=$1",
        id,
        r.prompt,
        r.enhance
    )
    .execute(&mut *tx)
    .await
    .map_err(error)?
    .rows_affected()
        == 0
    {
        return Err(ApiError(StatusCode::NOT_FOUND, "template not found"));
    }
    let key = Uuid::new_v4().to_string();
    sqlx::query!("INSERT INTO admin_audit(actor,action,reason,idempotency_key,request_hash) VALUES($1,'template.update',$2,$3,'')",actor,r.reason,key).execute(&mut *tx).await.map_err(error)?;
    tx.commit().await.map_err(error)?;
    Ok(StatusCode::NO_CONTENT)
}
#[derive(Deserialize)]
struct PackChange {
    amount_cents: i64,
    amount_xaf: Option<i64>,
    credits: i64,
    active: bool,
    reason: String,
}
async fn save_pack(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<String>,
    Json(r): Json<PackChange>,
) -> Result<StatusCode> {
    let actor = admin(&s, &h).await?;
    if !(100..=1_000_000).contains(&r.amount_cents)
        || r.amount_xaf
            .is_some_and(|amount| !(100..=100_000_000).contains(&amount))
        || !(1..=1_000_000).contains(&r.credits)
        || r.reason.len() < 5
        || r.reason.len() > 500
    {
        return Err(ApiError(StatusCode::BAD_REQUEST, "invalid credit pack"));
    }
    let mut tx = s.pool.begin().await.map_err(error)?;
    if sqlx::query(
        "UPDATE credit_packs SET amount_cents=$2,amount_xaf=$3,credits=$4,active=$5 WHERE id=$1",
    )
    .bind(id)
    .bind(r.amount_cents)
    .bind(r.amount_xaf)
    .bind(r.credits)
    .bind(r.active)
    .execute(&mut *tx)
    .await
    .map_err(error)?
    .rows_affected()
        == 0
    {
        return Err(ApiError(StatusCode::NOT_FOUND, "pack not found"));
    }
    let key = Uuid::new_v4().to_string();
    sqlx::query!("INSERT INTO admin_audit(actor,action,reason,idempotency_key,request_hash) VALUES($1,'pack.update',$2,$3,'')",actor,r.reason,key).execute(&mut *tx).await.map_err(error)?;
    tx.commit().await.map_err(error)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn admin_packs(State(s): State<AppState>, h: HeaderMap) -> Result<Json<serde_json::Value>> {
    admin(&s, &h).await?;
    let rows = sqlx::query(
        "SELECT id,name,amount_cents,amount_xaf,credits,active FROM credit_packs ORDER BY amount_cents",
    )
    .fetch_all(&s.pool)
    .await
    .map_err(error)?;
    let packs = rows
        .into_iter()
        .map(|r| {
            Ok(serde_json::json!({
                "id":r.try_get::<String,_>("id")?,
                "name":r.try_get::<String,_>("name")?,
                "amount_cents":r.try_get::<i64,_>("amount_cents")?,
                "amount_xaf":r.try_get::<Option<i64>,_>("amount_xaf")?,
                "credits":r.try_get::<i64,_>("credits")?,
                "active":r.try_get::<bool,_>("active")?,
            }))
        })
        .collect::<std::result::Result<Vec<_>, sqlx::Error>>()
        .map_err(error)?;
    Ok(Json(serde_json::json!(packs)))
}

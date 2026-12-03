use crate::server::{authorize, ApiError, AppState};
use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post},
    Json, Router,
};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use sqlx::{postgres::PgRow, PgPool, Postgres, Row, Transaction};
use uuid::Uuid;

type ApiResult<T> = std::result::Result<T, ApiError>;
fn unavailable(_: impl std::fmt::Display) -> ApiError {
    ApiError(StatusCode::INTERNAL_SERVER_ERROR, "operation unavailable")
}
fn unique_conflict(error: sqlx::Error, message: &'static str) -> ApiError {
    if error
        .as_database_error()
        .and_then(|database| database.code())
        .as_deref()
        == Some("23505")
    {
        ApiError(StatusCode::CONFLICT, message)
    } else {
        unavailable(error)
    }
}

async fn lock_idempotency_key(
    tx: &mut Transaction<'_, Postgres>,
    actor: Uuid,
    key: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(format!("{actor}:{key}"))
        .execute(&mut **tx)
        .await?;
    Ok(())
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/v1/public/launch-status", get(public_launch_status))
        .route("/api/v1/admin/launch-settings", get(admin_launch_settings).put(update_launch_settings))
        .route("/api/v1/me/activity", get(my_activity))
        .route("/api/v1/me/activity/export", get(my_activity_export))
        .route("/api/v1/me/notifications", get(my_notifications))
        .route(
            "/api/v1/me/notifications/{id}/read",
            post(mark_my_notification),
        )
        .route("/api/v1/me/session-failures", post(report_session_failure))
        .route("/api/v1/admin/notifications", get(admin_notifications))
        .route(
            "/api/v1/admin/notifications/{id}/read",
            post(mark_admin_notification),
        )
        .route("/api/v1/admin/finance", get(finance))
        .route("/api/v1/admin/finance/export", get(finance_export))
        .route("/api/v1/admin/accounts/{id}/finance", get(account_finance))
        .route("/api/v1/admin/manual-payments", post(record_manual_payment))
        .route("/api/v1/admin/purchases/{id}/refunds", post(record_refund))
        .route("/api/v1/admin/provider-balance", get(provider_balance))
        .route(
            "/api/v1/admin/provider-balance/snapshot",
            post(record_provider_balance),
        )
}

/// Persist one admin alert per payment that remains pending for 30 minutes.
/// Repeated scans are safe because recipient/event_key is unique.
pub async fn scan_overdue_reconciliation(pool: &PgPool) -> Result<u64, sqlx::Error> {
    let result = sqlx::query(
        "INSERT INTO notifications(id,recipient_id,event_key,event_type,title,body,source_type,source_id,details) SELECT gen_random_uuid(),admin.id,'payment_reconciliation_due:'||p.id::text,'payment_reconciliation_due','Payment needs reconciliation','This payment has remained pending for more than 30 minutes. Check the provider record before taking action.','purchase',p.id,jsonb_build_object('provider',p.provider,'currency',p.currency,'amount_minor',p.amount_cents,'status',p.status) FROM purchases p CROSS JOIN users admin WHERE admin.role='admin' AND p.status IN ('pending','processing') AND p.created_at < now()-interval '30 minutes' ON CONFLICT(recipient_id,event_key) DO NOTHING",
    )
    .execute(pool)
    .await?;
    Ok(result.rows_affected())
}

async fn require_admin(s: &AppState, h: &HeaderMap) -> ApiResult<Uuid> {
    let actor = authorize(s, h).await?;
    let role: String = sqlx::query_scalar("SELECT role FROM users WHERE id=$1")
        .bind(actor)
        .fetch_one(&s.pool)
        .await
        .map_err(unavailable)?;
    if role != "admin" {
        return Err(ApiError(
            StatusCode::FORBIDDEN,
            "administrator access required",
        ));
    }
    Ok(actor)
}

fn idempotency_key(h: &HeaderMap) -> ApiResult<&str> {
    let key = h
        .get("idempotency-key")
        .and_then(|v| v.to_str().ok())
        .ok_or(ApiError(
            StatusCode::BAD_REQUEST,
            "Idempotency-Key required",
        ))?;
    if key.is_empty() || key.len() > 128 || !key.bytes().all(|b| b.is_ascii_graphic()) {
        return Err(ApiError(StatusCode::BAD_REQUEST, "invalid idempotency key"));
    }
    Ok(key)
}

#[derive(Deserialize)]
struct LaunchSettingsChange {
    prelaunch: bool,
    reason: String,
}

async fn launch_status(pool: &PgPool) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar("SELECT prelaunch FROM site_launch_settings WHERE id=1")
        .fetch_one(pool)
        .await
}

async fn public_launch_status(
    State(s): State<AppState>,
) -> ApiResult<Json<serde_json::Value>> {
    let prelaunch = launch_status(&s.pool).await.map_err(unavailable)?;
    Ok(Json(serde_json::json!({"prelaunch": prelaunch})))
}

async fn admin_launch_settings(
    State(s): State<AppState>,
    h: HeaderMap,
) -> ApiResult<Json<serde_json::Value>> {
    require_admin(&s, &h).await?;
    let row = sqlx::query(
        "SELECT prelaunch, updated_at::text AS updated_at FROM site_launch_settings WHERE id=1",
    )
    .fetch_one(&s.pool)
    .await
    .map_err(unavailable)?;
    Ok(Json(serde_json::json!({
        "prelaunch": row.try_get::<bool, _>("prelaunch").map_err(unavailable)?,
        "updated_at": row.try_get::<String, _>("updated_at").map_err(unavailable)?,
    })))
}

async fn update_launch_settings(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(change): Json<LaunchSettingsChange>,
) -> ApiResult<StatusCode> {
    let actor = require_admin(&s, &h).await?;
    let reason = change.reason.trim();
    if !(5..=500).contains(&reason.len()) {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            "reason must be 5 to 500 characters",
        ));
    }
    let key = idempotency_key(&h)?;
    let request_hash = hex::encode(Sha256::digest(
        serde_json::to_vec(&serde_json::json!({
            "prelaunch": change.prelaunch,
            "reason": reason,
        }))
        .map_err(unavailable)?,
    ));
    let mut tx = s.pool.begin().await.map_err(unavailable)?;
    if let Some(previous) = sqlx::query_scalar::<_, String>(
        "SELECT request_hash FROM admin_audit WHERE actor=$1 AND idempotency_key=$2",
    )
    .bind(actor)
    .bind(key)
    .fetch_optional(&mut *tx)
    .await
    .map_err(unavailable)?
    {
        if previous != request_hash {
            return Err(ApiError(
                StatusCode::CONFLICT,
                "idempotency key was used for another operation",
            ));
        }
        return Ok(StatusCode::NO_CONTENT);
    }
    sqlx::query(
        "UPDATE site_launch_settings SET prelaunch=$1, updated_at=now(), updated_by=$2 WHERE id=1",
    )
    .bind(change.prelaunch)
    .bind(actor)
    .execute(&mut *tx)
    .await
    .map_err(unavailable)?;
    sqlx::query(
        "INSERT INTO admin_audit(actor,action,reason,idempotency_key,request_hash) VALUES($1,'launch.prelaunch.updated',$2,$3,$4)",
    )
    .bind(actor)
    .bind(reason)
    .bind(key)
    .bind(request_hash)
    .execute(&mut *tx)
    .await
    .map_err(unavailable)?;
    tx.commit().await.map_err(unavailable)?;
    Ok(StatusCode::NO_CONTENT)
}

/// Notification data committed with its source event.
pub struct NotificationEvent<'a> {
    pub recipient_id: Uuid,
    pub event_key: &'a str,
    pub event_type: &'a str,
    pub title: &'a str,
    pub body: &'a str,
    pub source_type: &'a str,
    pub source_id: Uuid,
    pub details: serde_json::Value,
}

/// Store customer and per-admin inbox rows in the same transaction as the source event.
pub async fn notify_in_tx(
    tx: &mut Transaction<'_, Postgres>,
    event: NotificationEvent<'_>,
) -> anyhow::Result<()> {
    let NotificationEvent {
        recipient_id,
        event_key,
        event_type,
        title,
        body,
        source_type,
        source_id,
        details,
    } = event;
    if event_key.len() > 256 || event_type.len() > 64 || title.len() > 120 || body.len() > 500 {
        anyhow::bail!("notification exceeds allowed size")
    }
    sqlx::query("INSERT INTO notifications(id,recipient_id,event_key,event_type,title,body,source_type,source_id,details) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(recipient_id,event_key) DO NOTHING")
        .bind(Uuid::new_v4()).bind(recipient_id).bind(event_key).bind(event_type).bind(title)
        .bind(body).bind(source_type).bind(source_id).bind(&details)
        .execute(&mut **tx).await?;
    sqlx::query("INSERT INTO notifications(id,recipient_id,event_key,event_type,title,body,source_type,source_id,details) SELECT gen_random_uuid(),id,$1,$2,$3,$4,$5,$6,$7 FROM users WHERE role='admin' ON CONFLICT(recipient_id,event_key) DO NOTHING")
        .bind(format!("admin:{event_key}")).bind(event_type).bind(title).bind(body)
        .bind(source_type).bind(source_id).bind(details)
        .execute(&mut **tx).await?;
    Ok(())
}

fn activity_json(rows: Vec<PgRow>) -> Result<Vec<serde_json::Value>, sqlx::Error> {
    rows.into_iter()
        .map(|row| {
            Ok(serde_json::json!({
                "id":row.try_get::<String,_>("id")?,
                "created_at":row.try_get::<String,_>("created_at")?,
                "event_type":row.try_get::<String,_>("event_type")?,
                "status":row.try_get::<String,_>("status")?,
                "description":row.try_get::<String,_>("description")?,
                "credits_delta":row.try_get::<Option<i64>,_>("credits_delta")?,
                "amount":row.try_get::<Option<i64>,_>("amount")?,
                "currency":row.try_get::<Option<String>,_>("currency")?,
                "reference":row.try_get::<Option<String>,_>("reference")?,
            }))
        })
        .collect()
}

async fn activity_rows(pool: &PgPool, user: Uuid) -> Result<Vec<PgRow>, sqlx::Error> {
    sqlx::query(r#"SELECT * FROM (
      SELECT p.id::text,p.created_at::text AS created_at,'purchase'::text AS event_type,p.status,
        CASE WHEN m.id IS NULL THEN 'Credit pack purchase' ELSE 'Admin-assisted payment' END::text AS description,
        p.credits AS credits_delta,p.amount_cents AS amount,p.currency,
        COALESCE(m.external_reference,p.provider_reference,p.checkout_id) AS reference
      FROM purchases p LEFT JOIN manual_payment_records m ON m.purchase_id=p.id WHERE p.user_id=$1
      UNION ALL
      SELECT r.id::text,COALESCE(r.settled_at,r.created_at)::text,'usage'::text,r.status,
        CASE WHEN r.fast THEN 'Fast generation session' ELSE 'Standard generation session' END::text,
        -r.consumed,NULL::bigint,NULL::text,r.id::text
      FROM reservations r WHERE r.user_id=$1 AND r.status<>'reserved'
      UNION ALL
      SELECT le.id::text,le.created_at::text,'credit_adjustment'::text,'recorded'::text,
        'Administrator credit adjustment'::text,le.available_delta,NULL::bigint,NULL::text,NULL::text
      FROM ledger_entries le WHERE le.user_id=$1 AND le.event='admin_adjustment'
      UNION ALL
      SELECT rf.id::text,rf.recorded_at::text,'refund'::text,'recorded'::text,
        'Refund recorded'::text,-rf.credits,-rf.amount,p.currency,rf.external_reference
      FROM purchase_refunds rf JOIN purchases p ON p.id=rf.purchase_id WHERE p.user_id=$1
    ) timeline ORDER BY created_at DESC,id DESC LIMIT 100"#)
    .bind(user).fetch_all(pool).await
}

async fn my_activity(
    State(s): State<AppState>,
    h: HeaderMap,
) -> ApiResult<Json<serde_json::Value>> {
    let user = authorize(&s, &h).await?;
    let rows = activity_rows(&s.pool, user).await.map_err(unavailable)?;
    Ok(Json(
        serde_json::json!({"activity":activity_json(rows).map_err(unavailable)?}),
    ))
}

async fn validate_export_range(
    pool: &PgPool,
    range: &FinanceExportRange,
) -> ApiResult<()> {
    if !valid_iso_date(&range.from) || !valid_iso_date(&range.to) || range.from > range.to {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            "from and to must be valid YYYY-MM-DD dates in ascending order",
        ));
    }
    let in_range = sqlx::query_scalar::<_, bool>(
        "SELECT $1::date <= $2::date AND ($2::date - $1::date) <= 366",
    )
    .bind(&range.from)
    .bind(&range.to)
    .fetch_one(pool)
    .await
    .map_err(|error| {
        if error
            .as_database_error()
            .and_then(|database| database.code())
            .is_some_and(|code| code.starts_with("22"))
        {
            ApiError(StatusCode::BAD_REQUEST, "invalid calendar date")
        } else {
            unavailable(error)
        }
    })?;
    if !in_range {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            "finance export range cannot exceed 367 calendar days",
        ));
    }
    Ok(())
}

async fn my_activity_export(
    State(s): State<AppState>,
    h: HeaderMap,
    Query(range): Query<FinanceExportRange>,
) -> ApiResult<Json<serde_json::Value>> {
    let user = authorize(&s, &h).await?;
    validate_export_range(&s.pool, &range).await?;
    let rows = sqlx::query(
        r#"SELECT * FROM (
          SELECT p.id::text,p.created_at::text AS created_at,'purchase'::text AS event_type,p.status,
            CASE WHEN m.id IS NULL THEN 'Credit pack purchase' ELSE 'Admin-assisted payment' END::text AS description,
            p.credits AS credits_delta,p.amount_cents AS amount,p.currency,
            COALESCE(m.external_reference,p.provider_reference,p.checkout_id) AS reference
          FROM purchases p LEFT JOIN manual_payment_records m ON m.purchase_id=p.id
          WHERE p.user_id=$1 AND p.created_at >= $2::date AND p.created_at < ($3::date + interval '1 day')
          UNION ALL
          SELECT rf.id::text,rf.recorded_at::text,'refund'::text,'completed'::text,'Completed refund'::text,
            -rf.credits,-rf.amount,p.currency,rf.external_reference
          FROM purchase_refunds rf JOIN purchases p ON p.id=rf.purchase_id
          WHERE p.user_id=$1 AND rf.recorded_at >= $2::date AND rf.recorded_at < ($3::date + interval '1 day')
          UNION ALL
          SELECT r.id::text,r.settled_at::text,'usage'::text,r.status,
            CASE WHEN r.fast THEN 'Fast generation session' ELSE 'Standard generation session' END::text,
            -r.consumed,NULL::bigint,NULL::text,r.id::text
          FROM reservations r WHERE r.user_id=$1 AND r.status<>'reserved'
            AND r.settled_at >= $2::date AND r.settled_at < ($3::date + interval '1 day')
          UNION ALL
          SELECT le.id::text,le.created_at::text,'credit_adjustment'::text,'recorded'::text,
            'Administrator credit adjustment'::text,le.available_delta,NULL::bigint,NULL::text,NULL::text
          FROM ledger_entries le WHERE le.user_id=$1 AND le.event='admin_adjustment'
            AND le.created_at >= $2::date AND le.created_at < ($3::date + interval '1 day')
        ) timeline ORDER BY created_at,id LIMIT 10001"#,
    )
    .bind(user)
    .bind(&range.from)
    .bind(&range.to)
    .fetch_all(&s.pool)
    .await
    .map_err(unavailable)?;
    if rows.len() > 10_000 {
        return Err(ApiError(
            StatusCode::UNPROCESSABLE_ENTITY,
            "statement exceeds 10000 rows; choose a shorter date range",
        ));
    }
    Ok(Json(serde_json::json!({
        "from": range.from,
        "to": range.to,
        "records": activity_json(rows).map_err(unavailable)?
    })))
}

async fn my_notifications(
    State(s): State<AppState>,
    h: HeaderMap,
) -> ApiResult<Json<serde_json::Value>> {
    let user = authorize(&s, &h).await?;
    notifications_for(&s, user).await
}
async fn admin_notifications(
    State(s): State<AppState>,
    h: HeaderMap,
) -> ApiResult<Json<serde_json::Value>> {
    let user = require_admin(&s, &h).await?;
    notifications_for(&s, user).await
}
async fn notifications_for(s: &AppState, user: Uuid) -> ApiResult<Json<serde_json::Value>> {
    let rows=sqlx::query("SELECT id,event_type,title,body,source_type,source_id,details,created_at::text AS created_at,read_at IS NOT NULL AS is_read FROM notifications WHERE recipient_id=$1 ORDER BY created_at DESC,id DESC LIMIT 100")
        .bind(user).fetch_all(&s.pool).await.map_err(unavailable)?;
    let list=rows.into_iter().map(|row|Ok(serde_json::json!({
        "id":row.try_get::<Uuid,_>("id")?,"event_type":row.try_get::<String,_>("event_type")?,
        "title":row.try_get::<String,_>("title")?,"body":row.try_get::<String,_>("body")?,
        "source_type":row.try_get::<String,_>("source_type")?,"source_id":row.try_get::<Uuid,_>("source_id")?,
        "details":row.try_get::<serde_json::Value,_>("details")?,"created_at":row.try_get::<String,_>("created_at")?,
        "is_read":row.try_get::<bool,_>("is_read")?
    }))).collect::<Result<Vec<_>,sqlx::Error>>().map_err(unavailable)?;
    let unread = list.iter().filter(|n| n["is_read"] == false).count();
    Ok(Json(
        serde_json::json!({"notifications":list,"unread":unread}),
    ))
}
async fn mark_my_notification(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    let user = authorize(&s, &h).await?;
    mark_notification(&s, user, id).await
}
async fn mark_admin_notification(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    let user = require_admin(&s, &h).await?;
    mark_notification(&s, user, id).await
}
async fn mark_notification(s: &AppState, user: Uuid, id: Uuid) -> ApiResult<StatusCode> {
    let changed = sqlx::query(
        "UPDATE notifications SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND recipient_id=$2",
    )
    .bind(id)
    .bind(user)
    .execute(&s.pool)
    .await
    .map_err(unavailable)?
    .rows_affected();
    if changed == 0 {
        return Err(ApiError(StatusCode::NOT_FOUND, "notification not found"));
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct SessionFailure {
    diagnostic_id: Uuid,
    category: String,
}
async fn report_session_failure(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(r): Json<SessionFailure>,
) -> ApiResult<StatusCode> {
    let user = authorize(&s, &h).await?;
    if !matches!(
        r.category.as_str(),
        "provider_connect" | "provider_session" | "camera_access" | "output_stream"
    ) {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            "invalid session failure category",
        ));
    }
    let key = format!("client_failure:{}:{}", user, r.diagnostic_id);
    let mut tx = s.pool.begin().await.map_err(unavailable)?;
    notify_in_tx(&mut tx, NotificationEvent {
        recipient_id: user,
        event_key: &key,
        event_type: "client_reported_failure",
        title: "Session reported a problem",
        body: "A client-reported session issue was recorded for follow-up. This report is diagnostic telemetry, not provider billing evidence.",
        source_type: "session_diagnostic",
        source_id: r.diagnostic_id,
        details: serde_json::json!({"category":r.category,"source":"client_reported","billing_evidence":false}),
    })
        .await.map_err(unavailable)?;
    tx.commit().await.map_err(unavailable)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn finance(State(s): State<AppState>, h: HeaderMap) -> ApiResult<Json<serde_json::Value>> {
    require_admin(&s, &h).await?;
    let rows=sqlx::query("SELECT currency,COALESCE(SUM(amount_cents),0)::bigint AS gross,COALESCE(SUM(refunded_amount),0)::bigint AS refunds,COALESCE(SUM(credits-refunded_credits),0)::bigint AS credits,COUNT(*)::bigint AS purchases FROM purchases WHERE status IN ('paid','partially_refunded','refunded') GROUP BY currency ORDER BY currency")
        .fetch_all(&s.pool).await.map_err(unavailable)?;
    let revenue=rows.into_iter().map(|r|Ok::<serde_json::Value, sqlx::Error>(serde_json::json!({
        "currency":r.try_get::<String,_>("currency")?,"gross":r.try_get::<i64,_>("gross")?,
        "refunds":r.try_get::<i64,_>("refunds")?,"net":r.try_get::<i64,_>("gross")?-r.try_get::<i64,_>("refunds")?,
        "credits":r.try_get::<i64,_>("credits")?,"purchases":r.try_get::<i64,_>("purchases")?
    }))).collect::<Result<Vec<_>,sqlx::Error>>().map_err(unavailable)?;
    let usage=sqlx::query("SELECT COALESCE(SUM(consumed),0)::bigint AS used,COALESCE(SUM(reserved) FILTER (WHERE status='reserved'),0)::bigint AS reserved,COUNT(*) FILTER (WHERE status='reserved')::bigint AS active_sessions FROM reservations")
        .fetch_one(&s.pool).await.map_err(unavailable)?;
    let reconciliation=sqlx::query("SELECT provider,currency,status,COUNT(*)::bigint AS count,COALESCE(SUM(amount_cents),0)::bigint AS amount FROM purchases WHERE status IN ('pending','processing','failed','canceled','expired') GROUP BY provider,currency,status ORDER BY provider,currency,status")
        .fetch_all(&s.pool).await.map_err(unavailable)?;
    let reconciliation=reconciliation.into_iter().map(|r|Ok::<serde_json::Value, sqlx::Error>(serde_json::json!({
        "provider":r.try_get::<String,_>("provider")?,"currency":r.try_get::<String,_>("currency")?,
        "status":r.try_get::<String,_>("status")?,"count":r.try_get::<i64,_>("count")?,"amount":r.try_get::<i64,_>("amount")?
    }))).collect::<Result<Vec<_>,sqlx::Error>>().map_err(unavailable)?;
    let snapshot=sqlx::query("SELECT balance_credits,alert_threshold,observation_source,source_reference,observed_at::text AS observed_at,notes FROM provider_balance_snapshots WHERE provider='decart' ORDER BY observed_at DESC LIMIT 1")
        .fetch_optional(&s.pool).await.map_err(unavailable)?;
    let snapshot=snapshot.map(|r|Ok::<serde_json::Value, sqlx::Error>(serde_json::json!({
        "balance_credits":r.try_get::<i64,_>("balance_credits")?,"observation_source":r.try_get::<String,_>("observation_source")?,
        "alert_threshold":r.try_get::<i64,_>("alert_threshold")?,
        "source_reference":r.try_get::<String,_>("source_reference")?,"observed_at":r.try_get::<String,_>("observed_at")?,
        "notes":r.try_get::<String,_>("notes")?
    }))).transpose().map_err(unavailable)?;
    Ok(Json(serde_json::json!({
        "revenue":revenue,"credits_used":usage.try_get::<i64,_>("used").map_err(unavailable)?,
        "credits_reserved":usage.try_get::<i64,_>("reserved").map_err(unavailable)?,
        "active_sessions":usage.try_get::<i64,_>("active_sessions").map_err(unavailable)?,
        "supplier_cost":{"status":"not_measured","measured_usd_cents":null,"estimated_usd_cents":null,
            "explanation":"Provider-issued per-session billing records are unavailable; Meno credit use is not a supplier invoice."},
        "reconciliation":reconciliation,"provider_balance":snapshot
    })))
}

#[derive(Deserialize)]
struct FinanceExportRange {
    from: String,
    to: String,
}

fn valid_iso_date(value: &str) -> bool {
    value.len() == 10
        && value.as_bytes()[4] == b'-'
        && value.as_bytes()[7] == b'-'
        && value
            .bytes()
            .enumerate()
            .all(|(index, byte)| index == 4 || index == 7 || byte.is_ascii_digit())
}

async fn finance_export(
    State(s): State<AppState>,
    h: HeaderMap,
    Query(range): Query<FinanceExportRange>,
) -> ApiResult<Json<serde_json::Value>> {
    require_admin(&s, &h).await?;
    validate_export_range(&s.pool, &range).await?;

    let rows = sqlx::query(
        r#"SELECT to_char(occurred_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS occurred_at,
          customer_email,record_type,status,method,currency,amount_minor,credits_delta,reference,admin_email,reason
        FROM (
          SELECT p.created_at AS occurred_at,u.email AS customer_email,'purchase'::text AS record_type,
            p.status,CASE WHEN m.id IS NOT NULL THEN m.payment_method WHEN p.provider='notchpay' THEN 'mobile_money' WHEN p.provider='stripe_test' THEN 'stripe_test' ELSE p.provider END::text AS method,
            p.currency,p.amount_cents AS amount_minor,p.credits AS credits_delta,
            COALESCE(m.external_reference,p.provider_reference,p.checkout_id) AS reference,
            verifier.email AS admin_email,COALESCE(m.reason,'')::text AS reason
          FROM purchases p JOIN users u ON u.id=p.user_id
          LEFT JOIN manual_payment_records m ON m.purchase_id=p.id
          LEFT JOIN users verifier ON verifier.id=m.verified_by
          WHERE p.created_at >= $1::date AND p.created_at < ($2::date + interval '1 day')
          UNION ALL
          SELECT r.recorded_at,u.email,'refund'::text,'completed'::text,'external_refund'::text,
            p.currency,-r.amount,-r.credits,r.external_reference,admin.email,r.reason
          FROM purchase_refunds r JOIN purchases p ON p.id=r.purchase_id
          JOIN users u ON u.id=p.user_id JOIN users admin ON admin.id=r.admin_id
          WHERE r.recorded_at >= $1::date AND r.recorded_at < ($2::date + interval '1 day')
          UNION ALL
          SELECT r.settled_at,u.email,'usage'::text,r.status,CASE WHEN r.fast THEN 'fast' ELSE 'standard' END::text,
            NULL::text,NULL::bigint,-r.consumed,r.id::text,NULL::text,''::text
          FROM reservations r JOIN users u ON u.id=r.user_id
          WHERE r.status<>'reserved' AND r.settled_at >= $1::date AND r.settled_at < ($2::date + interval '1 day')
          UNION ALL
          SELECT le.created_at,u.email,'credit_adjustment'::text,'recorded'::text,'admin_adjustment'::text,
            NULL::text,NULL::bigint,le.available_delta,NULL::text,NULL::text,''::text
          FROM ledger_entries le JOIN users u ON u.id=le.user_id
          WHERE le.event='admin_adjustment' AND le.created_at >= $1::date AND le.created_at < ($2::date + interval '1 day')
        ) report ORDER BY occurred_at,record_type LIMIT 10001"#,
    )
    .bind(&range.from)
    .bind(&range.to)
    .fetch_all(&s.pool)
    .await
    .map_err(unavailable)?;

    if rows.len() > 10_000 {
        return Err(ApiError(
            StatusCode::UNPROCESSABLE_ENTITY,
            "export exceeds 10000 rows; choose a shorter date range",
        ));
    }
    let records = rows
        .into_iter()
        .map(|row| {
            Ok(serde_json::json!({
                "occurred_at": row.try_get::<String, _>("occurred_at")?,
                "customer_email": row.try_get::<String, _>("customer_email")?,
                "record_type": row.try_get::<String, _>("record_type")?,
                "status": row.try_get::<String, _>("status")?,
                "method": row.try_get::<Option<String>, _>("method")?,
                "currency": row.try_get::<Option<String>, _>("currency")?,
                "amount_minor": row.try_get::<Option<i64>, _>("amount_minor")?,
                "credits_delta": row.try_get::<i64, _>("credits_delta")?,
                "reference": row.try_get::<Option<String>, _>("reference")?,
                "admin_email": row.try_get::<Option<String>, _>("admin_email")?,
                "reason": row.try_get::<String, _>("reason")?,
            }))
        })
        .collect::<Result<Vec<_>, sqlx::Error>>()
        .map_err(unavailable)?;
    Ok(Json(serde_json::json!({
        "from": range.from,
        "to": range.to,
        "records": records
    })))
}

async fn account_finance(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(target): Path<Uuid>,
) -> ApiResult<Json<serde_json::Value>> {
    require_admin(&s, &h).await?;
    let profile =
        sqlx::query("SELECT id,email,created_at::text AS created_at FROM users WHERE id=$1")
            .bind(target)
            .fetch_optional(&s.pool)
            .await
            .map_err(unavailable)?
            .ok_or(ApiError(StatusCode::NOT_FOUND, "account not found"))?;
    let activity = activity_rows(&s.pool, target).await.map_err(unavailable)?;
    let notifications=sqlx::query("SELECT id,event_type,title,body,created_at::text AS created_at,read_at IS NOT NULL AS is_read FROM notifications WHERE recipient_id=$1 ORDER BY created_at DESC LIMIT 25")
        .bind(target).fetch_all(&s.pool).await.map_err(unavailable)?;
    let notifications=notifications.into_iter().map(|r|Ok::<serde_json::Value, sqlx::Error>(serde_json::json!({
        "id":r.try_get::<Uuid,_>("id")?,"event_type":r.try_get::<String,_>("event_type")?,
        "title":r.try_get::<String,_>("title")?,"body":r.try_get::<String,_>("body")?,
        "created_at":r.try_get::<String,_>("created_at")?,"is_read":r.try_get::<bool,_>("is_read")?
    }))).collect::<Result<Vec<_>,sqlx::Error>>().map_err(unavailable)?;
    Ok(Json(serde_json::json!({
        "account":{"id":profile.try_get::<Uuid,_>("id").map_err(unavailable)?,
            "email":profile.try_get::<String,_>("email").map_err(unavailable)?,
            "created_at":profile.try_get::<String,_>("created_at").map_err(unavailable)?},
        "activity":activity_json(activity).map_err(unavailable)?,"notifications":notifications
    })))
}

#[derive(Deserialize)]
struct ManualPayment {
    customer_id: Uuid,
    method: String,
    currency: String,
    amount: i64,
    credits: i64,
    reference: String,
    verification_note: String,
    reason: String,
}
async fn record_manual_payment(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(r): Json<ManualPayment>,
) -> ApiResult<StatusCode> {
    let actor = require_admin(&s, &h).await?;
    let key = idempotency_key(&h)?;
    if !matches!(r.method.as_str(), "card" | "bank_transfer")
        || !matches!(r.currency.as_str(), "usd" | "xaf")
        || r.amount <= 0
        || r.amount > 100_000_000
        || r.credits <= 0
        || r.credits > 1_000_000_000
        || r.reference.trim().len() < 3
        || r.reference.len() > 160
        || r.reference.chars().any(char::is_control)
        || r.verification_note.trim().is_empty()
        || r.verification_note.len() > 1000
        || r.reason.trim().len() < 5
        || r.reason.len() > 500
    {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            "invalid manual payment record",
        ));
    }
    let hash = hex::encode(Sha256::digest(format!(
        "{}:{}:{}:{}:{}:{}:{}:{}",
        r.customer_id,
        r.method,
        r.currency,
        r.amount,
        r.credits,
        r.reference,
        r.verification_note,
        r.reason
    )));
    let id = Uuid::new_v4();
    let mut tx = s.pool.begin().await.map_err(unavailable)?;
    lock_idempotency_key(&mut tx, actor, key)
        .await
        .map_err(unavailable)?;
    if let Some(old) =
        sqlx::query("SELECT request_hash FROM admin_audit WHERE actor=$1 AND idempotency_key=$2")
            .bind(actor)
            .bind(key)
            .fetch_optional(&mut *tx)
            .await
            .map_err(unavailable)?
    {
        if old
            .try_get::<String, _>("request_hash")
            .map_err(unavailable)?
            != hash
        {
            return Err(ApiError(
                StatusCode::CONFLICT,
                "idempotency key conflicts with another operation",
            ));
        }
        tx.commit().await.map_err(unavailable)?;
        return Ok(StatusCode::NO_CONTENT);
    }
    sqlx::query("SELECT user_id FROM wallets WHERE user_id=$1 FOR UPDATE")
        .bind(r.customer_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(unavailable)?;
    let purchase_id = Uuid::new_v4();
    sqlx::query("INSERT INTO purchases(id,user_id,idempotency_key,amount_cents,credits,provider,currency,status) VALUES($1,$2,$3,$4,$5,'manual',$6,'paid')")
        .bind(purchase_id).bind(r.customer_id).bind(format!("manual:{actor}:{key}")).bind(r.amount).bind(r.credits).bind(&r.currency)
        .execute(&mut *tx).await.map_err(unavailable)?;
    sqlx::query("INSERT INTO manual_payment_records(id,purchase_id,payment_method,external_reference,verification_note,reason,verified_by) VALUES($1,$2,$3,$4,$5,$6,$7)")
        .bind(id).bind(purchase_id).bind(&r.method).bind(r.reference.trim()).bind(r.verification_note.trim()).bind(r.reason.trim()).bind(actor)
        .execute(&mut *tx).await.map_err(|e| unique_conflict(e, "payment reference has already been recorded"))?;
    sqlx::query("INSERT INTO entitlements(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING")
        .bind(r.customer_id)
        .execute(&mut *tx)
        .await
        .map_err(unavailable)?;
    sqlx::query("UPDATE wallets SET available=available+$2,version=version+1 WHERE user_id=$1")
        .bind(r.customer_id)
        .bind(r.credits)
        .execute(&mut *tx)
        .await
        .map_err(unavailable)?;
    sqlx::query("INSERT INTO ledger_entries(user_id,event,available_delta,reserved_delta) VALUES($1,'purchase',$2,0)").bind(r.customer_id).bind(r.credits).execute(&mut *tx).await.map_err(unavailable)?;
    sqlx::query("INSERT INTO admin_audit(actor,target,action,reason,idempotency_key,request_hash) VALUES($1,$2,'manual_payment.recorded',$3,$4,$5)")
        .bind(actor).bind(r.customer_id).bind(&r.reason).bind(key).bind(hash).execute(&mut *tx).await.map_err(unavailable)?;
    notify_in_tx(&mut tx, NotificationEvent {
        recipient_id: r.customer_id,
        event_key: &format!("manual_payment:{purchase_id}"),
        event_type: "payment_received",
        title: "Manual payment recorded",
        body: &format!("{} credits were added to your wallet.", r.credits),
        source_type: "purchase",
        source_id: purchase_id,
        details: serde_json::json!({"currency":r.currency,"amount":r.amount,"method":r.method}),
    })
    .await
    .map_err(unavailable)?;
    sqlx::query("SELECT pg_notify('wallet_changed',$1)")
        .bind(r.customer_id.to_string())
        .execute(&mut *tx)
        .await
        .map_err(unavailable)?;
    tx.commit().await.map_err(unavailable)?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct RefundRecord {
    amount: i64,
    credits: i64,
    reference: String,
    verification_note: String,
    reason: String,
}
async fn record_refund(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(purchase_id): Path<Uuid>,
    Json(r): Json<RefundRecord>,
) -> ApiResult<StatusCode> {
    let actor = require_admin(&s, &h).await?;
    let key = idempotency_key(&h)?;
    if r.amount <= 0
        || r.credits <= 0
        || r.reference.trim().len() < 3
        || r.reference.len() > 160
        || r.reference.chars().any(char::is_control)
        || r.verification_note.trim().is_empty()
        || r.verification_note.len() > 1000
        || r.reason.trim().len() < 5
        || r.reason.len() > 500
    {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            "invalid completed refund record",
        ));
    }
    let hash = hex::encode(Sha256::digest(format!(
        "{purchase_id}:{}:{}:{}:{}:{}",
        r.amount, r.credits, r.reference, r.verification_note, r.reason
    )));
    let refund_id = Uuid::new_v4();
    let mut tx = s.pool.begin().await.map_err(unavailable)?;
    lock_idempotency_key(&mut tx, actor, key)
        .await
        .map_err(unavailable)?;
    let purchase=sqlx::query("SELECT user_id,amount_cents,credits,refunded_amount,refunded_credits,currency,status FROM purchases WHERE id=$1 FOR UPDATE")
        .bind(purchase_id).fetch_optional(&mut *tx).await.map_err(unavailable)?
        .ok_or(ApiError(StatusCode::NOT_FOUND,"purchase not found"))?;
    if let Some(old) =
        sqlx::query("SELECT request_hash FROM admin_audit WHERE actor=$1 AND idempotency_key=$2")
            .bind(actor)
            .bind(key)
            .fetch_optional(&mut *tx)
            .await
            .map_err(unavailable)?
    {
        if old
            .try_get::<String, _>("request_hash")
            .map_err(unavailable)?
            != hash
        {
            return Err(ApiError(
                StatusCode::CONFLICT,
                "idempotency key conflicts with another operation",
            ));
        }
        tx.commit().await.map_err(unavailable)?;
        return Ok(StatusCode::NO_CONTENT);
    }
    let customer: Uuid = purchase.try_get("user_id").map_err(unavailable)?;
    let currency: String = purchase.try_get("currency").map_err(unavailable)?;
    let amount: i64 = purchase.try_get("amount_cents").map_err(unavailable)?;
    let credits: i64 = purchase.try_get("credits").map_err(unavailable)?;
    let refunded_amount: i64 = purchase.try_get("refunded_amount").map_err(unavailable)?;
    let refunded_credits: i64 = purchase.try_get("refunded_credits").map_err(unavailable)?;
    let status: String = purchase.try_get("status").map_err(unavailable)?;
    if !matches!(status.as_str(), "paid" | "partially_refunded")
        || r.amount > amount - refunded_amount
        || r.credits > credits - refunded_credits
    {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "refund exceeds the remaining paid purchase",
        ));
    }
    sqlx::query("SELECT user_id FROM wallets WHERE user_id=$1 FOR UPDATE")
        .bind(customer)
        .fetch_one(&mut *tx)
        .await
        .map_err(unavailable)?;
    let wallet: i64 = sqlx::query_scalar("SELECT available FROM wallets WHERE user_id=$1")
        .bind(customer)
        .fetch_one(&mut *tx)
        .await
        .map_err(unavailable)?;
    if wallet < r.credits {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "customer has consumed credits; reconcile usage before recording this refund",
        ));
    }
    sqlx::query("INSERT INTO purchase_refunds(id,purchase_id,admin_id,amount,credits,external_reference,reason,verification_note) VALUES($1,$2,$3,$4,$5,$6,$7,$8)")
        .bind(refund_id).bind(purchase_id).bind(actor).bind(r.amount).bind(r.credits).bind(r.reference.trim()).bind(&r.reason).bind(r.verification_note.trim())
        .execute(&mut *tx).await.map_err(|e| unique_conflict(e, "refund reference has already been recorded"))?;
    let new_amount = refunded_amount + r.amount;
    let new_credits = refunded_credits + r.credits;
    let new_status = if new_amount == amount && new_credits == credits {
        "refunded"
    } else {
        "partially_refunded"
    };
    sqlx::query(
        "UPDATE purchases SET refunded_amount=$2,refunded_credits=$3,status=$4 WHERE id=$1",
    )
    .bind(purchase_id)
    .bind(new_amount)
    .bind(new_credits)
    .bind(new_status)
    .execute(&mut *tx)
    .await
    .map_err(unavailable)?;
    sqlx::query("UPDATE wallets SET available=available-$2,version=version+1 WHERE user_id=$1")
        .bind(customer)
        .bind(r.credits)
        .execute(&mut *tx)
        .await
        .map_err(unavailable)?;
    sqlx::query("INSERT INTO ledger_entries(user_id,event,available_delta,reserved_delta) VALUES($1,'refund',$2,0)").bind(customer).bind(-r.credits).execute(&mut *tx).await.map_err(unavailable)?;
    sqlx::query("INSERT INTO admin_audit(actor,target,action,reason,idempotency_key,request_hash) VALUES($1,$2,'refund.recorded',$3,$4,$5)")
        .bind(actor).bind(customer).bind(&r.reason).bind(key).bind(hash).execute(&mut *tx).await.map_err(unavailable)?;
    notify_in_tx(&mut tx, NotificationEvent {
        recipient_id: customer,
        event_key: &format!("refund:{refund_id}"),
        event_type: "refund_recorded",
        title: "Refund recorded",
        body: &format!("{} credits were removed after a completed refund.", r.credits),
        source_type: "refund",
        source_id: refund_id,
        details: serde_json::json!({"amount":r.amount,"currency":currency}),
    })
    .await
    .map_err(unavailable)?;
    sqlx::query("SELECT pg_notify('wallet_changed',$1)")
        .bind(customer.to_string())
        .execute(&mut *tx)
        .await
        .map_err(unavailable)?;
    tx.commit().await.map_err(unavailable)?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct BalanceSnapshot {
    balance_credits: i64,
    alert_threshold: i64,
    reference: String,
    notes: String,
}
async fn provider_balance(
    State(s): State<AppState>,
    h: HeaderMap,
) -> ApiResult<Json<serde_json::Value>> {
    require_admin(&s, &h).await?;
    let rows=sqlx::query("SELECT id,balance_credits,alert_threshold,observation_source,source_reference,observed_at::text AS observed_at,notes FROM provider_balance_snapshots WHERE provider='decart' ORDER BY observed_at DESC LIMIT 90")
        .fetch_all(&s.pool).await.map_err(unavailable)?;
    let snapshots=rows.into_iter().map(|r|Ok::<serde_json::Value, sqlx::Error>(serde_json::json!({
        "id":r.try_get::<Uuid,_>("id")?,"balance_credits":r.try_get::<i64,_>("balance_credits")?,
        "alert_threshold":r.try_get::<i64,_>("alert_threshold")?,
        "observation_source":r.try_get::<String,_>("observation_source")?,"source_reference":r.try_get::<String,_>("source_reference")?,
        "observed_at":r.try_get::<String,_>("observed_at")?,"notes":r.try_get::<String,_>("notes")?
    }))).collect::<Result<Vec<_>,sqlx::Error>>().map_err(unavailable)?;
    Ok(Json(
        serde_json::json!({"snapshots":snapshots,"latest":snapshots.first()}),
    ))
}
async fn record_provider_balance(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(r): Json<BalanceSnapshot>,
) -> ApiResult<StatusCode> {
    let actor = require_admin(&s, &h).await?;
    if r.balance_credits < 0
        || r.alert_threshold < 0
        || r.reference.trim().len() < 3
        || r.reference.len() > 160
        || r.reference.chars().any(char::is_control)
        || r.notes.trim().is_empty()
        || r.notes.len() > 500
    {
        return Err(ApiError(
            StatusCode::BAD_REQUEST,
            "invalid provider balance observation",
        ));
    }
    let id = Uuid::new_v4();
    let mut tx = s.pool.begin().await.map_err(unavailable)?;
    sqlx::query("INSERT INTO provider_balance_snapshots(id,provider,balance_credits,alert_threshold,observation_source,source_reference,observed_by,notes) VALUES($1,'decart',$2,$3,'manual_statement',$4,$5,$6)")
        .bind(id).bind(r.balance_credits).bind(r.alert_threshold).bind(r.reference.trim()).bind(actor).bind(r.notes.trim()).execute(&mut *tx).await.map_err(unavailable)?;
    let key = Uuid::new_v4().to_string();
    sqlx::query("INSERT INTO admin_audit(actor,action,reason,idempotency_key,request_hash) VALUES($1,'provider_balance.recorded',$2,$3,'')")
        .bind(actor).bind(&r.notes).bind(key).execute(&mut *tx).await.map_err(unavailable)?;
    sqlx::query("INSERT INTO notifications(id,recipient_id,event_key,event_type,title,body,source_type,source_id,details) SELECT gen_random_uuid(),id,'provider_balance:'||$1,'provider_balance_observed','Provider balance updated',$2,'provider_balance',$3,jsonb_build_object('balance_credits',$4,'observation_source','manual_statement') FROM users WHERE role='admin' ON CONFLICT(recipient_id,event_key) DO NOTHING")
        .bind(id.to_string()).bind(r.notes.trim()).bind(id).bind(r.balance_credits).execute(&mut *tx).await.map_err(unavailable)?;
    if r.balance_credits <= r.alert_threshold {
        sqlx::query("INSERT INTO notifications(id,recipient_id,event_key,event_type,title,body,source_type,source_id,details) SELECT gen_random_uuid(),id,'low_provider_balance:'||$1,'low_provider_balance','Low Decart credit balance','The recorded supplier balance is at or below the configured alert threshold.','provider_balance',$2,jsonb_build_object('balance_credits',$3,'alert_threshold',$4,'observation_source','manual_statement') FROM users WHERE role='admin' ON CONFLICT(recipient_id,event_key) DO NOTHING")
            .bind(id.to_string()).bind(id).bind(r.balance_credits).bind(r.alert_threshold).execute(&mut *tx).await.map_err(unavailable)?;
    }
    tx.commit().await.map_err(unavailable)?;
    Ok(StatusCode::NO_CONTENT)
}

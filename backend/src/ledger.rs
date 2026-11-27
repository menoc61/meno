use anyhow::{bail, Result};
use meno_shared::{Balance, Reservation, ReserveRequest};
use sqlx::PgPool;
use uuid::Uuid;
/// The wallet is always locked before its reservations. All mutation paths use this lock order.
pub async fn balance(pool: &PgPool, user: Uuid) -> Result<Balance> {
    let row = sqlx::query!(
        "SELECT available,reserved,version FROM wallets WHERE user_id=$1",
        user
    )
    .fetch_one(pool)
    .await?;
    Ok(Balance {
        available: row.available,
        reserved: row.reserved,
        version: row.version,
    })
}
pub async fn reserve(
    pool: &PgPool,
    user: Uuid,
    key: &str,
    request: &ReserveRequest,
) -> Result<Reservation> {
    if key.is_empty() || key.len() > 128 || !key.bytes().all(|b| b.is_ascii_graphic()) {
        bail!("invalid idempotency key")
    }
    if !(1..=120).contains(&request.seconds) {
        bail!("duration must be 1..120 seconds")
    }
    let role: Option<String> = sqlx::query_scalar("SELECT role FROM users WHERE id=$1")
        .bind(user)
        .fetch_optional(pool)
        .await?;
    if role.as_deref() == Some("admin") {
        let model_exists: Option<String> =
            sqlx::query_scalar("SELECT model FROM pricing WHERE model=$1")
                .bind(&request.model)
                .fetch_optional(pool)
                .await?;
        if model_exists.is_none() {
            bail!("unknown model")
        }
        return Ok(Reservation {
            id: Uuid::new_v4(),
            user_id: user,
            model: request.model.clone(),
            reserved: 0,
            consumed: 0,
            status: "consumed".into(),
            duration_seconds: request.seconds,
        });
    }
    let id = Uuid::new_v4();
    let row=sqlx::query!(r#"SELECT id AS "id!",user_id AS "user_id!",model AS "model!",reserved AS "reserved!",consumed AS "consumed!",status AS "status!",duration_seconds AS "duration_seconds!" FROM reserve_credits($1,$2,$3,$4,$5,$6)"#,id,user,key,request.model,request.seconds,request.fast).fetch_one(pool).await.map_err(|e|{
        if let Some(db)=e.as_database_error(){match db.message(){"insufficient credits"|"idempotency key conflicts with another request"|"unknown model"|"invalid reservation"=>return anyhow::anyhow!(db.message().to_string()),_=>{}}}
        anyhow::Error::from(e)
    })?;
    Ok(Reservation {
        id: row.id,
        user_id: row.user_id,
        model: row.model,
        reserved: row.reserved,
        consumed: row.consumed,
        status: row.status,
        duration_seconds: row.duration_seconds,
    })
}
/// Trusted server settlement only. Never expose a client-controlled "used credits" endpoint.
pub async fn settle(pool: &PgPool, user: Uuid, id: Uuid, used: i64) -> Result<Balance> {
    let mut tx = pool.begin().await?;
    sqlx::query!(
        "SELECT user_id FROM wallets WHERE user_id=$1 FOR UPDATE",
        user
    )
    .fetch_one(&mut *tx)
    .await?;
    let reservation = sqlx::query!(
        "SELECT reserved,consumed,status FROM reservations WHERE id=$1 AND user_id=$2 FOR UPDATE",
        id,
        user
    )
    .fetch_one(&mut *tx)
    .await?;
    if used < 0 || used > reservation.reserved {
        bail!("invalid consumption")
    }
    if reservation.status != "reserved" {
        if reservation.consumed != used {
            bail!("conflicting settlement")
        }
        tx.commit().await?;
        return balance(pool, user).await;
    }
    let refund = reservation.reserved - used;
    sqlx::query!("UPDATE wallets SET reserved=reserved-$2,available=available+$3,version=version+1 WHERE user_id=$1",user,reservation.reserved,refund).execute(&mut *tx).await?;
    let status = if used == 0 { "refunded" } else { "consumed" };
    sqlx::query!(
        "UPDATE reservations SET status=$2,consumed=$3,settled_at=now() WHERE id=$1",
        id,
        status,
        used
    )
    .execute(&mut *tx)
    .await?;
    sqlx::query!("INSERT INTO ledger_entries(user_id,reservation_id,event,available_delta,reserved_delta) VALUES($1,$2,$3,$4,$5)",user,id,status,refund,-reservation.reserved).execute(&mut *tx).await?;
    crate::operations::notify_in_tx(
        &mut tx,
        user,
        &format!("reservation-settled:{id}"),
        if used == 0 { "session_released" } else { "usage_settled" },
        if used == 0 { "Session reservation released" } else { "Session usage recorded" },
        if used == 0 { "Reserved credits were returned to your wallet." } else { "Your session usage has been settled against reserved credits." },
        "reservation",
        id,
        serde_json::json!({"consumed_credits":used,"released_credits":refund}),
    ).await?;
    sqlx::query!("SELECT pg_notify('wallet_changed',$1)", user.to_string())
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    balance(pool, user).await
}

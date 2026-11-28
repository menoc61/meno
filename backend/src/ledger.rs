use anyhow::{bail, Result};
use meno_shared::{Balance, Reservation, ReserveRequest};
use sqlx::PgPool;
use std::{error::Error, fmt};
use uuid::Uuid;

#[derive(Debug)]
pub enum ReserveError {
    InvalidIdempotencyKey,
    InvalidDuration,
    InvalidReservation,
    AccountNotFound,
    UnknownModel,
    InsufficientCredits,
    IdempotencyConflict,
    Database(sqlx::Error),
}

impl fmt::Display for ReserveError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(match self {
            Self::InvalidIdempotencyKey => "invalid idempotency key",
            Self::InvalidDuration => "duration must be 1..120 seconds",
            Self::InvalidReservation => "invalid reservation",
            Self::AccountNotFound => "account not found",
            Self::UnknownModel => "unknown model",
            Self::InsufficientCredits => "insufficient credits",
            Self::IdempotencyConflict => "idempotency key conflicts with another request",
            Self::Database(_) => "reservation database operation failed",
        })
    }
}

impl Error for ReserveError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            Self::Database(error) => Some(error),
            _ => None,
        }
    }
}

fn reserve_sql_error(error: sqlx::Error) -> ReserveError {
    if let Some(database) = error.as_database_error() {
        if let Some(domain_error) = reserve_error_for_sqlstate(database.code().as_deref()) {
            return domain_error;
        }
    }
    ReserveError::Database(error)
}

fn reserve_error_for_sqlstate(code: Option<&str>) -> Option<ReserveError> {
    match code {
        Some("PZ001") => Some(ReserveError::InvalidReservation),
        Some("PZ002") => Some(ReserveError::AccountNotFound),
        Some("PZ003") => Some(ReserveError::IdempotencyConflict),
        Some("PZ004") => Some(ReserveError::UnknownModel),
        Some("PZ005") => Some(ReserveError::InsufficientCredits),
        _ => None,
    }
}

impl From<sqlx::Error> for ReserveError {
    fn from(error: sqlx::Error) -> Self {
        reserve_sql_error(error)
    }
}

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
) -> std::result::Result<Reservation, ReserveError> {
    if key.is_empty() || key.len() > 128 || !key.bytes().all(|b| b.is_ascii_graphic()) {
        return Err(ReserveError::InvalidIdempotencyKey);
    }
    if !(1..=120).contains(&request.seconds) {
        return Err(ReserveError::InvalidDuration);
    }
    let role: Option<String> = sqlx::query_scalar("SELECT role FROM users WHERE id=$1")
        .bind(user)
        .fetch_optional(pool)
        .await?;
    let Some(role) = role else {
        return Err(ReserveError::AccountNotFound);
    };
    if role == "admin" {
        let model_exists = sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS(SELECT 1 FROM pricing WHERE model=$1)",
        )
        .bind(&request.model)
        .fetch_one(pool)
        .await?;
        if !model_exists {
            return Err(ReserveError::UnknownModel);
        }
        return Ok(Reservation {
            id: Uuid::new_v4(),
            user_id: user,
            model: request.model.clone(),
            reserved: 0,
            consumed: 0,
            status: "reserved".to_string(),
            duration_seconds: request.seconds,
        });
    }
    let id = Uuid::new_v4();
    let row=sqlx::query!(r#"SELECT id AS "id!",user_id AS "user_id!",model AS "model!",reserved AS "reserved!",consumed AS "consumed!",status AS "status!",duration_seconds AS "duration_seconds!" FROM reserve_credits($1,$2,$3,$4,$5,$6)"#,id,user,key,request.model,request.seconds,request.fast).fetch_one(pool).await.map_err(reserve_sql_error)?;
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
    crate::operations::notify_in_tx(&mut tx, crate::operations::NotificationEvent {
        recipient_id: user,
        event_key: &format!("reservation-settled:{id}"),
        event_type: if used == 0 { "session_released" } else { "usage_settled" },
        title: if used == 0 { "Session reservation released" } else { "Session usage recorded" },
        body: if used == 0 {
            "Reserved credits were returned to your wallet."
        } else {
            "Your session usage has been settled against reserved credits."
        },
        source_type: "reservation",
        source_id: id,
        details: serde_json::json!({"consumed_credits":used,"released_credits":refund}),
    }).await?;
    sqlx::query!("SELECT pg_notify('wallet_changed',$1)", user.to_string())
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    balance(pool, user).await
}

#[cfg(test)]
mod reservation_error_tests {
    use super::{reserve_error_for_sqlstate, ReserveError};

    #[test]
    fn maps_only_documented_sqlstates_to_reservation_domain_errors() {
        assert!(matches!(
            reserve_error_for_sqlstate(Some("PZ001")),
            Some(ReserveError::InvalidReservation)
        ));
        assert!(matches!(
            reserve_error_for_sqlstate(Some("PZ002")),
            Some(ReserveError::AccountNotFound)
        ));
        assert!(matches!(
            reserve_error_for_sqlstate(Some("PZ003")),
            Some(ReserveError::IdempotencyConflict)
        ));
        assert!(matches!(
            reserve_error_for_sqlstate(Some("PZ004")),
            Some(ReserveError::UnknownModel)
        ));
        assert!(matches!(
            reserve_error_for_sqlstate(Some("PZ005")),
            Some(ReserveError::InsufficientCredits)
        ));
        assert!(reserve_error_for_sqlstate(None).is_none());
        assert!(reserve_error_for_sqlstate(Some("23505")).is_none());
    }
}

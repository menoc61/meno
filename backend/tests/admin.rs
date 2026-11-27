use anyhow::Result;
use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use fred::prelude::*;
use meno_backend::{
    auth, ledger,
    server::{router, AppState},
};
use sqlx::PgPool;
use std::sync::Arc;
use tower::ServiceExt;
use uuid::Uuid;
async fn state(pool: PgPool) -> Result<AppState> {
    let redis = Builder::from_config(Config::from_url(
        &std::env::var("REDIS_URL").unwrap_or("redis://127.0.0.1:56379".into()),
    )?)
    .build()?;
    redis.init().await?;
    let (updates, _) = tokio::sync::broadcast::channel(16);
    Ok(AppState {
        pool,
        redis,
        jwt_key: Arc::new("test-signing-key-at-least-thirty-two-bytes".into()),
        http: reqwest::Client::new(),
        updates,
        hash_slots: Arc::new(tokio::sync::Semaphore::new(2)),
        streams: Arc::new(tokio::sync::Semaphore::new(4)),
    })
}
async fn user(s: &AppState, admin: bool) -> Result<(Uuid, String)> {
    let id = Uuid::new_v4();
    let role = if admin { "admin" } else { "user" };
    sqlx::query!(
        "INSERT INTO users(id,email,password_hash,role) VALUES($1,$2,'test-only',$3)",
        id,
        format!("{id}@test.local"),
        role
    )
    .execute(&s.pool)
    .await?;
    sqlx::query!("INSERT INTO wallets(user_id,available) VALUES($1,100)", id)
        .execute(&s.pool)
        .await?;
    let token = auth::issue(id, &s.jwt_key, &s.redis).await?.access_token;
    Ok((id, token))
}
#[sqlx::test(migrations = "./migrations")]
async fn admin_routes_reject_regular_and_suspended_accounts(pool: PgPool) -> Result<()> {
    let s = state(pool).await?;
    let (id, token) = user(&s, false).await?;
    let app = router(s.clone());
    let response = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/v1/admin/accounts")
                .header("authorization", format!("Bearer {token}"))
                .body(Body::empty())?,
        )
        .await?;
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    sqlx::query!("UPDATE users SET suspended=true WHERE id=$1", id)
        .execute(&s.pool)
        .await?;
    let response = app
        .oneshot(
            Request::builder()
                .uri("/api/v1/balance")
                .header("authorization", format!("Bearer {token}"))
                .body(Body::empty())?,
        )
        .await?;
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    Ok(())
}
#[sqlx::test(migrations = "./migrations")]
async fn admin_credit_adjustment_is_idempotent_and_audited(pool: PgPool) -> Result<()> {
    let s = state(pool).await?;
    let (_, token) = user(&s, true).await?;
    let (target, _) = user(&s, false).await?;
    let app = router(s.clone());
    for _ in 0..2 {
        let response = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/api/v1/admin/accounts/{target}/credits"))
                    .header("authorization", format!("Bearer {token}"))
                    .header("content-type", "application/json")
                    .header("idempotency-key", "same-credit-adjustment")
                    .body(Body::from(r#"{"delta":50,"reason":"Support adjustment"}"#))?,
            )
            .await?;
        assert_eq!(response.status(), StatusCode::NO_CONTENT)
    }
    assert_eq!(ledger::balance(&s.pool, target).await?.available, 150);
    let count = sqlx::query_scalar!("SELECT COUNT(*) FROM admin_audit WHERE target=$1", target)
        .fetch_one(&s.pool)
        .await?
        .unwrap_or(0);
    assert_eq!(count, 1);
    Ok(())
}
#[sqlx::test(migrations = "./migrations")]
async fn refresh_token_can_only_be_used_once(pool: PgPool) -> Result<()> {
    let s = state(pool).await?;
    let (user, _) = user(&s, false).await?;
    let tokens = auth::issue(user, &s.jwt_key, &s.redis).await?;
    auth::rotate(&tokens.refresh_token, &s.jwt_key, &s.redis).await?;
    assert!(auth::rotate(&tokens.refresh_token, &s.jwt_key, &s.redis)
        .await
        .is_err());
    Ok(())
}

#[sqlx::test(migrations = "./migrations")]
async fn account_list_allows_customers_without_paid_licenses(pool: PgPool) -> Result<()> {
    let s = state(pool).await?;
    let (_, token) = user(&s, true).await?;
    let app = router(s.clone());
    let response = app
        .oneshot(
            Request::builder()
                .uri("/api/v1/admin/accounts")
                .header("authorization", format!("Bearer {token}"))
                .body(Body::empty())?,
        )
        .await?;
    assert_eq!(response.status(), StatusCode::OK);
    let data = axum::body::to_bytes(response.into_body(), 65536).await?;
    let rows: serde_json::Value = serde_json::from_slice(&data)?;
    assert!(rows[0]["license_active"].is_null());
    Ok(())
}

#[sqlx::test(migrations = "./migrations")]
async fn logout_revokes_refresh_token(pool: PgPool) -> Result<()> {
    let s = state(pool).await?;
    let (id, _) = user(&s, false).await?;
    let tokens = auth::issue(id, &s.jwt_key, &s.redis).await?;
    auth::revoke(&tokens.refresh_token, &s.redis).await?;
    assert!(auth::rotate(&tokens.refresh_token, &s.jwt_key, &s.redis)
        .await
        .is_err());
    auth::revoke(&tokens.refresh_token, &s.redis).await?;
    Ok(())
}

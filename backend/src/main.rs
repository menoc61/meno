use anyhow::{Context, Result};
use fred::prelude::*;
use meno_backend::server::{self, AppState};
use sqlx::postgres::PgPoolOptions;
use std::{sync::Arc, time::Duration};
#[tokio::main]
async fn main() -> Result<()> {
    let database = std::env::var("DATABASE_URL").context("DATABASE_URL required")?;
    let redis_url = std::env::var("REDIS_URL").context("REDIS_URL required")?;
    let jwt = std::env::var("JWT_SECRET").context("JWT_SECRET required")?;
    if jwt.len() < 32 {
        anyhow::bail!("JWT_SECRET must be at least 32 bytes")
    }
    let production = std::env::var("MENO_ENV").as_deref() == Ok("production");
    if production {
        anyhow::bail!("Production mode is blocked: provider usage reconciliation and certificate pinning must be completed before accepting paid realtime sessions")
    }
    let pool = PgPoolOptions::new()
        .max_connections(16)
        .min_connections(2)
        .acquire_timeout(Duration::from_secs(3))
        .after_connect(|connection, _| {
            Box::pin(async move {
                sqlx::query("SET statement_timeout='3s'")
                    .execute(&mut *connection)
                    .await?;
                sqlx::query("SET lock_timeout='2s'")
                    .execute(&mut *connection)
                    .await?;
                Ok(())
            })
        })
        .connect(&database)
        .await?;
    sqlx::migrate!("./migrations").run(&pool).await?;
    let redis = Builder::from_config(Config::from_url(&redis_url)?).build()?;
    redis.init().await?;
    let (updates, _) = tokio::sync::broadcast::channel(1024);
    let state = AppState {
        pool: pool.clone(),
        redis,
        jwt_key: Arc::new(jwt),
        http: reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_secs(10))
            .build()?,
        updates: updates.clone(),
        hash_slots: Arc::new(tokio::sync::Semaphore::new(4)),
        streams: Arc::new(tokio::sync::Semaphore::new(100)),
    };
    let reconciliation_pool = pool.clone();
    tokio::spawn(async move {
        let mut scans = tokio::time::interval(Duration::from_secs(300));
        loop {
            scans.tick().await;
            if let Err(error) = meno_backend::operations::scan_overdue_reconciliation(&reconciliation_pool).await {
                eprintln!("overdue payment reconciliation scan failed: {error}");
            }
        }
    });
    tokio::spawn(async move {
        loop {
            if let Err(e) = server::listen_wallets(&pool, updates.clone()).await {
                eprintln!("wallet listener reconnecting: {e}");
                tokio::time::sleep(Duration::from_secs(1)).await;
            }
        }
    });
    let grpc = meno_backend::grpc::Studio(state.clone());
    tokio::spawn(async move {
        if let Err(e) = tonic::transport::Server::builder()
            .add_service(meno_backend::grpc::proto::studio_server::StudioServer::new(
                grpc,
            ))
            .serve(
                std::env::var("MENO_GRPC_BIND")
                    .unwrap_or("127.0.0.1:4319".into())
                    .parse()
                    .expect("valid gRPC bind address"),
            )
            .await
        {
            eprintln!("gRPC listener failed: {e}");
        }
    });
    let listener = tokio::net::TcpListener::bind(
        std::env::var("MENO_HTTP_BIND").unwrap_or("127.0.0.1:4318".into()),
    )
    .await?;
    println!("Meno API listening on {}", listener.local_addr()?);
    axum::serve(listener, server::router(state))
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}

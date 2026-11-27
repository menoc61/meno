use anyhow::Result;
use meno_backend::ledger;
use meno_shared::ReserveRequest;
use sqlx::PgPool;
use uuid::Uuid;
async fn fixture(pool: &PgPool, credits: i64) -> Result<Uuid> {
    let user = Uuid::new_v4();
    sqlx::query!(
        "INSERT INTO users(id,email,password_hash) VALUES($1,$2,'test-only')",
        user,
        format!("{user}@test.local")
    )
    .execute(pool)
    .await?;
    sqlx::query!(
        "INSERT INTO wallets(user_id,available) VALUES($1,$2)",
        user,
        credits
    )
    .execute(pool)
    .await?;
    Ok(user)
}
#[sqlx::test(migrations = "./migrations")]
async fn concurrent_reservations_never_overspend(pool: PgPool) -> Result<()> {
    let user = fixture(&pool, 100).await?;
    let mut tasks = Vec::new();
    for _ in 0..20 {
        let p = pool.clone();
        tasks.push(tokio::spawn(async move {
            ledger::reserve(
                &p,
                user,
                &Uuid::new_v4().to_string(),
                &ReserveRequest {
                    model: "lucy-2.6".into(),
                    seconds: 5,
                    fast: false,
                },
            )
            .await
        }));
    }
    let mut successes = 0;
    for task in tasks {
        if task.await?.is_ok() {
            successes += 1
        }
    }
    assert_eq!(successes, 10);
    let balance = ledger::balance(&pool, user).await?;
    assert_eq!(balance.available, 0);
    assert_eq!(balance.reserved, 100);
    Ok(())
}
#[sqlx::test(migrations = "./migrations")]
async fn idempotency_conflict_and_settlement(pool: PgPool) -> Result<()> {
    let user = fixture(&pool, 100).await?;
    let request = ReserveRequest {
        model: "lucy-2.6".into(),
        seconds: 10,
        fast: false,
    };
    let a = ledger::reserve(&pool, user, "same", &request).await?;
    let b = ledger::reserve(&pool, user, "same", &request).await?;
    assert_eq!(a.id, b.id);
    assert!(ledger::reserve(
        &pool,
        user,
        "same",
        &ReserveRequest {
            seconds: 11,
            ..request
        }
    )
    .await
    .is_err());
    let balance = ledger::settle(&pool, user, a.id, 7).await?;
    assert_eq!(balance.available, 93);
    assert_eq!(balance.reserved, 0);
    assert_eq!(ledger::settle(&pool, user, a.id, 7).await?, balance);
    assert!(ledger::settle(&pool, user, a.id, 8).await.is_err());
    Ok(())
}
#[sqlx::test(migrations = "./migrations")]
async fn duplicate_webhooks_credit_once(pool: PgPool) -> Result<()> {
    let user = fixture(&pool, 0).await?;
    let purchase = Uuid::new_v4();
    sqlx::query!("INSERT INTO purchases(id,user_id,idempotency_key,amount_cents,credits,checkout_id) VALUES($1,$2,'test',1000,1000,'cs_test')",purchase,user).execute(&pool).await?;
    meno_backend::payments::apply_paid(&pool, "evt_1", "cs_test", 1000, "usd").await?;
    meno_backend::payments::apply_paid(&pool, "evt_1", "cs_test", 1000, "usd").await?;
    meno_backend::payments::apply_paid(&pool, "evt_2", "cs_test", 1000, "usd").await?;
    assert_eq!(ledger::balance(&pool, user).await?.available, 1000);
    Ok(())
}

//! Development-only load driver for fresh reservation idempotency keys.
use std::{collections::BTreeMap, sync::Arc, time::Instant};
#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let token = std::env::var("MENO_LOAD_ACCESS_TOKEN")?;
    let client = reqwest::Client::builder()
        .pool_max_idle_per_host(16)
        .timeout(std::time::Duration::from_secs(10))
        .build()?;
    let slots = Arc::new(tokio::sync::Semaphore::new(16));
    let mut tasks = tokio::task::JoinSet::new();
    let started = Instant::now();
    for _ in 0..100 {
        let permit = slots.clone().acquire_owned().await?;
        let client = client.clone();
        let token = token.clone();
        tasks.spawn(async move {
            let _permit = permit;
            let start = Instant::now();
            let response = client
                .post("http://127.0.0.1:4318/api/v1/reservations")
                .bearer_auth(token)
                .header("Idempotency-Key", uuid::Uuid::new_v4().to_string())
                .json(&serde_json::json!({"model":"menoswap-1.0","seconds":1,"fast":false}))
                .send()
                .await?;
            let status = response.status().as_u16();
            let _ = response.bytes().await?;
            Ok::<_, anyhow::Error>((start.elapsed().as_secs_f64() * 1000., status))
        });
    }
    let mut latencies = Vec::new();
    let mut statuses = BTreeMap::new();
    while let Some(result) = tasks.join_next().await {
        let (latency, status) = result??;
        latencies.push(latency);
        *statuses.entry(status).or_insert(0) += 1;
    }
    latencies.sort_by(f64::total_cmp);
    let p = |fraction: f64| {
        latencies[((latencies.len() as f64 * fraction).ceil() as usize).saturating_sub(1)]
    };
    println!(
        "{}",
        serde_json::to_string_pretty(
            &serde_json::json!({"requests":latencies.len(),"concurrency":16,"p50_ms":p(0.5),"p95_ms":p(0.95),"p99_ms":p(0.99),"requests_per_second":100./started.elapsed().as_secs_f64(),"statuses":statuses,"deployment":"loopback HTTP, same-wallet contention, fresh idempotency keys", "build_profile":if cfg!(debug_assertions){"debug"}else{"release"}})
        )?
    );
    Ok(())
}

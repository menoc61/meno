use anyhow::Result;
use axum::{
    body::Bytes,
    http::{HeaderMap, StatusCode},
    routing::post,
    Router,
};
use meno_api_client::{Backend, BalanceExhausted, TokenProvider};
use meno_core::{Frame, Metrics, Transform, VirtualCameraSink};
use std::sync::{Arc, Mutex};
use tokio_util::sync::CancellationToken;
struct Token;
impl TokenProvider for Token {
    fn token(&self) -> Result<String> {
        Ok("test-token".into())
    }
}
struct Sink(Arc<Mutex<Vec<u64>>>);
impl VirtualCameraSink for Sink {
    fn write(&mut self, f: &Frame) -> Result<()> {
        f.validate()?;
        self.0.lock().unwrap().push(f.sequence);
        Ok(())
    }
}
async fn server(payment: bool) -> (String, tokio::task::JoinHandle<()>) {
    let app = Router::new().route(
        "/api/desktop/frames",
        post(move |headers: HeaderMap, body: Bytes| async move {
            assert_eq!(headers["authorization"], "Bearer test-token");
            tokio::time::sleep(std::time::Duration::from_millis(45)).await;
            if payment {
                (StatusCode::PAYMENT_REQUIRED, Bytes::new())
            } else {
                (StatusCode::OK, body)
            }
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/", listener.local_addr().unwrap());
    (
        url,
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() }),
    )
}
#[tokio::test]
async fn capture_http_output_drops_backlog() -> Result<()> {
    let (url, server) = server(false).await;
    let transform = Arc::new(Backend::for_loopback_test(&url, Arc::new(Token))?);
    let seen = Arc::new(Mutex::new(Vec::new()));
    let metrics = Arc::new(Metrics::default());
    let cancel = CancellationToken::new();
    let (tx, rx) = tokio::sync::watch::channel(None);
    let capture = meno_core::synthetic(8, 8, 60, tx, cancel.clone(), metrics.clone());
    let timeout = cancel.clone();
    tokio::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(350)).await;
        timeout.cancel();
    });
    meno_core::run_pipeline(
        rx,
        transform,
        Box::new(Sink(seen.clone())),
        cancel.clone(),
        metrics.clone(),
    )
    .await?;
    capture.await??;
    server.abort();
    let seen = seen.lock().unwrap();
    assert!(seen.len() >= 2);
    assert!(seen.windows(2).any(|w| w[1] > w[0] + 1));
    assert!(metrics.snapshot().skipped > 0);
    Ok(())
}
#[tokio::test]
async fn payment_required_stops_pipeline() -> Result<()> {
    let (url, server) = server(true).await;
    let backend = Backend::for_loopback_test(&url, Arc::new(Token))?;
    let frame = Frame::new(0, 2, 2, vec![0; 12].into())?;
    let err = backend.apply(frame).await.unwrap_err();
    assert!(err.downcast_ref::<BalanceExhausted>().is_some());
    server.abort();
    Ok(())
}
#[test]
fn rejects_malformed_frames_and_insecure_origins() {
    assert!(Frame::new(0, 0, 1, vec![].into()).is_err());
    assert!(Frame::new(0, 2, 2, vec![0; 11].into()).is_err());
    assert!(Backend::new("http://example.com", Arc::new(Token), "mock").is_err());
}

use meno_core::{Metrics, MockTransform, VirtualCameraSink};
use std::{sync::Arc, time::Duration};
use tokio_util::sync::CancellationToken;
#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let args: Vec<_> = std::env::args().collect();
    let sink: Box<dyn VirtualCameraSink> = if args.get(1).map(String::as_str) == Some("--device") {
        #[cfg(target_os = "linux")]
        {
            Box::new(meno_virtual_camera::linux::V4l2Loopback::open(
                std::path::Path::new(args.get(2).expect("--device requires path")),
                640,
                480,
            )?)
        }
        #[cfg(not(target_os = "linux"))]
        {
            anyhow::bail!("Native virtual camera backend not implemented on this OS")
        }
    } else {
        Box::new(meno_virtual_camera::RawFileSink::open(
            args.get(1).map(String::as_str).unwrap_or("demo.rgb"),
        )?)
    };
    let metrics = Arc::new(Metrics::default());
    let cancel = CancellationToken::new();
    let (tx, rx) = tokio::sync::watch::channel(None);
    let capture = meno_core::synthetic(640, 480, 30, tx, cancel.clone(), metrics.clone());
    let timer = cancel.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_secs(3)).await;
        timer.cancel();
    });
    let result = meno_core::run_pipeline(
        rx,
        Arc::new(MockTransform),
        sink,
        cancel.clone(),
        metrics.clone(),
    )
    .await;
    cancel.cancel();
    capture.await??;
    result?;
    let s = metrics.snapshot();
    println!(
        "captured={} output={} skipped={} latency_ms={}",
        s.captured, s.output, s.skipped, s.latency_ms
    );
    Ok(())
}

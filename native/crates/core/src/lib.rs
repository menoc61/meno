use anyhow::{bail, Result};
use async_trait::async_trait;
use bytes::Bytes;
use serde::Serialize;
use std::{
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
    time::Instant,
};
use tokio::sync::watch;
use tokio_util::sync::CancellationToken;

pub const MAX_WIDTH: u32 = 1920;
pub const MAX_HEIGHT: u32 = 1080;
#[derive(Clone, Debug)]
pub struct Frame {
    pub sequence: u64,
    pub captured: Instant,
    pub width: u32,
    pub height: u32,
    pub rgb: Bytes,
}
impl Frame {
    pub fn new(sequence: u64, width: u32, height: u32, rgb: Bytes) -> Result<Self> {
        let frame = Self {
            sequence,
            captured: Instant::now(),
            width,
            height,
            rgb,
        };
        frame.validate()?;
        Ok(frame)
    }
    pub fn validate(&self) -> Result<()> {
        if self.width == 0 || self.height == 0 || self.width > MAX_WIDTH || self.height > MAX_HEIGHT
        {
            bail!("Unsupported frame dimensions");
        }
        if self.rgb.len() != self.width as usize * self.height as usize * 3 {
            bail!("Invalid RGB24 payload");
        }
        Ok(())
    }
}
#[derive(Default)]
pub struct Metrics {
    pub captured: AtomicU64,
    pub output: AtomicU64,
    pub skipped: AtomicU64,
    pub latency_ms: AtomicU64,
}
#[derive(Serialize)]
pub struct Snapshot {
    pub captured: u64,
    pub output: u64,
    pub skipped: u64,
    pub latency_ms: u64,
}
impl Metrics {
    pub fn snapshot(&self) -> Snapshot {
        Snapshot {
            captured: self.captured.load(Ordering::Relaxed),
            output: self.output.load(Ordering::Relaxed),
            skipped: self.skipped.load(Ordering::Relaxed),
            latency_ms: self.latency_ms.load(Ordering::Relaxed),
        }
    }
}
#[async_trait]
pub trait Transform: Send + Sync {
    async fn apply(&self, frame: Frame) -> Result<Frame>;
}
/// Implementations perform blocking driver writes on the blocking worker, not the UI thread.
pub trait VirtualCameraSink: Send + 'static {
    fn write(&mut self, frame: &Frame) -> Result<()>;
}
pub struct MockTransform;
#[async_trait]
impl Transform for MockTransform {
    async fn apply(&self, mut frame: Frame) -> Result<Frame> {
        frame.validate()?;
        let mut data = frame.rgb.to_vec();
        for pixel in data.as_chunks_mut::<3>().0 {
            pixel.swap(0, 2);
        }
        frame.rgb = data.into();
        Ok(frame)
    }
}
/// Single-slot mailbox. Capture replaces the pending frame while a transform is in flight.
/// At most one transform request and one output write are in progress.
pub async fn run_pipeline(
    mut input: watch::Receiver<Option<Frame>>,
    transform: Arc<dyn Transform>,
    sink: Box<dyn VirtualCameraSink>,
    cancel: CancellationToken,
    metrics: Arc<Metrics>,
) -> Result<()> {
    let mut sink = sink;
    let mut last = None;
    loop {
        tokio::select! { biased;
            _ = cancel.cancelled() => return Ok(()),
            changed = input.changed() => { if changed.is_err() { return Ok(()); } }
        }
        let frame = input.borrow_and_update().clone();
        let Some(frame) = frame else { continue };
        frame.validate()?;
        if let Some(previous) = last {
            metrics.skipped.fetch_add(
                frame.sequence.saturating_sub(previous + 1),
                Ordering::Relaxed,
            );
        }
        last = Some(frame.sequence);
        let transformed = tokio::select! { biased;
            _ = cancel.cancelled() => return Ok(()),
            result = transform.apply(frame) => result?
        };
        transformed.validate()?;
        if cancel.is_cancelled() {
            return Ok(());
        }
        let captured = transformed.captured;
        sink = tokio::task::spawn_blocking(move || -> Result<Box<dyn VirtualCameraSink>> {
            sink.write(&transformed)?;
            Ok(sink)
        })
        .await??;
        metrics.output.fetch_add(1, Ordering::Relaxed);
        metrics
            .latency_ms
            .store(captured.elapsed().as_millis() as u64, Ordering::Relaxed);
    }
}

pub fn synthetic(
    width: u32,
    height: u32,
    fps: u32,
    tx: watch::Sender<Option<Frame>>,
    cancel: CancellationToken,
    metrics: Arc<Metrics>,
) -> tokio::task::JoinHandle<Result<()>> {
    tokio::spawn(async move {
        if fps == 0 || fps > 60 {
            bail!("FPS must be 1..60");
        }
        if width == 0 || height == 0 || width > MAX_WIDTH || height > MAX_HEIGHT {
            bail!("Unsupported frame dimensions");
        }
        Frame::new(
            0,
            width,
            height,
            vec![0; width as usize * height as usize * 3].into(),
        )?;
        let mut tick = tokio::time::interval(std::time::Duration::from_secs_f64(1.0 / fps as f64));
        tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        let mut seq = 0;
        loop {
            tokio::select! { _ = cancel.cancelled() => return Ok(()), _ = tick.tick() => {} }
            let mut data = vec![0; width as usize * height as usize * 3];
            for (i, p) in data.as_chunks_mut::<3>().0.iter_mut().enumerate() {
                p.copy_from_slice(&[
                    (i as u32 % width) as u8,
                    (i as u32 / width) as u8,
                    seq as u8,
                ]);
            }
            if tx
                .send(Some(Frame::new(seq, width, height, data.into())?))
                .is_err()
            {
                return Ok(());
            }
            metrics.captured.fetch_add(1, Ordering::Relaxed);
            seq += 1;
        }
    })
}

#[cfg(feature = "camera")]
pub mod camera {
    use super::*;
    use nokhwa::{
        pixel_format::RgbFormat,
        utils::{CameraIndex, RequestedFormat, RequestedFormatType},
        Camera,
    };
    pub fn capture(
        index: u32,
        tx: watch::Sender<Option<Frame>>,
        cancel: CancellationToken,
        metrics: Arc<Metrics>,
    ) -> tokio::task::JoinHandle<Result<()>> {
        tokio::task::spawn_blocking(move || {
            let mut camera = Camera::new(
                CameraIndex::Index(index),
                RequestedFormat::new::<RgbFormat>(RequestedFormatType::AbsoluteHighestFrameRate),
            )?;
            camera.open_stream()?;
            let result = (|| {
                let mut seq = 0;
                while !cancel.is_cancelled() {
                    let buffer = camera.frame()?;
                    let resolution = buffer.resolution();
                    if resolution.width() > MAX_WIDTH || resolution.height() > MAX_HEIGHT {
                        bail!("Camera resolution exceeds 1080p limit");
                    }
                    let rgb = buffer.decode_image::<RgbFormat>()?;
                    let frame = Frame::new(
                        seq,
                        resolution.width(),
                        resolution.height(),
                        rgb.into_raw().into(),
                    )?;
                    if tx.send(Some(frame)).is_err() {
                        break;
                    }
                    metrics.captured.fetch_add(1, Ordering::Relaxed);
                    seq += 1;
                }
                Ok(())
            })();
            let _ = camera.stop_stream();
            result
        })
    }
}

#[cfg(target_os = "linux")]
use anyhow::{bail, Result};
#[cfg(not(target_os = "linux"))]
use anyhow::Result;
use meno_core::{Frame, VirtualCameraSink};
use serde::Serialize;
use std::{
    fs::File,
    io::Write,
    path::Path,
};
#[cfg(target_os = "linux")]
use std::fs::OpenOptions;
#[derive(Serialize)]
pub struct DriverStatus {
    pub available: bool,
    pub platform: &'static str,
    pub guidance: &'static str,
}
pub fn status() -> DriverStatus {
    #[cfg(target_os = "linux")]
    {
        DriverStatus { available: Path::new("/sys/module/v4l2loopback").exists(), platform: "Linux", guidance: "Install v4l2loopback via your distribution, then load it with exclusive_caps=1. Administrator approval is required. Select a configured RGB24 output device." }
    }
    #[cfg(target_os = "windows")]
    {
        DriverStatus { available: false, platform: "Windows", guidance: "Native Media Foundation virtual camera component is not implemented. Windows 11 and a signed native component are required for the planned backend." }
    }
    #[cfg(target_os = "macos")]
    {
        DriverStatus { available: false, platform: "macOS", guidance: "A CoreMediaIO Camera Extension is not implemented. Requires an Apple Developer team, provisioning, signing, notarization and user approval in System Settings." }
    }
}
/// A raw RGB artifact for verifying the full mock path. This is NOT a virtual camera.
pub struct RawFileSink(File);
impl RawFileSink {
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        Ok(Self(File::create(path)?))
    }
}
impl VirtualCameraSink for RawFileSink {
    fn write(&mut self, frame: &Frame) -> Result<()> {
        frame.validate()?;
        self.0.write_all(&frame.rgb)?;
        Ok(())
    }
}
#[cfg(target_os = "linux")]
pub mod linux {
    use super::*;
    use std::os::fd::AsRawFd;
    /// Device must be a Meno-labelled v4l2loopback node. Negotiates RGB24 through VIDIOC_S_FMT.
    /// Only nonblocking opens are accepted so a stalled consumer cannot freeze shutdown.
    pub struct V4l2Loopback {
        device: File,
        width: u32,
        height: u32,
    }
    impl V4l2Loopback {
        pub fn open(path: &Path, width: u32, height: u32) -> Result<Self> {
            use std::os::unix::fs::{FileTypeExt, OpenOptionsExt};
            if !path.starts_with("/dev") || !std::fs::metadata(path)?.file_type().is_char_device() {
                bail!("Expected a /dev/video character device");
            }
            let name = path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or_default();
            let sys = Path::new("/sys/class/video4linux").join(name).join("name");
            let label = std::fs::read_to_string(sys)?;
            if !label.to_lowercase().contains("meno") {
                bail!("Device must be a v4l2loopback device labelled Meno; refusing to open another camera");
            }
            if width == 0 || height == 0 || width > 1920 || height > 1080 {
                bail!("Invalid virtual camera dimensions");
            }
            let device = OpenOptions::new()
                .write(true)
                .custom_flags(libc::O_NONBLOCK)
                .open(path)?;
            // Linux videodev2.h ABI: v4l2_capability (104 bytes) and v4l2_format (208 bytes).
            let mut caps = [0u8; 104];
            if unsafe {
                libc::ioctl(
                    device.as_raw_fd(),
                    0x80685600 as libc::c_ulong,
                    caps.as_mut_ptr(),
                )
            } < 0
            {
                return Err(std::io::Error::last_os_error().into());
            }
            let driver = std::str::from_utf8(&caps[..16])
                .unwrap_or("")
                .trim_end_matches('\0');
            if driver != "v4l2 loopback" {
                bail!("Output is not a v4l2loopback device");
            }
            #[repr(C, align(8))]
            struct Format {
                kind: u32,
                pad: u32,
                data: [u8; 200],
            }
            let mut format = Format {
                kind: 2,
                pad: 0,
                data: [0; 200],
            };
            for (offset, value) in [
                (0, width),
                (4, height),
                (8, u32::from_le_bytes(*b"RGB3")),
                (12, 1),
                (16, width * 3),
                (20, width * height * 3),
            ] {
                format.data[offset..offset + 4].copy_from_slice(&value.to_ne_bytes());
            }
            if unsafe { libc::ioctl(device.as_raw_fd(), 0xc0d05605 as libc::c_ulong, &mut format) }
                < 0
            {
                return Err(std::io::Error::last_os_error().into());
            }
            let field =
                |offset| u32::from_ne_bytes(format.data[offset..offset + 4].try_into().unwrap());
            if field(0) != width
                || field(4) != height
                || field(8) != u32::from_le_bytes(*b"RGB3")
                || field(16) != width * 3
            {
                bail!("Driver rejected tightly packed RGB24 output");
            }
            Ok(Self {
                device,
                width,
                height,
            })
        }
    }
    impl VirtualCameraSink for V4l2Loopback {
        fn write(&mut self, frame: &Frame) -> Result<()> {
            frame.validate()?;
            if (frame.width, frame.height) != (self.width, self.height) {
                bail!("Frame does not match configured virtual camera caps");
            }
            match self.device.write(&frame.rgb) {
                Ok(n) if n == frame.rgb.len() => Ok(()),
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => Ok(()),
                Ok(_) => bail!("Partial virtual camera frame write"),
                Err(e) => Err(e.into()),
            }
        }
    }
}
#[cfg(target_os = "windows")]
pub mod windows {
    pub fn open() -> anyhow::Result<Box<dyn meno_core::VirtualCameraSink>> {
        anyhow::bail!("Windows native virtual camera backend has not been implemented")
    }
}
#[cfg(target_os = "macos")]
pub mod macos {
    pub fn open() -> anyhow::Result<Box<dyn meno_core::VirtualCameraSink>> {
        anyhow::bail!("macOS Camera Extension has not been implemented")
    }
}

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
        let registered = windows::is_registered();
        DriverStatus {
            available: registered,
            platform: "Windows",
            guidance: if registered {
                "Meno native virtual camera is registered. Select \"Meno Camera\" in WhatsApp, Telegram, or any camera picker."
            } else {
                "Meno native virtual camera is not installed. Use OBS Virtual Camera/DroidCam as a bridge now, or install the Meno camera component (Windows 11, admin required)."
            },
        }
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
    use super::*;
    use std::ffi::c_void;

    const MAPPING_NAME: &str = "Global\\MenoVirtualCameraFrame";
    const MAPPING_NAME_LOCAL: &str = "Local\\MenoVirtualCameraFrame";
    const EVENT_NAME: &str = "Global\\MenoVirtualCameraFrameEvent";
    const EVENT_NAME_LOCAL: &str = "Local\\MenoVirtualCameraFrameEvent";
    const MAGIC: u32 = 0x4D454E4F;
    const VERSION: u32 = 1;
    const BYTES_PER_PIXEL: u32 = 4;
    const CLSID_MENO_VCAM: &str = "{A7B8C9D0-1234-5678-9ABC-DEF012345678}";

    #[repr(C, packed)]
    struct Header {
        magic: u32,
        version: u32,
        width: u32,
        height: u32,
        stride: u32,
        seq: u32,
        timestamp100ns: u64,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateFileMappingW(h: *mut c_void, attrs: *mut c_void, protect: u32, max_hi: u32, max_lo: u32, name: *const u16) -> *mut c_void;
        fn OpenFileMappingW(access: u32, inherit: i32, name: *const u16) -> *mut c_void;
        fn MapViewOfFile(h: *mut c_void, access: u32, off_hi: u32, off_lo: u32, len: usize) -> *mut c_void;
        fn UnmapViewOfFile(ptr: *const c_void) -> i32;
        fn CloseHandle(h: *mut c_void) -> i32;
        fn CreateEventW(attrs: *mut c_void, manual: i32, initial: i32, name: *const u16) -> *mut c_void;
        fn SetEvent(h: *mut c_void) -> i32;
        fn GetLastError() -> u32;
    }

    const PAGE_READWRITE: u32 = 0x04;
    const FILE_MAP_ALL_ACCESS: u32 = 0xF001F;

    fn wide(s: &str) -> Vec<u16> { s.encode_utf16().chain(std::iter::once(0)).collect() }

    fn frame_size(width: u32, height: u32) -> usize {
        std::mem::size_of::<Header>() + (width as usize * height as usize * BYTES_PER_PIXEL as usize)
    }

    pub fn is_registered() -> bool {
        let path = format!("SOFTWARE\\Classes\\CLSID\\{}\\InprocServer32", CLSID_MENO_VCAM);
        let key = wide(&path);
        #[link(name = "advapi32")]
        extern "system" {
            fn RegOpenKeyExW(h: *mut c_void, sub: *const u16, opts: u32, access: u32, out: *mut *mut c_void) -> i32;
            fn RegCloseKey(h: *mut c_void) -> i32;
        }
        const HKEY_LOCAL_MACHINE: *mut c_void = 0x80000002u32 as usize as *mut c_void;
        const KEY_READ: u32 = 0x20019;
        let mut h: *mut c_void = std::ptr::null_mut();
        let rc = unsafe { RegOpenKeyExW(HKEY_LOCAL_MACHINE, key.as_ptr(), 0, KEY_READ, &mut h) };
        if rc == 0 { unsafe { RegCloseKey(h); } true } else { false }
    }

    pub struct SharedMemorySink {
        mapping: *mut c_void,
        view: *mut u8,
        event: *mut c_void,
        width: u32,
        height: u32,
        seq: u32,
    }
    unsafe impl Send for SharedMemorySink {}

    impl SharedMemorySink {
        pub fn open(width: u32, height: u32) -> Result<Self> {
            if width == 0 || height == 0 || width > 1920 || height > 1080 {
                anyhow::bail!("Invalid virtual camera dimensions");
            }
            let size = frame_size(width, height);
            let mut mapping = unsafe { CreateFileMappingW((-1isize) as *mut c_void, std::ptr::null_mut(), PAGE_READWRITE, 0, size as u32, wide(MAPPING_NAME).as_ptr()) };
            if mapping.is_null() {
                mapping = unsafe { CreateFileMappingW((-1isize) as *mut c_void, std::ptr::null_mut(), PAGE_READWRITE, 0, size as u32, wide(MAPPING_NAME_LOCAL).as_ptr()) };
            }
            if mapping.is_null() { anyhow::bail!("Failed to create shared memory: {}", unsafe { GetLastError() }); }
            let view = unsafe { MapViewOfFile(mapping, FILE_MAP_ALL_ACCESS, 0, 0, size) } as *mut u8;
            if view.is_null() {
                let err = unsafe { GetLastError() };
                unsafe { CloseHandle(mapping); }
                anyhow::bail!("Failed to map shared memory: {err}");
            }
            let mut event = unsafe { CreateEventW(std::ptr::null_mut(), 0, 0, wide(EVENT_NAME).as_ptr()) };
            if event.is_null() { event = unsafe { CreateEventW(std::ptr::null_mut(), 0, 0, wide(EVENT_NAME_LOCAL).as_ptr()) }; }
            unsafe { std::ptr::write_bytes(view, 0, size); }
            Ok(Self { mapping, view, event, width, height, seq: 0 })
        }
    }

    impl Drop for SharedMemorySink {
        fn drop(&mut self) {
            unsafe {
                if !self.view.is_null() { UnmapViewOfFile(self.view as *const c_void); }
                if !self.event.is_null() { CloseHandle(self.event); }
                if !self.mapping.is_null() { CloseHandle(self.mapping); }
            }
        }
    }

    impl VirtualCameraSink for SharedMemorySink {
        fn write(&mut self, frame: &Frame) -> Result<()> {
            frame.validate()?;
            if frame.width != self.width || frame.height != self.height {
                anyhow::bail!("Frame does not match configured virtual camera caps");
            }
            let header = Header {
                magic: MAGIC,
                version: VERSION,
                width: self.width,
                height: self.height,
                stride: self.width * BYTES_PER_PIXEL,
                seq: self.seq.wrapping_add(1),
                timestamp100ns: 0,
            };
            unsafe {
                std::ptr::copy_nonoverlapping(&header as *const Header as *const u8, self.view, std::mem::size_of::<Header>());
                let dst = self.view.add(std::mem::size_of::<Header>());
                // input is RGB24, output BGRA32
                for i in 0..(self.width as usize * self.height as usize) {
                    let s = i * 3;
                    let d = i * 4;
                    *dst.add(d) = frame.rgb[s + 2];
                    *dst.add(d + 1) = frame.rgb[s + 1];
                    *dst.add(d + 2) = frame.rgb[s];
                    *dst.add(d + 3) = 255;
                }
            }
            self.seq = self.seq.wrapping_add(1);
            if !self.event.is_null() { unsafe { SetEvent(self.event); } }
            Ok(())
        }
    }

    pub fn open(width: u32, height: u32) -> anyhow::Result<Box<dyn meno_core::VirtualCameraSink>> {
        Ok(Box::new(SharedMemorySink::open(width, height)?))
    }
}
#[cfg(target_os = "macos")]
pub mod macos {
    pub fn open() -> anyhow::Result<Box<dyn meno_core::VirtualCameraSink>> {
        anyhow::bail!("macOS Camera Extension has not been implemented")
    }
}

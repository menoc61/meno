#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use meno_api_client::{Cache, Job};
use meno_core::VirtualCameraSink;
use std::{
    sync::{Arc, Mutex},
    time::Duration,
};
use tauri::{Emitter, Manager, State};
use tauri_plugin_global_shortcut::GlobalShortcutExt;
struct AppState {
    cache: Arc<Mutex<Option<Cache>>>,
    output: Arc<Mutex<Option<Box<dyn VirtualCameraSink>>>>,
}
fn safe_error(_: impl std::fmt::Display) -> String {
    "Operation failed. Check your OS keychain or application configuration.".into()
}
#[tauri::command]
async fn save_api_token(token: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || meno_api_client::store_token(&token))
        .await
        .map_err(safe_error)?
        .map_err(safe_error)
}
#[tauri::command]
async fn delete_api_token() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(meno_api_client::delete_token)
        .await
        .map_err(safe_error)?
        .map_err(safe_error)
}
#[tauri::command]
async fn has_api_token() -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let entry = keyring::Entry::new("com.menocorp.meno", "provider-api-key")
            .map_err(safe_error)?;
        match entry.get_password() {
            Ok(_) => Ok(true),
            Err(keyring::Error::NoEntry) => Ok(false),
            Err(_) => Err("Could not access the OS keychain.".to_string()),
        }
    })
    .await
    .map_err(safe_error)?
}
async fn mint_realtime_token(api_key: &str) -> Result<serde_json::Value, String> {
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(safe_error)?;
    let response = client
        .post("https://api.decart.ai/v1/client/tokens")
        .header("X-API-KEY", api_key)
        .json(&serde_json::json!({
            "expiresIn": 60,
            "allowedModels": ["lucy-2.6"],
            "constraints": {"realtime": {"maxSessionDuration": 120}}
        }))
        .send()
        .await
        .map_err(|_| "Meno: Could not reach Decart. Check your internet connection.".to_string())?;
    let status = response.status();
    if !status.is_success() {
        return Err(match status.as_u16() {
            401 | 403 => "Meno: Decart rejected this API key. Check the key and account access.".to_string(),
            429 => "Meno: Decart is receiving too many requests. Wait a moment and retry.".to_string(),
            _ => format!("Meno: Decart could not start a session (HTTP {}).", status.as_u16()),
        });
    }
    let value: serde_json::Value = response
        .json()
        .await
        .map_err(|_| "Meno: Decart returned an unreadable response.".to_string())?;
    if !value.get("apiKey").and_then(serde_json::Value::as_str).is_some_and(|key| !key.is_empty()) {
        return Err("Meno: Decart did not return a session token.".into());
    }
    Ok(serde_json::json!({"apiKey":value["apiKey"],"expiresAt":value["expiresAt"]}))
}
#[tauri::command]
async fn create_realtime_token() -> Result<serde_json::Value, String> {
    let api_key = tauri::async_runtime::spawn_blocking(|| {
        keyring::Entry::new("com.menocorp.meno", "provider-api-key")
            .map_err(safe_error)?
            .get_password()
            .map_err(|error| match error {
                keyring::Error::NoEntry => "Meno: Add your Decart API key in Settings.".to_string(),
                _ => "Meno: Could not access the OS keychain.".to_string(),
            })
    })
        .await
        .map_err(safe_error)??;
    mint_realtime_token(&api_key).await
}
#[tauri::command]
fn driver_status() -> meno_virtual_camera::DriverStatus {
    meno_virtual_camera::status()
}
#[tauri::command]
async fn get_job_history(state: State<'_, AppState>) -> Result<Vec<Job>, String> {
    let cache = state.cache.clone();
    tauri::async_runtime::spawn_blocking(move || {
        cache
            .lock()
            .map_err(safe_error)?
            .as_ref()
            .ok_or("Encrypted cache unavailable".to_string())?
            .history()
            .map_err(safe_error)
    })
    .await
    .map_err(safe_error)?
}
#[tauri::command]
async fn record_session(
    state: State<'_, AppState>,
    effect: String,
    status: String,
) -> Result<(), String> {
    if effect.len() > 64 || !matches!(status.as_str(), "completed" | "failed") {
        return Err("Invalid session metadata".into());
    }
    let cache = state.cache.clone();
    tauri::async_runtime::spawn_blocking(move || {
        cache
            .lock()
            .map_err(safe_error)?
            .as_ref()
            .ok_or("Encrypted cache unavailable".to_string())?
            .record(&effect, &status)
            .map_err(safe_error)
    })
    .await
    .map_err(safe_error)?
}
#[tauri::command]
async fn get_balance() -> Result<serde_json::Value, String> {
    backend_request(
        "/api/v1/balance".into(),
        "GET".into(),
        serde_json::Value::Null,
        None,
    )
    .await
}

#[tauri::command]
async fn start_session(
    state: State<'_, AppState>,
    device: String,
    width: u32,
    height: u32,
) -> Result<(), String> {
    if width == 0 || height == 0 || width > 1920 || height > 1080 {
        return Err("Unsupported output dimensions".into());
    }
    let output = state.output.clone();
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "linux")]
        {
            let sink = meno_virtual_camera::linux::V4l2Loopback::open(
                std::path::Path::new(&device),
                width,
                height,
            )
            .map_err(|_| "Could not open/configure the Meno v4l2loopback device".to_string())?;
            *output.lock().map_err(safe_error)? = Some(Box::new(sink));
            Ok(())
        }
        #[cfg(target_os = "windows")]
        {
            let _ = device;
            let sink = meno_virtual_camera::windows::open(width, height)
                .map_err(|e| format!("Could not start Meno Windows virtual camera: {e}"))?;
            *output.lock().map_err(safe_error)? = Some(sink);
            Ok(())
        }
        #[cfg(not(any(target_os = "linux", target_os = "windows")))]
        {
            let _ = (output, device, width, height);
            Err("Native output backend is not implemented for this OS".into())
        }
    })
    .await
    .map_err(safe_error)?
}
#[tauri::command]
async fn stop_session(state: State<'_, AppState>) -> Result<(), String> {
    let output = state.output.clone();
    tauri::async_runtime::spawn_blocking(move || {
        output.lock().map_err(safe_error)?.take();
        Ok(())
    })
    .await
    .map_err(safe_error)?
}
#[tauri::command]
fn select_camera(index: u32) -> Result<u32, String> {
    if index > 128 {
        return Err("Invalid camera index".into());
    }
    Ok(index)
}
#[tauri::command]
fn select_effect(effect: String) -> Result<String, String> {
    if effect.len() > 2000 {
        return Err("Prompt too long".into());
    }
    Ok(effect)
}
/// Binary IPC only, one outstanding write enforced by the UI bridge. RGBA readback is a compatibility
/// fallback, not a zero-copy GPU bridge. Header: width/height/sequence as little-endian u32.
#[tauri::command]
async fn output_frame(
    request: tauri::ipc::Request<'_>,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
        return Err("Binary frame required".into());
    };
    if data.len() < 12 {
        return Err("Truncated frame".into());
    }
    let read = |offset| u32::from_le_bytes(data[offset..offset + 4].try_into().unwrap());
    let (width, height, sequence) = (read(0), read(4), read(8));
    if width == 0
        || height == 0
        || width > 1920
        || height > 1080
        || data.len() != 12 + width as usize * height as usize * 4
    {
        return Err("Invalid RGBA frame".into());
    }
    let bytes = data[12..].to_vec();
    let output = state.output.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut rgb = Vec::with_capacity(width as usize * height as usize * 3);
        for pixel in bytes.chunks_exact(4) {
            rgb.extend_from_slice(&pixel[..3])
        }
        let frame = meno_core::Frame::new(sequence as u64, width, height, rgb.into())
            .map_err(safe_error)?;
        if let Some(sink) = output.lock().map_err(safe_error)?.as_mut() {
            sink.write(&frame)
                .map_err(|_| "Virtual camera write failed".to_string())?
        } else {
            return Err("Virtual camera is stopped".into());
        }
        Ok(())
    })
    .await
    .map_err(safe_error)?
}

#[tauri::command]
async fn save_account_session(access_token: String, refresh_token: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        for (name, value) in [
            ("account-access", access_token),
            ("account-refresh", refresh_token),
        ] {
            if value.is_empty() || value.len() > 8192 {
                return Err("Invalid credential".into());
            }
            keyring::Entry::new("com.menocorp.meno", name)
                .map_err(safe_error)?
                .set_password(&value)
                .map_err(safe_error)?;
        }
        Ok(())
    })
    .await
    .map_err(safe_error)?
}
#[tauri::command]
async fn delete_account_session() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(|| {
        for name in ["account-access", "account-refresh"] {
            let _ = keyring::Entry::new("com.menocorp.meno", name)
                .map_err(safe_error)?
                .delete_credential();
        }
        Ok(())
    })
    .await
    .map_err(safe_error)?
}
#[tauri::command]
async fn backend_request(
    path: String,
    method: String,
    body: serde_json::Value,
    idempotency_key: Option<String>,
) -> Result<serde_json::Value, String> {
    if !path.starts_with("/api/v1/")
        || path.contains("..")
        || path.contains('#')
        || !matches!(method.as_str(), "GET" | "POST" | "PUT" | "DELETE")
    {
        return Err("Invalid service request".into());
    }
    if !cfg!(debug_assertions) {
        return Err("Account service is not enabled in this evaluation build. Production TLS pins are required.".into());
    }
    let base = "http://127.0.0.1:4318";
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(safe_error)?;
    let mut request = client.request(
        method.parse::<reqwest::Method>().map_err(safe_error)?,
        format!("{base}{path}"),
    );
    if !path.contains("/auth/") && path != "/api/v1/packs" {
        let token = tauri::async_runtime::spawn_blocking(|| {
            keyring::Entry::new("com.menocorp.meno", "account-access")?.get_password()
        })
        .await
        .map_err(safe_error)?
        .map_err(|_| "Sign in to your Meno account first".to_string())?;
        request = request.bearer_auth(token)
    }
    if !body.is_null() {
        request = request.json(&body)
    }
    if let Some(key) = idempotency_key {
        request = request.header("Idempotency-Key", key)
    }
    let response = request
        .send()
        .await
        .map_err(|_| "The account service is unavailable".to_string())?;
    if response.status() == reqwest::StatusCode::NO_CONTENT {
        return Ok(serde_json::Value::Null);
    }
    if !response.status().is_success() {
        let status = response.status();
        let value: serde_json::Value = response.json().await.unwrap_or_default();
        return Err(value["error"]
            .as_str()
            .unwrap_or(if status == reqwest::StatusCode::UNAUTHORIZED {
                "Sign in again to continue"
            } else {
                "The request could not be completed"
            })
            .to_string());
    }
    response.json().await.map_err(safe_error)
}
#[tauri::command]
async fn get_installation_id() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let entry =
            keyring::Entry::new("com.menocorp.meno", "installation-id").map_err(safe_error)?;
        match entry.get_password() {
            Ok(id) => Ok(id),
            Err(keyring::Error::NoEntry) => {
                let id = uuid::Uuid::new_v4().to_string();
                entry.set_password(&id).map_err(safe_error)?;
                Ok(id)
            }
            Err(e) => Err(safe_error(e)),
        }
    })
    .await
    .map_err(safe_error)?
}
#[tauri::command]
async fn save_license(license: String) -> Result<(), String> {
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
    use ed25519_dalek::{Signature, Verifier, VerifyingKey};
    let public = option_env!("MENO_LICENSE_PUBLIC_KEY")
        .ok_or("License verification key is not provisioned")?;
    let public = URL_SAFE_NO_PAD.decode(public).map_err(safe_error)?;
    let public: [u8; 32] = public
        .try_into()
        .map_err(|_| "Invalid license public key")?;
    let (payload, signature) = license.split_once('.').ok_or("Invalid license envelope")?;
    let payload = URL_SAFE_NO_PAD.decode(payload).map_err(safe_error)?;
    let signature = Signature::from_slice(&URL_SAFE_NO_PAD.decode(signature).map_err(safe_error)?)
        .map_err(safe_error)?;
    VerifyingKey::from_bytes(&public)
        .map_err(safe_error)?
        .verify(&payload, &signature)
        .map_err(|_| "Invalid license signature")?;
    let claims: serde_json::Value = serde_json::from_slice(&payload).map_err(safe_error)?;
    let device = get_installation_id().await?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_err(safe_error)?
        .as_secs();
    if claims["device_id"].as_str() != Some(device.as_str())
        || claims["expires_at"].as_u64().unwrap_or(0) <= now
        || claims["product"] != "meno-studio"
    {
        return Err("License is expired or belongs to another device".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        keyring::Entry::new("com.menocorp.meno", "signed-license")?.set_password(&license)
    })
    .await
    .map_err(safe_error)?
    .map_err(safe_error)
}
#[tauri::command]
async fn open_checkout(url: String) -> Result<(), String> {
    let parsed = reqwest::Url::parse(&url).map_err(safe_error)?;
    if parsed.scheme() != "https"
        || parsed.host_str() != Some("checkout.stripe.com")
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return Err("Untrusted checkout URL".into());
    }
    open_browser(url).await
}
#[tauri::command]
async fn open_admin() -> Result<(), String> {
    // Provision a public origin at build time; the webview cannot choose an arbitrary URL.
    let origin = option_env!("MENO_ADMIN_ORIGIN")
        .or(if cfg!(debug_assertions) {
            Some("http://localhost:3001")
        } else {
            None
        })
        .ok_or("The admin console origin is not provisioned in this build")?;
    let parsed = reqwest::Url::parse(origin).map_err(safe_error)?;
    let local = cfg!(debug_assertions)
        && parsed.scheme() == "http"
        && matches!(parsed.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if (parsed.scheme() != "https" && !local)
        || parsed.host_str().is_none()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.query().is_some()
        || parsed.fragment().is_some()
        || parsed.path() != "/"
    {
        return Err("The admin console requires a trusted HTTPS origin".into());
    }
    open_browser(parsed.into()).await
}
async fn open_browser(url: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "linux")]
        let result = std::process::Command::new("xdg-open").arg(&url).status();
        #[cfg(target_os = "macos")]
        let result = std::process::Command::new("open").arg(&url).status();
        #[cfg(target_os = "windows")]
        let result = std::process::Command::new("rundll32.exe")
            .arg("url.dll,FileProtocolHandler")
            .arg(&url)
            .status();
        if result.map_err(safe_error)?.success() {
            Ok(())
        } else {
            Err("Could not open the browser".into())
        }
    })
    .await
    .map_err(safe_error)?
}
fn main() {
    tauri::Builder::default()
        .on_permission_request(|_, kind| match kind {
            // These requests follow an explicit Start camera or Check microphone action.
            // The operating system can still enforce its own privacy settings.
            tauri::webview::PermissionKind::Camera
            | tauri::webview::PermissionKind::Microphone => {
                tauri::webview::PermissionResponse::Allow
            }
            _ => tauri::webview::PermissionResponse::Default,
        })
        .manage(AppState {
            cache: Arc::new(Mutex::new(None)),
            output: Arc::new(Mutex::new(None)),
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    if event.state() == tauri_plugin_global_shortcut::ShortcutState::Pressed {
                        let _ = app.emit("toggle-effect", ());
                    }
                })
                .build(),
        )
        .setup(|app| {
            if let Err(error) = app.global_shortcut().register("Alt+M") {
                eprintln!("Meno could not register the Alt+M shortcut: {error}");
            }
            let handle = app.handle().clone();
            let cache = app.state::<AppState>().cache.clone();
            let path = app.path().app_local_data_dir()?.join("meno-cache.db");
            if let Some(parent) = path.parent() {
                std::fs::create_dir_all(parent)?;
            }
            tauri::async_runtime::spawn_blocking(move || {
                if let Ok(db) = Cache::open(&path) {
                    if let Ok(mut guard) = cache.lock() {
                        *guard = Some(db)
                    }
                }
            });
            let show =
                tauri::menu::MenuItem::with_id(app, "show", "Open Meno", true, None::<&str>)?;
            let toggle = tauri::menu::MenuItem::with_id(
                app,
                "toggle",
                "Start / stop session",
                true,
                None::<&str>,
            )?;
            let quit = tauri::menu::MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = tauri::menu::Menu::with_items(app, &[&show, &toggle, &quit])?;
            let mut tray = tauri::tray::TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Meno — Camera studio")
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                    "toggle" => {
                        let _ = app.emit("toggle-session", ());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                });
            if let Some(icon) = handle.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            save_api_token,
            delete_api_token,
            has_api_token,
            create_realtime_token,
            driver_status,
            get_job_history,
            record_session,
            get_balance,
            start_session,
            stop_session,
            select_camera,
            select_effect,
            output_frame,
            save_account_session,
            delete_account_session,
            backend_request,
            get_installation_id,
            save_license,
            open_checkout,
            open_admin
        ])
        .run(tauri::generate_context!())
        .expect("could not run Meno");
}

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;

use crate::sound;

/// Настройка дублируется в SQLite, но её копия нужна Rust в момент закрытия окна.
pub struct AppState {
    pub minimize_to_tray: AtomicBool,
}

#[tauri::command]
pub fn set_minimize_to_tray(state: State<'_, AppState>, enabled: bool) {
    state.minimize_to_tray.store(enabled, Ordering::Relaxed);
}

/// Червона крапка на іконці в треї, поки йде стрим.
#[tauri::command]
pub fn set_tray_live(app: AppHandle, live: bool) {
    if let Some(tray) = app.tray_by_id("main") {
        let bytes: &[u8] = if live {
            include_bytes!("../icons/tray-live.png")
        } else {
            include_bytes!("../icons/tray.png")
        };
        if let Ok(icon) = tauri::image::Image::from_bytes(bytes) {
            let _ = tray.set_icon(Some(icon));
        }
        let tooltip = if live {
            "WOT Stream Tracker — у ефірі"
        } else {
            "WOT Stream Tracker"
        };
        let _ = tray.set_tooltip(Some(tooltip));
    }
}

pub fn show_window_internal(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

pub fn hide_window_internal(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
}

pub fn toggle_window_internal(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
        } else {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
    }
}

#[tauri::command]
pub fn show_window(app: AppHandle) {
    show_window_internal(&app);
}

#[tauri::command]
pub fn hide_window(app: AppHandle) {
    hide_window_internal(&app);
}

#[tauri::command]
pub fn toggle_window(app: AppHandle) {
    toggle_window_internal(&app);
}

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
pub fn open_url(app: AppHandle, url: String) -> Result<(), String> {
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("разрешены только ссылки http:// и https://".into());
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| format!("не удалось открыть браузер: {e}"))
}

const TWITCH_GQL_URL: &str = "https://gql.twitch.tv/gql";
const TWITCH_CLIENT_ID: &str = "kimne78kx3ncx6brgo4mv6wki5h1ko";
const DIRECTORY_QUERY_HASH: &str =
    "86bcceb4e8b1a51256ff8eed8bd8aae4acacf80d737efe904f84f3aeadf8cafd";

/// Первый live-канал из каталога World of Tanks с фильтром DropsEnabled.
#[tauri::command]
pub async fn resolve_drops_stream() -> Result<Option<String>, String> {
    let payload = serde_json::json!([{
        "operationName": "DirectoryPage_Game",
        "variables": {
            "imageWidth": 50,
            "slug": "world-of-tanks",
            "options": {
                "sort": "RELEVANCE",
                "recommendationsContext": { "platform": "web" },
                "requestID": "JIRA-VXP-2397",
                "freeformTags": ["DropsEnabled"],
                "tags": [],
                "broadcasterLanguages": [],
                "systemFilters": []
            },
            "sortTypeIsRecency": false,
            "limit": 30,
            "includeCostreaming": true
        },
        "extensions": {
            "persistedQuery": {
                "version": 1,
                "sha256Hash": DIRECTORY_QUERY_HASH
            }
        }
    }]);

    let response = reqwest::Client::new()
        .post(TWITCH_GQL_URL)
        .header("Client-Id", TWITCH_CLIENT_ID)
        .header("Content-Type", "text/plain;charset=UTF-8")
        .header("Referer", "https://www.twitch.tv/")
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/152.0.0.0 Safari/537.36",
        )
        .body(payload.to_string())
        .send()
        .await
        .map_err(|e| format!("не удалось получить список drops-стримов: {e}"))?;

    if !response.status().is_success() {
        return Err(format!(
            "Twitch вернул ошибку {}: {}",
            response.status().as_u16(),
            response.status()
        ));
    }

    let body: serde_json::Value = response
        .json()
        .await
        .map_err(|e| format!("не удалось разобрать ответ Twitch: {e}"))?;

    for item in body.as_array().into_iter().flatten() {
        if item["extensions"]["operationName"] != "DirectoryPage_Game" {
            continue;
        }
        for edge in item["data"]["game"]["streams"]["edges"]
            .as_array()
            .into_iter()
            .flatten()
        {
            if let Some(login) = edge["node"]["broadcaster"]["login"].as_str() {
                if !login.is_empty() {
                    return Ok(Some(format!("https://www.twitch.tv/{login}")));
                }
            }
        }
    }

    Ok(None)
}

#[tauri::command]
pub fn play_sound(app: AppHandle, kind: String) -> Result<(), String> {
    sound::play(&app, &kind)
}

#[tauri::command]
pub fn open_sounds_dir(app: AppHandle) -> Result<(), String> {
    let dir = sound::ensure_sounds(&app)?;
    app.opener()
        .open_path(dir.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| format!("не удалось открыть папку звуков: {e}"))
}


use std::collections::HashSet;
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
        return Err("дозволені лише посилання http:// та https://".into());
    }
    match app.opener().open_url(url.clone(), None::<&str>) {
        Ok(()) => {
            crate::logging::info(&format!("open url: {url}"));
            Ok(())
        }
        Err(e) => {
            let message = format!("не вдалося відкрити браузер: {e}");
            crate::logging::error(&message);
            Err(message)
        }
    }
}

const TWITCH_GQL_URL: &str = "https://gql.twitch.tv/gql";
const TWITCH_CLIENT_ID: &str = "kimne78kx3ncx6brgo4mv6wki5h1ko";
const DIRECTORY_QUERY_HASH: &str =
    "86bcceb4e8b1a51256ff8eed8bd8aae4acacf80d737efe904f84f3aeadf8cafd";
const USE_LIVE_QUERY_HASH: &str =
    "639d5f11bfb8bf3053b424d9ef650d04c4ebb7d94711d644afb08fe9a0fad5d9";

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ParticipantStatus {
    pub url: String,
    pub login: String,
    pub online: bool,
}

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
        .map_err(|e| {
            let message = format!("не вдалося отримати список drops-стримів: {e}");
            crate::logging::error(&message);
            message
        })?;

    if !response.status().is_success() {
        crate::logging::warn(&format!("Twitch GQL status: {}", response.status().as_u16()));
        return Err(format!(
            "Twitch повернув помилку {}: {}",
            response.status().as_u16(),
            response.status()
        ));
    }

    let body: serde_json::Value = response
        .json()
        .await
        .map_err(|e| format!("не вдалося розібрати відповідь Twitch: {e}"))?;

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

/// Діагностика: чи відповідає Twitch GQL і чи можна знайти Drops-стрим.
#[tauri::command]
pub async fn twitch_api_status() -> Result<String, String> {
    match resolve_drops_stream().await {
        Ok(Some(url)) => {
            crate::logging::info("twitch api: ok, live drops stream found");
            Ok(url)
        }
        Ok(None) => {
            crate::logging::info("twitch api: ok, no live drops stream");
            Ok(String::new())
        }
        Err(e) => {
            crate::logging::error(&format!("twitch api error: {e}"));
            Err(e)
        }
    }
}

/// Перевіряє, які з посилань учасників зараз у ефірі.
#[tauri::command]
pub async fn check_participants_online(
    urls: Vec<String>,
) -> Result<Vec<ParticipantStatus>, String> {
    if urls.is_empty() {
        return Ok(Vec::new());
    }

    let mut seen = HashSet::new();
    let mut entries: Vec<(String, String)> = Vec::new();
    for url in urls {
        let Ok(parsed) = reqwest::Url::parse(&url) else { continue };
        let host = parsed.host_str().unwrap_or("");
        if host != "twitch.tv" && !host.ends_with(".twitch.tv") {
            continue;
        }
        let Some(login) = parsed
            .path_segments()
            .and_then(|mut parts| parts.find(|part| !part.is_empty()).map(str::to_string))
        else {
            continue;
        };
        if login.is_empty() || !seen.insert(login.clone()) {
            continue;
        }
        entries.push((url, login));
    }
    if entries.is_empty() {
        return Ok(Vec::new());
    }

    let payload: Vec<_> = entries
        .iter()
        .map(|(_, login)| {
            serde_json::json!({
                "operationName": "UseLive",
                "variables": { "channelLogin": login },
                "extensions": {
                    "persistedQuery": { "version": 1, "sha256Hash": USE_LIVE_QUERY_HASH }
                }
            })
        })
        .collect();

    let response = reqwest::Client::new()
        .post(TWITCH_GQL_URL)
        .header("Client-Id", TWITCH_CLIENT_ID)
        .header("Content-Type", "text/plain;charset=UTF-8")
        .header("Referer", "https://www.twitch.tv/")
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/152.0.0.0 Safari/537.36",
        )
        .body(serde_json::to_string(&payload).unwrap_or_default())
        .send()
        .await
        .map_err(|e| {
            let message = format!("не вдалося перевірити учасників: {e}");
            crate::logging::error(&message);
            message
        })?;

    if !response.status().is_success() {
        return Err(format!("Twitch повернув помилку {}", response.status().as_u16()));
    }

    let body: serde_json::Value = response
        .json()
        .await
        .map_err(|e| format!("не вдалося разобрати відповідь Twitch: {e}"))?;
    let array = body.as_array();

    let mut result = Vec::with_capacity(entries.len());
    for (index, (url, login)) in entries.into_iter().enumerate() {
        let online = array
            .and_then(|items| items.get(index))
            .and_then(|item| item["data"]["user"]["stream"].as_object())
            .is_some();
        result.push(ParticipantStatus { url, login, online });
    }
    Ok(result)
}

/// Чистимо старі PNG-картки сповіщень при запуску — вони лишаються в папці даних після попередніх сеансів.
pub fn cleanup_notification_images(app: &AppHandle) {
    if let Ok(dir) = app.path().app_data_dir() {
        let dir = dir.join("notifications");
        if let Ok(entries) = std::fs::read_dir(dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.extension().and_then(|ext| ext.to_str()) == Some("png") {
                    let _ = std::fs::remove_file(path);
                }
            }
        }
    }
}

/// Системне сповіщення з великою картинкою (Windows toast hero image).
/// `image` — PNG у data URL (`data:image/png;base64,...`).
#[tauri::command]
pub fn notify_rich(
    app: AppHandle,
    title: String,
    body: String,
    subtitle: Option<String>,
    image: String,
    sound_name: Option<String>,
) -> Result<(), String> {
    use base64::Engine;
    use notify_rust::Notification as OsNotification;

    let encoded = image
        .strip_prefix("data:image/png;base64,")
        .ok_or("некоректна картинка сповіщення")?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(encoded)
        .map_err(|e| format!("не вдалося декодувати картинку: {e}"))?;

    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("не вдалося отримати папку даних: {e}"))?
        .join("notifications");
    std::fs::create_dir_all(&dir).map_err(|e| format!("не вдалося створити папку: {e}"))?;
    let path = dir.join(format!("reward-{}.png", std::process::id()));
    std::fs::write(&path, &bytes).map_err(|e| format!("не вдалося зберегти картинку: {e}"))?;

    let mut notice = OsNotification::new();
    notice.summary(&title).body(&body).image_path(path.to_string_lossy().as_ref());
    // Як і офіційний плагін: у dev/target збірках AppUserModel ID не зареєстрований,
    // тому виставляти його заборонено — інакше Windows просто не покаже тост.
    if let Ok(exe) = tauri::utils::platform::current_exe() {
        if let Some(dir) = exe.parent() {
            let current = dir.display().to_string();
            let sep = std::path::MAIN_SEPARATOR;
            if !current.ends_with(format!("{sep}target{sep}debug").as_str())
                && !current.ends_with(format!("{sep}target{sep}release").as_str())
            {
                notice.app_id(&app.config().identifier);
            }
        }
    }
    if let Some(subtitle) = subtitle {
        notice.subtitle(&subtitle);
    }
    if let Some(sound) = sound_name {
        notice.sound_name(&sound);
    }
    notice.show().map_err(|e| {
        let message = format!("не вдалося показати сповіщення: {e}");
        crate::logging::error(&message);
        message
    })?;
    crate::logging::info(&format!("notification shown: {title}"));
    Ok(())
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct UpdateInfo {
    pub version: String,
    pub body: Option<String>,
}

#[tauri::command]
pub async fn check_update(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let updater = app
        .updater()
        .map_err(|e| format!("не вдалося ініціалізувати оновлення: {e}"))?;
    let update = updater
        .check()
        .await
        .map_err(|e| format!("не вдалося перевірити оновлення: {e}"))?;
    Ok(update.map(|item| UpdateInfo {
        version: item.version.clone(),
        body: item.body.clone(),
    }))
}

#[tauri::command]
pub async fn install_update(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_updater::UpdaterExt;
    let updater = app
        .updater()
        .map_err(|e| format!("не вдалося ініціалізувати оновлення: {e}"))?;
    let Some(update) = updater
        .check()
        .await
        .map_err(|e| format!("не вдалося перевірити оновлення: {e}"))?
    else {
        return Ok(());
    };
    crate::logging::info(&format!("installing update {}", update.version));
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| format!("не вдалося встановити оновлення: {e}"))?;
    app.restart()
}

#[tauri::command]
pub fn play_sound(app: AppHandle, kind: String) -> Result<(), String> {
    sound::play(&app, &kind).inspect_err(|e| crate::logging::warn(&format!("sound {kind}: {e}")))
}

/// Шлях для нового бекапу БД (папка створюється заздалегідь).
#[tauri::command]
pub fn backup_db_path(app: AppHandle) -> Result<String, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("не вдалося отримати папку даних: {e}"))?
        .join("backups");
    std::fs::create_dir_all(&dir).map_err(|e| format!("не вдалося створити папку бекапів: {e}"))?;
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let path = dir.join(format!("wot_stream-{secs}.db"));
    crate::logging::info(&format!("backup path: {}", path.display()));
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn open_backups_dir(app: AppHandle) -> Result<(), String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("не вдалося отримати папку даних: {e}"))?
        .join("backups");
    std::fs::create_dir_all(&dir).map_err(|e| format!("не вдалося створити папку бекапів: {e}"))?;
    app.opener()
        .open_path(dir.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| format!("не вдалося відкрити папку бекапів: {e}"))
}

#[tauri::command]
pub fn open_app_data_dir(app: AppHandle) -> Result<(), String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("не вдалося отримати папку даних: {e}"))?;
    app.opener()
        .open_path(dir.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| format!("не вдалося відкрити папку даних: {e}"))
}

#[tauri::command]
pub fn open_logs_dir(app: AppHandle) -> Result<(), String> {
    let dir = crate::logging::logs_dir()
        .ok_or("логер ще не ініціалізований")?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("не вдалося створити папку логів: {e}"))?;
    app.opener()
        .open_path(dir.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| format!("не вдалося відкрити папку логів: {e}"))
}

#[tauri::command]
pub fn open_sounds_dir(app: AppHandle) -> Result<(), String> {
    let dir = sound::ensure_sounds(&app)?;
    app.opener()
        .open_path(dir.to_string_lossy().to_string(), None::<&str>)
        .map_err(|e| format!("не вдалося відкрити папку звуків: {e}"))
}


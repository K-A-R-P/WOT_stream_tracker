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


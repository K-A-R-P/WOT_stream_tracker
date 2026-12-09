//! WOT Stream Tracker — Tauri 2 backend.
//!
//! The SQLite connection is owned by `tauri-plugin-sql`; migrations live in
//! `migrations/001_init.sql`. The backend only handles desktop integrations:
//! tray, browser and sounds.

mod commands;
mod logging;
mod migrations;
mod sound;
mod tray;

use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{Manager, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        // Single instance must be registered first so a duplicate process
        // exits before it touches the database or the tray.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            logging::warn(&format!("second instance launched, args: {args:?}; showing existing window"));
            commands::show_window_internal(app);
        }))
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations(migrations::DB_URL, migrations::all())
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            app.manage(commands::AppState {
                minimize_to_tray: AtomicBool::new(true),
            });
            if let Ok(dir) = app.path().app_data_dir() {
                logging::init(dir.join("logs"));
            }
            logging::info("app started");
            commands::cleanup_notification_images(app.handle());
            tray::init(app.handle())?;
            // При автозапуску одразу ховаємо вікно в трей.
            if std::env::args().any(|arg| arg == "--autostart") {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.hide();
                }
                logging::info("autostart: window hidden to tray");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let minimize = window
                    .app_handle()
                    .try_state::<commands::AppState>()
                    .map(|state| state.minimize_to_tray.load(Ordering::Relaxed))
                    .unwrap_or(true);

                if minimize {
                    let _ = window.hide();
                } else {
                    window.app_handle().exit(0);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::show_window,
            commands::hide_window,
            commands::toggle_window,
            commands::quit_app,
            commands::set_minimize_to_tray,
            commands::set_tray_live,
            commands::check_participants_online,
            commands::twitch_api_status,
            commands::open_url,
            commands::resolve_drops_stream,
            commands::play_sound,
            commands::notify_rich,
            commands::open_sounds_dir,
            commands::backup_db_path,
            commands::open_backups_dir,
            commands::open_logs_dir,
            commands::open_app_data_dir,
            commands::check_update,
            commands::install_update,
        ])
        .build(tauri::generate_context!())
        .expect("error while building WOT Stream Tracker");

    app.run(|_app, _event| {});
}

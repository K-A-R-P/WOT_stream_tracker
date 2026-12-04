use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter,
};

use crate::commands;

pub fn init(app: &AppHandle) -> tauri::Result<()> {
    let toggle = MenuItem::with_id(app, "toggle", "Відкрити / згорнути", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "Налаштування", true, None::<&str>)?;
    let sounds = MenuItem::with_id(app, "sounds", "Звуки", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Вийти", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&toggle, &settings, &sounds, &separator, &quit])?;

    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("WOT Stream Tracker")
        .show_menu_on_left_click(false)
        .menu(&menu);

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle" => commands::toggle_window_internal(app),
            "settings" => {
                commands::show_window_internal(app);
                let _ = app.emit("navigate", "settings");
            }
            "sounds" => {
                let _ = commands::open_sounds_dir(app.clone());
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                commands::toggle_window_internal(tray.app_handle());
            }
        })
        .build(app)?;

    Ok(())
}

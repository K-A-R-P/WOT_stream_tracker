use std::{fs, path::PathBuf};

use tauri::{AppHandle, Manager};

#[cfg(windows)]
use windows::{
    core::{HSTRING, PCWSTR},
    Win32::Media::Audio::{PlaySoundW, SND_ASYNC, SND_FILENAME, SND_NODEFAULT},
};

const START_WAV: &[u8] = include_bytes!("../resources/sounds/start.wav");
const FINISH_WAV: &[u8] = include_bytes!("../resources/sounds/finish.wav");
const HOVER_WAV: &[u8] = include_bytes!("../resources/sounds/hover.wav");

fn app_sounds_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("не удалось получить папку данных приложения: {e}"))?
        .join("sounds");
    fs::create_dir_all(&dir).map_err(|e| format!("не удалось создать папку звуков: {e}"))?;
    Ok(dir)
}

/// Раскладывает встроенные WAV-файлы в папку данных приложения.
/// Пользователь может заменить любой файл своим — он не будет перезаписан.
pub fn ensure_sounds(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app_sounds_dir(app)?;
    let bundled = [
        ("start.wav", START_WAV),
        ("finish.wav", FINISH_WAV),
        ("hover.wav", HOVER_WAV),
    ];

    for (name, bytes) in bundled {
        let path = dir.join(name);
        if !path.exists() {
            fs::write(&path, bytes).map_err(|e| format!("не удалось записать {name}: {e}"))?;
        }
    }

    Ok(dir)
}

pub fn sound_path(app: &AppHandle, kind: &str) -> Result<PathBuf, String> {
    let dir = ensure_sounds(app)?;
    let name = match kind {
        "start" => "start.wav",
        "finish" => "finish.wav",
        "milestone" => "finish.wav",
        "hover" => "hover.wav",
        other => return Err(format!("неизвестный звук: {other}")),
    };
    Ok(dir.join(name))
}

pub fn play(app: &AppHandle, kind: &str) -> Result<(), String> {
    let path = sound_path(app, kind)?;
    if !path.exists() {
        return Ok(());
    }

    #[cfg(windows)]
    {
        let wide = HSTRING::from(path.to_string_lossy().as_ref());
        unsafe {
            let _ = PlaySoundW(
                PCWSTR(wide.as_ptr()),
                None,
                SND_FILENAME | SND_ASYNC | SND_NODEFAULT,
            );
        }
    }

    #[cfg(not(windows))]
    let _ = path;

    Ok(())
}

//! Простий файловий логер без додаткових залежностей: один файл із ротацією при 1 МБ.

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

static DIR: OnceLock<PathBuf> = OnceLock::new();
const MAX_BYTES: u64 = 1024 * 1024;

pub fn init(dir: PathBuf) {
    let _ = DIR.set(dir);
}

pub fn logs_dir() -> Option<PathBuf> {
    DIR.get().cloned()
}

pub fn log(level: &str, message: &str) {
    let Some(dir) = DIR.get() else { return };
    if fs::create_dir_all(dir).is_err() {
        return;
    }
    let path = dir.join("wot-stream.log");
    // Ротація: старий лог стає .1, новий починається з чистого аркуша.
    if let Ok(meta) = fs::metadata(&path) {
        if meta.len() > MAX_BYTES {
            let _ = fs::rename(&path, dir.join("wot-stream.log.1"));
        }
    }
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let line = format!("{stamp} [{level}] {message}\n");
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = file.write_all(line.as_bytes());
    }
}

pub fn info(message: &str) {
    log("INFO", message);
}

pub fn warn(message: &str) {
    log("WARN", message);
}

pub fn error(message: &str) {
    log("ERROR", message);
}

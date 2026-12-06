use tauri_plugin_sql::{Migration, MigrationKind};

pub const DB_URL: &str = "sqlite:wot_stream.db";

pub fn all() -> Vec<Migration> {
    vec![
        Migration {
            version: 1,
            description: "initial schema for streams, token types and rewards",
            sql: include_str!("../migrations/001_init.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "per-stream milestone rewards and PNG token icons",
            sql: include_str!("../migrations/002_stream_rewards.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "reward images and icon upload",
            sql: include_str!("../migrations/003_reward_images.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "token milestones per stream",
            sql: include_str!("../migrations/004_token_milestones.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "watched minutes, expiring rewards, multi-day streams and autostart",
            sql: include_str!("../migrations/005_milestones.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 6,
            description: "viewing session tracking for paused/resumed watched minutes",
            sql: include_str!("../migrations/006_viewing_sessions.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 7,
            description: "notification marker for the main watch-time reward",
            sql: include_str!("../migrations/007_main_events.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 8,
            description: "unify main tokens and rewards into stream_rewards milestones",
            sql: include_str!("../migrations/008_unified_milestones.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 9,
            description: "rename main token to Легенди натиску",
            sql: include_str!("../migrations/009_rename_festive_token.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 10,
            description: "restore token type name after icon label rename",
            sql: include_str!("../migrations/010_restore_icon_label_name.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 11,
            description: "remove author name from settings",
            sql: include_str!("../migrations/011_remove_author_name.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 12,
            description: "add participant links to streams",
            sql: include_str!("../migrations/012_participant_urls.sql"),
            kind: MigrationKind::Up,
        },
    ]
}

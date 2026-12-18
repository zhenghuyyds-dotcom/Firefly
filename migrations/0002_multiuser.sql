-- 开放注册：移除“只能有一个站长”的限制，同时保留已有账号、会话和日记。
PRAGMA defer_foreign_keys = true;

CREATE TABLE users_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

INSERT INTO users_new (id, username, password_hash, created_at)
SELECT id, username, password_hash, created_at FROM users;

-- DROP TABLE users 会触发外键 ON DELETE CASCADE；先备份会话和日记，重建用户表后再原样恢复。
CREATE TABLE _migration_entries_backup AS SELECT * FROM entries;
CREATE TABLE _migration_sessions_backup AS SELECT * FROM sessions;

DROP TABLE users;

ALTER TABLE users_new RENAME TO users;

INSERT OR IGNORE INTO entries SELECT * FROM _migration_entries_backup;
INSERT OR IGNORE INTO sessions SELECT * FROM _migration_sessions_backup;
DROP TABLE _migration_entries_backup;
DROP TABLE _migration_sessions_backup;

-- 英文账号名不区分大小写，避免出现 XiaYe 与 xiaye 两个容易混淆的账号。
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_nocase ON users(lower(username));

CREATE TABLE IF NOT EXISTS registration_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_registration_attempts_ip
  ON registration_attempts(ip_hash, attempted_at);

PRAGMA defer_foreign_keys = false;

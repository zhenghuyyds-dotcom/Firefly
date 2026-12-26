import { env } from "cloudflare:workers";

// Keep this schema in sync with the SQL files in migrations/.
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  default_paper_color TEXT NOT NULL DEFAULT '#fffdf5',
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_nocase ON users(lower(username));

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_ip ON login_attempts(ip_hash, attempted_at);

CREATE TABLE IF NOT EXISTS registration_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip_hash TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_registration_attempts_ip ON registration_attempts(ip_hash, attempted_at);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS folders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_folders_user_name ON folders(user_id, lower(name));
CREATE INDEX IF NOT EXISTS idx_folders_owner ON folders(user_id, created_at);

CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  public_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  content_format TEXT NOT NULL DEFAULT 'markdown',
  diary_date TEXT NOT NULL DEFAULT '',
  weather TEXT NOT NULL DEFAULT '',
  folder_id INTEGER REFERENCES folders(id) ON DELETE SET NULL,
  excerpt TEXT NOT NULL DEFAULT '',
  word_count INTEGER NOT NULL DEFAULT 0,
  paper_color TEXT NOT NULL DEFAULT '#fffdf5',
  style_json TEXT NOT NULL DEFAULT '{"textColors":[],"highlights":[],"fontStyles":[]}',
  -- Legacy visibility columns: every entry is private to its owner. status is
  -- kept (always 'private') so existing databases need no destructive rebuild.
  status TEXT NOT NULL DEFAULT 'private' CHECK (status IN ('published', 'private')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entries_owner ON entries(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS media (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  object_key TEXT NOT NULL UNIQUE,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  original_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_media_owner ON media(user_id, created_at);

CREATE TABLE IF NOT EXISTS media_blobs (
  media_id TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (media_id, chunk_index)
);

CREATE TABLE IF NOT EXISTS private_files (
  name TEXT PRIMARY KEY,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  original_name TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS private_file_blobs (
  file_name TEXT NOT NULL REFERENCES private_files(name) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (file_name, chunk_index)
);

CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size INTEGER NOT NULL,
  original_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attachments_owner ON attachments(user_id, created_at);

CREATE TABLE IF NOT EXISTS attachment_blobs (
  attachment_id TEXT NOT NULL REFERENCES attachments(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (attachment_id, chunk_index)
);

CREATE TABLE IF NOT EXISTS entry_shares (
  entry_id INTEGER PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_entry_shares_token ON entry_shares(token);
`;

export function getRuntimeEnv(): { DB: D1Database; SETUP_CODE?: string } {
	return env;
}

let schemaPromise: Promise<void> | null = null;
const MULTIUSER_MIGRATION_KEY = "schema_multiuser_v2";
const PRIVATE_ONLY_MIGRATION_KEY = "entries_private_only_v1";

// D1's exec() splits on newlines, so multi-line CREATE TABLE statements must go
// through prepared statements (batched in one round-trip) instead.
const SCHEMA_STATEMENTS = SCHEMA_SQL.split(";")
	.map((statement) => statement.trim())
	.filter(Boolean);

// D1 / SQLite cannot drop a CHECK constraint in place, so old singleton databases
// are upgraded by rebuilding only the users table. Foreign key checks are deferred
// until the batch commits, keeping existing sessions and entries intact.
const USERS_REBUILD_STATEMENTS = [
	"PRAGMA defer_foreign_keys = true",
	`CREATE TABLE users_new (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
	`INSERT INTO users_new (id, username, password_hash, created_at)
   SELECT id, username, password_hash, created_at FROM users`,
	// Dropping users triggers ON DELETE CASCADE on entries/sessions in SQLite.
	// Back them up first and restore them unchanged after the rebuild.
	"CREATE TABLE _migration_entries_backup AS SELECT * FROM entries",
	"CREATE TABLE _migration_sessions_backup AS SELECT * FROM sessions",
	"DROP TABLE users",
	"ALTER TABLE users_new RENAME TO users",
	"INSERT OR IGNORE INTO entries SELECT * FROM _migration_entries_backup",
	"INSERT OR IGNORE INTO sessions SELECT * FROM _migration_sessions_backup",
	"DROP TABLE _migration_entries_backup",
	"DROP TABLE _migration_sessions_backup",
	"CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_nocase ON users(lower(username))",
	"PRAGMA defer_foreign_keys = false",
];

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function hasLegacySingletonUsersTable(db: D1Database): Promise<boolean> {
	const row = await db
		.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
		.first<{ sql: string | null }>();
	return /CHECK\s*\(\s*id\s*=\s*1\s*\)/i.test(row?.sql ?? "");
}

async function rebuildUsersTable(db: D1Database): Promise<void> {
	if (!(await hasLegacySingletonUsersTable(db))) return;
	const claim = await db
		.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, '1')")
		.bind(MULTIUSER_MIGRATION_KEY)
		.run();
	if (Number(claim.meta.changes ?? 0) > 0) {
		try {
			await db.batch(USERS_REBUILD_STATEMENTS.map((statement) => db.prepare(statement)));
		} catch (error) {
			await db.prepare("DELETE FROM settings WHERE key = ?").bind(MULTIUSER_MIGRATION_KEY).run();
			throw error;
		}
		return;
	}
	// Another isolate won the migration claim. Wait briefly for its batch to commit.
	for (let attempt = 0; attempt < 25; attempt++) {
		await sleep(200);
		if (!(await hasLegacySingletonUsersTable(db))) return;
	}
	throw new Error("用户表升级尚未完成，请稍后再试。");
}

async function ensureEntriesContentFormat(db: D1Database): Promise<void> {
	const columns = await db
		.prepare("SELECT name FROM pragma_table_info('entries')")
		.all<{ name: string }>();
	if ((columns.results ?? []).some((column) => column.name === "content_format")) return;
	try {
		await db
			.prepare("ALTER TABLE entries ADD COLUMN content_format TEXT NOT NULL DEFAULT 'markdown'")
			.run();
	} catch (error) {
		// Another isolate may have added the column between the check and the ALTER.
		if (!/duplicate column name/i.test(String(error))) throw error;
	}
}

async function ensureUsersPreferences(db: D1Database): Promise<void> {
	const columns = await db
		.prepare("SELECT name FROM pragma_table_info('users')")
		.all<{ name: string }>();
	if ((columns.results ?? []).some((column) => column.name === "default_paper_color")) return;
	try {
		await db
			.prepare(
				"ALTER TABLE users ADD COLUMN default_paper_color TEXT NOT NULL DEFAULT '#fffdf5'",
			)
			.run();
	} catch (error) {
		// Another isolate may have added the column between the check and the ALTER.
		if (!/duplicate column name/i.test(String(error))) throw error;
	}
}

async function ensureEntriesMetadata(db: D1Database): Promise<void> {
	const columns = await db
		.prepare("SELECT name FROM pragma_table_info('entries')")
		.all<{ name: string }>();
	const present = new Set((columns.results ?? []).map((column) => column.name));
	const additions: Array<[string, string]> = [
		["diary_date", "TEXT NOT NULL DEFAULT ''"],
		["weather", "TEXT NOT NULL DEFAULT ''"],
		["folder_id", "INTEGER REFERENCES folders(id) ON DELETE SET NULL"],
	];
	for (const [name, definition] of additions) {
		if (present.has(name)) continue;
		try {
			await db.prepare(`ALTER TABLE entries ADD COLUMN ${name} ${definition}`).run();
		} catch (error) {
			// Another isolate may have added the column between the check and the ALTER.
			if (!/duplicate column name/i.test(String(error))) throw error;
		}
	}
}

// Public diaries were removed: normalise any legacy 'published' rows to private
// and drop the old public-listing index. Runs once, guarded by a settings row.
async function ensureEntriesPrivateOnly(db: D1Database): Promise<void> {
	const claim = await db
		.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, '1')")
		.bind(PRIVATE_ONLY_MIGRATION_KEY)
		.run();
	if (Number(claim.meta.changes ?? 0) === 0) return;
	try {
		await db.batch([
			db.prepare("UPDATE entries SET status = 'private' WHERE status <> 'private'"),
			db.prepare("DROP INDEX IF EXISTS idx_entries_public"),
		]);
	} catch (error) {
		await db.prepare("DELETE FROM settings WHERE key = ?").bind(PRIVATE_ONLY_MIGRATION_KEY).run();
		throw error;
	}
}

export async function ensureSchema(db: D1Database): Promise<void> {
	if (!schemaPromise) {
		schemaPromise = db
		.batch(SCHEMA_STATEMENTS.map((statement) => db.prepare(statement)))
		.then(() => rebuildUsersTable(db))
		.then(() => ensureUsersPreferences(db))
		.then(() => ensureEntriesContentFormat(db))
			.then(() => ensureEntriesMetadata(db))
			.then(() => ensureEntriesPrivateOnly(db))
			.then(() => undefined)
			.catch((error: unknown) => {
				schemaPromise = null;
				throw error;
			});
	}
	return schemaPromise;
}

export async function getSetting(db: D1Database, key: string): Promise<string | null> {
	const row = await db
		.prepare("SELECT value FROM settings WHERE key = ?")
		.bind(key)
		.first<{ value: string }>();
	return row?.value ?? null;
}

export async function setSetting(db: D1Database, key: string, value: string): Promise<void> {
	await db
		.prepare(
			"INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
		)
		.bind(key, value)
		.run();
}

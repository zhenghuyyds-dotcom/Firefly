import { env } from "cloudflare:workers";

// Keep this schema in sync with migrations/0001_init.sql.
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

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

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  public_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  excerpt TEXT NOT NULL DEFAULT '',
  word_count INTEGER NOT NULL DEFAULT 0,
  paper_color TEXT NOT NULL DEFAULT '#fffdf5',
  style_json TEXT NOT NULL DEFAULT '{"textColors":[],"highlights":[],"fontStyles":[]}',
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'private')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  published_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entries_public ON entries(status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_entries_owner ON entries(user_id, updated_at DESC);
`;

export function getRuntimeEnv(): { DB: D1Database; SETUP_CODE?: string } {
	return env;
}

let schemaPromise: Promise<void> | null = null;

// D1's exec() splits on newlines, so multi-line CREATE TABLE statements must go
// through prepared statements (batched in one round-trip) instead.
const SCHEMA_STATEMENTS = SCHEMA_SQL.split(";")
	.map((statement) => statement.trim())
	.filter(Boolean);

export async function ensureSchema(db: D1Database): Promise<void> {
	if (!schemaPromise) {
		schemaPromise = db
			.batch(SCHEMA_STATEMENTS.map((statement) => db.prepare(statement)))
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

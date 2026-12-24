import { AppError, clientIp, getCookie } from "./http";
import { normalizePaperColor } from "./palette";

export const SESSION_COOKIE = "firefly_session";
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_PREFIX = "pbkdf2_sha256";
const MAX_FAILED_ATTEMPTS = 8;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_REGISTRATIONS_PER_IP = 12;
const REGISTRATION_WINDOW_MS = 60 * 60 * 1000;
const DUMMY_PASSWORD_HASH = `pbkdf2_sha256$${PBKDF2_ITERATIONS}$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`;
const USERNAME_PATTERN = /^[A-Za-z0-9_\u4e00-\u9fa5]{2,24}$/;
const encoder = new TextEncoder();

export type SessionUser = {
	id: number;
	username: string;
	default_paper_color?: string;
};

function toBase64Url(bytes: Uint8Array): string {
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
	const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
	const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
	const binary = atob(padded);
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
	return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let index = 0; index < a.length; index++) diff |= a[index] ^ b[index];
	return diff === 0;
}

function constantTimeStringEqual(a: string, b: string): boolean {
	const left = encoder.encode(a);
	const right = encoder.encode(b);
	if (left.length !== right.length) return false;
	return constantTimeEqual(left, right);
}

async function sha256Hex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function derivePassword(
	password: string,
	salt: Uint8Array<ArrayBuffer>,
	iterations: number,
): Promise<Uint8Array<ArrayBuffer>> {
	const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
		"deriveBits",
	]);
	const bits = await crypto.subtle.deriveBits(
		{ name: "PBKDF2", salt, iterations, hash: "SHA-256" },
		material,
		256,
	);
	return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	const derived = await derivePassword(password, salt, PBKDF2_ITERATIONS);
	return `${PBKDF2_PREFIX}$${PBKDF2_ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(derived)}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
	const parts = storedHash.split("$");
	if (parts.length !== 4 || parts[0] !== PBKDF2_PREFIX) return false;
	const iterations = Number(parts[1]);
	if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 1_000_000) return false;
	try {
		const salt = fromBase64Url(parts[2]);
		const expected = fromBase64Url(parts[3]);
		const actual = await derivePassword(password, salt, iterations);
		return constantTimeEqual(actual, expected);
	} catch {
		return false;
	}
}

export function validateUsername(value: unknown): string {
	if (typeof value !== "string") throw new AppError(400, "请输入账号。");
	const username = value.trim();
	if (!USERNAME_PATTERN.test(username)) {
		throw new AppError(400, "账号需为 2–24 位中英文、数字或下划线。");
	}
	return username;
}

export function validatePassword(value: unknown): string {
	if (typeof value !== "string") throw new AppError(400, "请输入密码。");
	if (value.length < 8) throw new AppError(400, "密码至少需要 8 位。");
	if (value.length > 128) throw new AppError(400, "密码最多 128 位。");
	return value;
}

function isUniqueViolation(error: unknown): boolean {
	return /UNIQUE constraint failed/i.test(String(error));
}

export async function isSetupRequired(db: D1Database): Promise<boolean> {
	const row = await db
		.prepare("SELECT COUNT(*) AS count FROM users")
		.first<{ count: number | string }>();
	return Number(row?.count ?? 0) === 0;
}

export async function createSession(db: D1Database, userId: number): Promise<string> {
	const token = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
	const tokenHash = await sha256Hex(token);
	const now = Date.now();
	const expiresAt = now + SESSION_MAX_AGE_SECONDS * 1000;
	await db.batch([
		db.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now),
		db
			.prepare(
				"INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
			)
			.bind(tokenHash, userId, now, expiresAt),
	]);
	return token;
}

export async function getSessionUser(
	db: D1Database,
	request: Request,
): Promise<SessionUser | null> {
	const token = getCookie(request, SESSION_COOKIE);
	if (!token || token.length > 256) return null;
	const tokenHash = await sha256Hex(token);
	const row = await db
		.prepare(
			`SELECT u.id AS id, u.username AS username, u.default_paper_color AS default_paper_color, s.expires_at AS expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
		)
		.bind(tokenHash)
		.first<{ id: number; username: string; default_paper_color: string | null; expires_at: number }>();
	if (!row) return null;
	if (Number(row.expires_at) <= Date.now()) {
		await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
		return null;
	}
	return {
		id: Number(row.id),
		username: row.username,
		default_paper_color: normalizePaperColor(row.default_paper_color),
	};
}

export async function setDefaultPaperColor(
	db: D1Database,
	userId: number,
	color: string,
): Promise<string> {
	const normalized = normalizePaperColor(color);
	await db
		.prepare("UPDATE users SET default_paper_color = ? WHERE id = ?")
		.bind(normalized, userId)
		.run();
	return normalized;
}

export async function destroySession(db: D1Database, request: Request): Promise<void> {
	const token = getCookie(request, SESSION_COOKIE);
	if (!token) return;
	const tokenHash = await sha256Hex(token);
	await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
}

export async function setupOwner(
	db: D1Database,
	input: { username: unknown; password: unknown; setupCode?: unknown },
	configuredSetupCode?: string,
): Promise<{ token: string; user: SessionUser }> {
	if (
		configuredSetupCode &&
		!constantTimeStringEqual(String(input.setupCode ?? ""), configuredSetupCode)
	) {
		throw new AppError(403, "初始化口令不正确。");
	}
	const username = validateUsername(input.username);
	const password = validatePassword(input.password);
	if (!(await isSetupRequired(db))) {
		throw new AppError(409, "站点已经完成初始化，请直接登录。");
	}

	const passwordHash = await hashPassword(password);
	try {
		await db
			.prepare("INSERT INTO users (id, username, password_hash, created_at) VALUES (1, ?, ?, ?)")
			.bind(username, passwordHash, new Date().toISOString())
			.run();
	} catch (error) {
		if (await isSetupRequired(db)) throw error;
		throw new AppError(409, "站点已经完成初始化，请直接登录。");
	}
	await db.prepare("UPDATE entries SET user_id = 1 WHERE user_id IS NULL").run();
	const token = await createSession(db, 1);
	return { token, user: { id: 1, username } };
}

async function pruneRegistrationAttempts(db: D1Database, ipHash: string): Promise<number> {
	const now = Date.now();
	const windowStart = now - REGISTRATION_WINDOW_MS;
	await db.prepare("DELETE FROM registration_attempts WHERE attempted_at < ?").bind(windowStart).run();
	const row = await db
		.prepare(
			"SELECT COUNT(*) AS count FROM registration_attempts WHERE ip_hash = ? AND attempted_at >= ?",
		)
		.bind(ipHash, windowStart)
		.first<{ count: number | string }>();
	return Number(row?.count ?? 0);
}

export async function registerUser(
	db: D1Database,
	request: Request,
	input: { username: unknown; password: unknown },
): Promise<{ token: string; user: SessionUser }> {
	const username = validateUsername(input.username);
	const password = validatePassword(input.password);

	// Keep open registration simple to use, while limiting automated account spam from one IP.
	const ipHash = await sha256Hex(`firefly-register-ip:${clientIp(request)}`);
	const recentAttempts = await pruneRegistrationAttempts(db, ipHash);
	if (recentAttempts >= MAX_REGISTRATIONS_PER_IP) {
		throw new AppError(429, "这个网络短时间内注册的账号有点多，请稍后再试。");
	}

	const passwordHash = await hashPassword(password);
	try {
		await db
			.prepare("INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)")
			.bind(username, passwordHash, new Date().toISOString())
			.run();
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new AppError(409, "这个账号已经被注册了，换一个试试吧。");
		}
		throw error;
	}

	const row = await db
		.prepare("SELECT id, username FROM users WHERE username = ?")
		.bind(username)
		.first<{ id: number; username: string }>();
	if (!row) throw new AppError(500, "账号创建后未能读取，请再试一次。");

	await db
		.prepare("INSERT INTO registration_attempts (ip_hash, attempted_at) VALUES (?, ?)")
		.bind(ipHash, Date.now())
		.run();
	const token = await createSession(db, Number(row.id));
	return { token, user: { id: Number(row.id), username: row.username } };
}

async function pruneLoginAttempts(db: D1Database, ipHash: string): Promise<number> {
	const now = Date.now();
	const windowStart = now - ATTEMPT_WINDOW_MS;
	await db.prepare("DELETE FROM login_attempts WHERE attempted_at < ?").bind(windowStart).run();
	const row = await db
		.prepare("SELECT COUNT(*) AS count FROM login_attempts WHERE ip_hash = ? AND attempted_at >= ?")
		.bind(ipHash, windowStart)
		.first<{ count: number | string }>();
	return Number(row?.count ?? 0);
}

export async function loginUser(
	db: D1Database,
	request: Request,
	input: { username: unknown; password: unknown },
): Promise<{ token: string; user: SessionUser }> {
	const username = typeof input.username === "string" ? input.username.trim() : "";
	const password = typeof input.password === "string" ? input.password : "";
	if (!username || !password) throw new AppError(400, "请输入账号和密码。");
	if (username.length > 64 || password.length > 128)
		throw new AppError(400, "账号或密码格式不正确。");

	const ipHash = await sha256Hex(`firefly-login-ip:${clientIp(request)}`);
	const failedAttempts = await pruneLoginAttempts(db, ipHash);
	if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
		throw new AppError(429, "尝试次数有点多，请 15 分钟后再试。");
	}

	const row = await db
		.prepare("SELECT id, username, password_hash FROM users WHERE username = ?")
		.bind(username)
		.first<{ id: number; username: string; password_hash: string }>();

	const matches = await verifyPassword(password, row?.password_hash ?? DUMMY_PASSWORD_HASH);
	if (!row || !matches) {
		await db
			.prepare("INSERT INTO login_attempts (ip_hash, attempted_at) VALUES (?, ?)")
			.bind(ipHash, Date.now())
			.run();
		throw new AppError(401, "账号或密码不正确。");
	}

	await db.prepare("DELETE FROM login_attempts WHERE ip_hash = ?").bind(ipHash).run();
	const token = await createSession(db, Number(row.id));
	return { token, user: { id: Number(row.id), username: row.username } };
}

export async function changeAccount(
	db: D1Database,
	request: Request,
	input: { username?: unknown; currentPassword?: unknown; newPassword?: unknown },
): Promise<{ token: string; user: SessionUser }> {
	const sessionUser = await getSessionUser(db, request);
	if (!sessionUser) throw new AppError(401, "登录状态已过期，请重新登录。");

	const currentPassword =
		typeof input.currentPassword === "string" ? input.currentPassword : "";
	if (!currentPassword) throw new AppError(400, "请输入当前密码以确认身份。");
	if (currentPassword.length > 128) throw new AppError(400, "当前密码格式不正确。");

	const row = await db
		.prepare("SELECT id, username, password_hash FROM users WHERE id = ?")
		.bind(sessionUser.id)
		.first<{ id: number; username: string; password_hash: string }>();
	if (!row) throw new AppError(401, "账号不存在，请重新登录。");

	const currentMatches = await verifyPassword(currentPassword, row.password_hash);
	if (!currentMatches) throw new AppError(403, "当前密码不正确，请再检查一下。");

	const username = validateUsername(input.username === undefined ? row.username : input.username);
	const rawNewPassword = typeof input.newPassword === "string" ? input.newPassword : "";
	let newPasswordHash: string | null = null;
	if (rawNewPassword.length > 0) {
		const validPassword = validatePassword(rawNewPassword);
		if (validPassword === currentPassword) {
			throw new AppError(400, "新密码不能与当前密码相同。");
		}
		newPasswordHash = await hashPassword(validPassword);
	}

	const usernameChanged = username !== row.username;
	if (!usernameChanged && !newPasswordHash) {
		throw new AppError(400, "账号和密码都没有修改。");
	}

	try {
		await db
			.prepare("UPDATE users SET username = ?, password_hash = ? WHERE id = ?")
			.bind(username, newPasswordHash ?? row.password_hash, row.id)
			.run();
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new AppError(409, "这个账号已经被别人用了，换一个试试吧。");
		}
		throw error;
	}

	// Revoke every existing session (other devices are signed out), then issue
	// a fresh session for this device so the owner stays logged in.
	await db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(row.id).run();
	const token = await createSession(db, Number(row.id));
	return { token, user: { id: Number(row.id), username } };
}

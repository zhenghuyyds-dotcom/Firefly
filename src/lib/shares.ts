import { rowToEntry, type Entry } from "./entries";
import { AppError } from "./http";

export const SHARE_TOKEN_PATTERN = /^[a-f0-9]{32}$/;

export type EntryShare = {
	token: string;
	created_at: string;
	updated_at: string;
};

export function isShareToken(value: unknown): value is string {
	return typeof value === "string" && SHARE_TOKEN_PATTERN.test(value);
}

export function generateShareToken(): string {
	const bytes = new Uint8Array(16);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function sharePath(token: string): string {
	return `/share/${token}`;
}

export function shareUrl(token: string, origin: string): string {
	return `${origin.replace(/\/+$/, "")}${sharePath(token)}`;
}

export function sharedMediaPath(token: string, id: string): string {
	return `/api/share/${token}/media/${id}`;
}

export function sharedAttachmentPath(token: string, id: string): string {
	return `/api/share/${token}/attachments/${id}`;
}

/** Returns the active share for a diary, but only when it belongs to the user. */
export async function getEntryShare(
	db: D1Database,
	userId: number,
	entryPublicId: string,
): Promise<EntryShare | null> {
	return db
		.prepare(
			`SELECT s.token, s.created_at, s.updated_at
       FROM entry_shares s
       JOIN entries e ON e.id = s.entry_id
       WHERE e.public_id = ? AND e.user_id = ?`,
		)
		.bind(entryPublicId, userId)
		.first<EntryShare>();
}

/**
 * Creates a share link for an owned diary (or returns the existing one).
 * Passing rotate=true replaces the token and therefore revokes the old link.
 */
export async function createEntryShare(
	db: D1Database,
	userId: number,
	entryPublicId: string,
	rotate = false,
): Promise<EntryShare> {
	const owned = await db
		.prepare("SELECT id FROM entries WHERE public_id = ? AND user_id = ?")
		.bind(entryPublicId, userId)
		.first<{ id: number | string }>();
	if (!owned) throw new AppError(404, "没有找到这篇日记。");
	const entryId = Number(owned.id);

	if (!rotate) {
		const existing = await getEntryShare(db, userId, entryPublicId);
		if (existing) return existing;
	}

	let lastError: unknown = null;
	for (let attempt = 0; attempt < 4; attempt++) {
		const token = generateShareToken();
		const now = new Date().toISOString();
		try {
			if (rotate) {
				await db
					.prepare(
						`INSERT INTO entry_shares (entry_id, token, created_at, updated_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(entry_id) DO UPDATE SET
               token = excluded.token,
               updated_at = excluded.updated_at`,
					)
					.bind(entryId, token, now, now)
					.run();
			} else {
				const result = await db
					.prepare(
						`INSERT OR IGNORE INTO entry_shares (entry_id, token, created_at, updated_at)
             VALUES (?, ?, ?, ?)`,
					)
					.bind(entryId, token, now, now)
					.run();
				if (Number(result.meta.changes ?? 0) === 0) {
					const raced = await getEntryShare(db, userId, entryPublicId);
					if (raced) return raced;
					continue;
				}
			}
			const share = await getEntryShare(db, userId, entryPublicId);
			if (share) return share;
		} catch (error) {
			lastError = error;
		}
	}
	throw lastError ?? new AppError(500, "分享链接生成失败，请重试。");
}

/** Removes the active share for an owned diary. Returns true when a link existed. */
export async function deleteEntryShare(
	db: D1Database,
	userId: number,
	entryPublicId: string,
): Promise<boolean> {
	const result = await db
		.prepare(
			`DELETE FROM entry_shares
       WHERE entry_id IN (SELECT id FROM entries WHERE public_id = ? AND user_id = ?)`,
		)
		.bind(entryPublicId, userId)
		.run();
	return Number(result.meta.changes ?? 0) > 0;
}

/** Resolves a share token to its diary without requiring a login. */
export async function getSharedEntry(db: D1Database, token: string): Promise<Entry | null> {
	if (!isShareToken(token)) return null;
	const row = await db
		.prepare(
			`SELECT e.*, u.username AS author_name
       FROM entry_shares s
       JOIN entries e ON e.id = s.entry_id
       LEFT JOIN users u ON u.id = e.user_id
       WHERE s.token = ?`,
		)
		.bind(token)
		.first<Parameters<typeof rowToEntry>[0]>();
	return row ? rowToEntry(row) : null;
}

/**
 * Points media and attachment URLs inside a shared diary at token-scoped
 * endpoints. Those endpoints re-check that the file belongs to this diary.
 */
export function rewriteSharedContentUrls(html: string, token: string): string {
	if (!isShareToken(token)) return "";
	return html
		.replace(/\/api\/media\/([a-f0-9]{24})/g, (_match, id: string) => sharedMediaPath(token, id))
		.replace(/\/api\/attachments\/([a-f0-9]{24})/g, (_match, id: string) =>
			sharedAttachmentPath(token, id),
		);
}

import { AppError } from "./http";

export const MAX_MEDIA_BYTES = 8 * 1024 * 1024;
export const MEDIA_ID_PATTERN = /^[a-f0-9]{24}$/;
const MEDIA_URL_PATTERN = /\/api\/media\/([a-f0-9]{24})/g;

export type MediaRow = {
	id: string;
	user_id: number;
	object_key: string;
	content_type: string;
	size: number;
	original_name: string;
	created_at: string;
};

type MediaTypeInfo = {
	contentType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
	ext: string;
};

type MediaRowInput = Omit<MediaRow, "user_id" | "size"> & {
	user_id: number | string;
	size: number | string;
};

function matches(bytes: Uint8Array, signature: number[], offset = 0): boolean {
	if (bytes.length < offset + signature.length) return false;
	return signature.every((value, index) => bytes[offset + index] === value);
}

export function detectImageType(bytes: Uint8Array): MediaTypeInfo | null {
	if (matches(bytes, [0xff, 0xd8, 0xff])) return { contentType: "image/jpeg", ext: "jpg" };
	if (matches(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
		return { contentType: "image/png", ext: "png" };
	}
	if (
		matches(bytes, [0x52, 0x49, 0x46, 0x46]) &&
		matches(bytes, [0x57, 0x45, 0x42, 0x50], 8)
	) {
		return { contentType: "image/webp", ext: "webp" };
	}
	if (
		matches(bytes, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) ||
		matches(bytes, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
	) {
		return { contentType: "image/gif", ext: "gif" };
	}
	return null;
}

function randomMediaId(): string {
	const bytes = new Uint8Array(12);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}

function rowToMedia(row: MediaRowInput): MediaRow {
	return {
		id: row.id,
		user_id: Number(row.user_id),
		object_key: row.object_key,
		content_type: row.content_type,
		size: Number(row.size),
		original_name: row.original_name,
		created_at: row.created_at,
	};
}

export function mediaUrl(id: string): string {
	return `/api/media/${id}`;
}

export async function uploadMedia(
	db: D1Database,
	bucket: MediaBucket | undefined,
	userId: number,
	file: File,
): Promise<{ media: MediaRow; url: string }> {
	if (!bucket) throw new AppError(503, "图片存储暂未配置，请稍后再试。");
	if (!file || file.size === 0) throw new AppError(400, "请选择要上传的图片。");
	if (file.size > MAX_MEDIA_BYTES) throw new AppError(413, "图片不能超过 8MB。");
	const bytes = new Uint8Array(await file.arrayBuffer());
	const type = detectImageType(bytes);
	if (!type) throw new AppError(415, "仅支持 JPG、PNG、WebP、GIF 格式的图片。");
	const id = randomMediaId();
	const objectKey = `u/${userId}/${id}.${type.ext}`;
	const now = new Date().toISOString();
	const originalName = (file.name || `image.${type.ext}`).slice(0, 120);
	try {
		await bucket.put(objectKey, bytes, {
			httpMetadata: {
				contentType: type.contentType,
				cacheControl: "private, max-age=31536000, immutable",
			},
			customMetadata: { userId: String(userId) },
		});
		await db
			.prepare(
				`INSERT INTO media (id, user_id, object_key, content_type, size, original_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
			)
			.bind(id, userId, objectKey, type.contentType, bytes.byteLength, originalName, now)
			.run();
	} catch (error) {
		await bucket.delete(objectKey).catch(() => undefined);
		console.error("Media upload failed:", error);
		throw new AppError(500, "图片保存失败，请稍后再试。");
	}
	return {
		media: {
			id,
			user_id: userId,
			object_key: objectKey,
			content_type: type.contentType,
			size: bytes.byteLength,
			original_name: originalName,
			created_at: now,
		},
		url: mediaUrl(id),
	};
}

export async function getOwnedMedia(
	db: D1Database,
	userId: number,
	id: string,
): Promise<MediaRow | null> {
	if (!MEDIA_ID_PATTERN.test(id)) return null;
	const row = await db
		.prepare(
			`SELECT id, user_id, object_key, content_type, size, original_name, created_at
       FROM media WHERE id = ? AND user_id = ?`,
		)
		.bind(id, userId)
		.first<MediaRowInput>();
	return row ? rowToMedia(row) : null;
}

export function extractMediaIds(content: string): string[] {
	const ids = new Set<string>();
	MEDIA_URL_PATTERN.lastIndex = 0;
	let match: RegExpExecArray | null = MEDIA_URL_PATTERN.exec(content);
	while (match) {
		ids.add(match[1]);
		match = MEDIA_URL_PATTERN.exec(content);
	}
	return Array.from(ids);
}

async function deleteMediaByIds(
	db: D1Database,
	bucket: MediaBucket | undefined,
	userId: number,
	ids: string[],
): Promise<void> {
	if (!ids.length) return;
	const placeholders = ids.map(() => "?").join(", ");
	const rows = await db
		.prepare(`SELECT id, object_key FROM media WHERE user_id = ? AND id IN (${placeholders})`)
		.bind(userId, ...ids)
		.all<{ id: string; object_key: string }>();
	const found = rows.results ?? [];
	if (!found.length) return;
	if (bucket) {
		for (const row of found) {
			try {
				await bucket.delete(row.object_key);
			} catch (error) {
				console.error("Media object delete failed:", error);
				return;
			}
		}
	}
	await db
		.prepare(`DELETE FROM media WHERE user_id = ? AND id IN (${placeholders})`)
		.bind(userId, ...ids)
		.run();
}

/**
 * Removes media that dropped out of an entry's content, unless another saved
 * entry of the same user still references it.
 */
export async function cleanupRemovedMedia(
	db: D1Database,
	bucket: MediaBucket | undefined,
	userId: number,
	oldContent: string,
	newContent: string,
): Promise<void> {
	const before = extractMediaIds(oldContent);
	if (!before.length) return;
	const after = new Set(extractMediaIds(newContent));
	const candidates = before.filter((id) => !after.has(id));
	if (!candidates.length) return;
	const remaining = await db
		.prepare("SELECT content FROM entries WHERE user_id = ?")
		.bind(userId)
		.all<{ content: string }>();
	const referenced = new Set<string>();
	for (const row of remaining.results ?? []) {
		for (const id of extractMediaIds(row.content ?? "")) referenced.add(id);
	}
	const toDelete = candidates.filter((id) => !referenced.has(id));
	if (toDelete.length) await deleteMediaByIds(db, bucket, userId, toDelete);
}

/**
 * Deletes one image owned by the user. If a saved entry still references the
 * image, the object is kept until that entry is saved without it.
 */
export async function deleteOwnedMedia(
	db: D1Database,
	bucket: MediaBucket | undefined,
	userId: number,
	id: string,
): Promise<boolean> {
	const media = await getOwnedMedia(db, userId, id);
	if (!media) return false;
	const ref = await db
		.prepare("SELECT 1 AS found FROM entries WHERE user_id = ? AND content LIKE ? LIMIT 1")
		.bind(userId, `%${mediaUrl(id)}%`)
		.first<{ found: number }>();
	if (ref) return true;
	if (bucket) {
		try {
			await bucket.delete(media.object_key);
		} catch (error) {
			console.error("Media object delete failed:", error);
			throw new AppError(500, "移除图片失败，请稍后再试。");
		}
	}
	await db.prepare("DELETE FROM media WHERE id = ? AND user_id = ?").bind(id, userId).run();
	return true;
}

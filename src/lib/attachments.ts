import { AppError } from "./http";

export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
export const ATTACHMENT_CHUNK_BYTES = 512 * 1024;
export const ATTACHMENT_ID_PATTERN = /^[a-f0-9]{24}$/;
const ATTACHMENT_REFERENCE_PATTERN =
	/(?:\/api\/attachments\/([a-f0-9]{24})|data-attachment-id\s*=\s*["']?([a-f0-9]{24}))/gi;

export type AttachmentRow = {
	id: string;
	user_id: number;
	content_type: string;
	size: number;
	original_name: string;
	created_at: string;
};

type AttachmentRowInput = Omit<AttachmentRow, "user_id" | "size"> & {
	user_id: number | string;
	size: number | string;
};

type AttachmentChunkRow = {
	chunk_index: number | string;
	data: unknown;
};

function randomAttachmentId(): string {
	const bytes = new Uint8Array(12);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}

function rowToAttachment(row: AttachmentRowInput): AttachmentRow {
	return {
		id: row.id,
		user_id: Number(row.user_id),
		content_type: row.content_type,
		size: Number(row.size),
		original_name: row.original_name,
		created_at: row.created_at,
	};
}

export function attachmentUrl(id: string): string {
	return `/api/attachments/${id}`;
}

/** Keep display/download names on one line and never let them act as paths. */
export function sanitizeAttachmentName(raw: string): string {
	const cleaned = String(raw ?? "")
		.replace(/[\u0000-\u001f\u007f]/g, "")
		.replace(/[\\/]+/g, "_")
		.replace(/\s+/g, " ")
		.trim();
	return (cleaned || "attachment").slice(0, 180);
}

export function contentDispositionHeader(name: string): string {
	const safeName = sanitizeAttachmentName(name);
	const extension = /\.([A-Za-z0-9]{1,8})$/.exec(safeName)?.[0]?.toLowerCase() ?? "";
	const encoded = encodeURIComponent(safeName).replace(
		/['()*]/g,
		(character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
	);
	return `attachment; filename="attachment${extension}"; filename*=UTF-8''${encoded}`;
}

function chunkToBytes(value: unknown): Uint8Array {
	if (value instanceof Uint8Array) return value;
	if (value instanceof ArrayBuffer) return new Uint8Array(value);
	if (ArrayBuffer.isView(value)) {
		return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
	}
	if (Array.isArray(value)) return Uint8Array.from(value as number[]);
	if (typeof value === "string") {
		return Uint8Array.from(value, (char) => char.charCodeAt(0) & 0xff);
	}
	return new Uint8Array(0);
}

/**
 * Diary attachments are stored in D1 in 512 KB chunks, just like images.
 * Every file is served back as an opaque download, never rendered inline.
 */
export async function uploadAttachment(
	db: D1Database,
	userId: number,
	file: File,
): Promise<{ attachment: AttachmentRow; url: string }> {
	if (!file || file.size === 0) throw new AppError(400, "请选择要上传的附件。");
	if (file.size > MAX_ATTACHMENT_BYTES) throw new AppError(413, "附件不能超过 20MB。");
	const bytes = new Uint8Array(await file.arrayBuffer());
	const id = randomAttachmentId();
	const now = new Date().toISOString();
	const originalName = sanitizeAttachmentName(file.name || "attachment");
	const chunks: ArrayBuffer[] = [];
	for (let offset = 0; offset < bytes.byteLength; offset += ATTACHMENT_CHUNK_BYTES) {
		const slice = bytes.slice(offset, Math.min(offset + ATTACHMENT_CHUNK_BYTES, bytes.byteLength));
		chunks.push(slice.buffer);
	}
	const statements = [
		db
			.prepare(
				`INSERT INTO attachments (id, user_id, content_type, size, original_name, created_at)
         VALUES (?, ?, 'application/octet-stream', ?, ?, ?)`,
			)
			.bind(id, userId, bytes.byteLength, originalName, now),
		...chunks.map((chunk, index) =>
			db
				.prepare("INSERT INTO attachment_blobs (attachment_id, chunk_index, data) VALUES (?, ?, ?)")
				.bind(id, index, chunk),
		),
	];
	try {
		await db.batch(statements);
	} catch (error) {
		await db
			.prepare("DELETE FROM attachment_blobs WHERE attachment_id = ?")
			.bind(id)
			.run()
			.catch(() => undefined);
		await db
			.prepare("DELETE FROM attachments WHERE id = ?")
			.bind(id)
			.run()
			.catch(() => undefined);
		console.error("Attachment upload failed:", error);
		throw new AppError(500, "附件保存失败，请稍后再试。");
	}
	return {
		attachment: {
			id,
			user_id: userId,
			content_type: "application/octet-stream",
			size: bytes.byteLength,
			original_name: originalName,
			created_at: now,
		},
		url: attachmentUrl(id),
	};
}

export async function getOwnedAttachment(
	db: D1Database,
	userId: number,
	id: string,
): Promise<AttachmentRow | null> {
	if (!ATTACHMENT_ID_PATTERN.test(id)) return null;
	const row = await db
		.prepare(
			`SELECT id, user_id, content_type, size, original_name, created_at
       FROM attachments WHERE id = ? AND user_id = ?`,
		)
		.bind(id, userId)
		.first<AttachmentRowInput>();
	return row ? rowToAttachment(row) : null;
}

export async function readAttachmentBytes(
	db: D1Database,
	attachment: AttachmentRow,
): Promise<Uint8Array> {
	const rows = await db
		.prepare(
			"SELECT chunk_index, data FROM attachment_blobs WHERE attachment_id = ? ORDER BY chunk_index",
		)
		.bind(attachment.id)
		.all<AttachmentChunkRow>();
	const parts = (rows.results ?? []).map((row) => chunkToBytes(row.data));
	const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
	if (total !== attachment.size) {
		console.error("Attachment chunks missing or corrupt:", attachment.id, total, attachment.size);
		throw new AppError(500, "附件读取失败，请稍后再试。");
	}
	const output = new Uint8Array(total);
	let offset = 0;
	for (const part of parts) {
		output.set(part, offset);
		offset += part.byteLength;
	}
	return output;
}

export function extractAttachmentIds(content: string): string[] {
	const ids = new Set<string>();
	const pattern = new RegExp(ATTACHMENT_REFERENCE_PATTERN.source, "gi");
	let match: RegExpExecArray | null = null;
	while ((match = pattern.exec(content)) !== null) {
		const id = (match[1] || match[2] || "").toLowerCase();
		if (id) ids.add(id);
	}
	return Array.from(ids);
}

async function deleteAttachmentByIds(
	db: D1Database,
	userId: number,
	ids: string[],
): Promise<void> {
	if (!ids.length) return;
	const placeholders = ids.map(() => "?").join(", ");
	const rows = await db
		.prepare(`SELECT id FROM attachments WHERE user_id = ? AND id IN (${placeholders})`)
		.bind(userId, ...ids)
		.all<{ id: string }>();
	const owned = (rows.results ?? []).map((row) => row.id);
	if (!owned.length) return;
	const ownedPlaceholders = owned.map(() => "?").join(", ");
	await db.batch([
		db
			.prepare(`DELETE FROM attachment_blobs WHERE attachment_id IN (${ownedPlaceholders})`)
			.bind(...owned),
		db
			.prepare(`DELETE FROM attachments WHERE user_id = ? AND id IN (${ownedPlaceholders})`)
			.bind(userId, ...owned),
	]);
}

/** Remove attachment blobs that no longer appear in any saved entry of the user. */
export async function cleanupRemovedAttachments(
	db: D1Database,
	userId: number,
	oldContent: string,
	newContent: string,
): Promise<void> {
	const before = extractAttachmentIds(oldContent);
	if (!before.length) return;
	const after = new Set(extractAttachmentIds(newContent));
	const candidates = before.filter((id) => !after.has(id));
	if (!candidates.length) return;
	const remaining = await db
		.prepare("SELECT content FROM entries WHERE user_id = ?")
		.bind(userId)
		.all<{ content: string }>();
	const referenced = new Set<string>();
	for (const row of remaining.results ?? []) {
		for (const id of extractAttachmentIds(row.content ?? "")) referenced.add(id);
	}
	const toDelete = candidates.filter((id) => !referenced.has(id));
	if (toDelete.length) await deleteAttachmentByIds(db, userId, toDelete);
}

/**
 * Deletes one attachment owned by the user when no saved entry references it.
 * Referenced attachments are removed by cleanupRemovedAttachments on save.
 */
export async function deleteOwnedAttachment(
	db: D1Database,
	userId: number,
	id: string,
): Promise<boolean> {
	const attachment = await getOwnedAttachment(db, userId, id);
	if (!attachment) return false;
	const rows = await db
		.prepare("SELECT content FROM entries WHERE user_id = ?")
		.bind(userId)
		.all<{ content: string }>();
	const referenced = (rows.results ?? []).some((row) =>
		extractAttachmentIds(row.content ?? "").includes(id),
	);
	if (referenced) return true;
	await db.batch([
		db.prepare("DELETE FROM attachment_blobs WHERE attachment_id = ?").bind(id),
		db.prepare("DELETE FROM attachments WHERE id = ? AND user_id = ?").bind(id, userId),
	]);
	return true;
}

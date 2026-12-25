import type { APIRoute } from "astro";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";
import { errorResponse, jsonResponse } from "@/lib/http";

const FILE_NAME = "venera/final.venera";
const ORIGINAL_NAME = "venera-final.venera";
const OWNER_USER_ID = 1;
const MAX_FILE_BYTES = 1_000_000;
const CHUNK_BYTES = 256 * 1024;

// One-time upload guard. Only the SHA-256 hash of the random upload token is
// stored here; the temporary POST handler is removed after the upload.
const UPLOAD_TOKEN_SHA256 = "8c4fd7ef60377dc1672126f80809fc07f46e6dab859485aa4bf6d625e9c110eb";
const UPLOADED_SETTING_KEY = "private_venera_uploaded_v1";

type PrivateFileMeta = {
	size: number;
	content_type: string;
	original_name: string;
};

type PrivateFileChunk = {
	chunk_index: number;
	data: unknown;
};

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

async function sha256Hex(value: string | Uint8Array): Promise<string> {
	const data = typeof value === "string" ? new TextEncoder().encode(value) : value;
	const digest = await crypto.subtle.digest("SHA-256", data as BufferSource);
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let index = 0; index < a.length; index++) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
	return diff === 0;
}

function notFound(): Response {
	return new Response("Not Found", {
		status: 404,
		headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
	});
}

export const GET: APIRoute = async ({ request }) => {
	try {
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const user = await getSessionUser(DB, request);
		if (!user || Number(user.id) !== OWNER_USER_ID) return notFound();

		const meta = await DB
			.prepare("SELECT size, content_type, original_name FROM private_files WHERE name = ?")
			.bind(FILE_NAME)
			.first<PrivateFileMeta>();
		if (!meta) return notFound();

		const rows = await DB
			.prepare("SELECT chunk_index, data FROM private_file_blobs WHERE file_name = ? ORDER BY chunk_index")
			.bind(FILE_NAME)
			.all<PrivateFileChunk>();
		const parts = (rows.results ?? []).map((row) => chunkToBytes(row.data));
		const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
		if (total === 0 || total !== Number(meta.size)) {
			console.error("Private file chunks missing or corrupt:", FILE_NAME, total, meta.size);
			return new Response("Internal Server Error", { status: 500, headers: { "cache-control": "no-store" } });
		}

		const output = new Uint8Array(total);
		let offset = 0;
		for (const part of parts) {
			output.set(part, offset);
			offset += part.byteLength;
		}

		return new Response(output.buffer as ArrayBuffer, {
			status: 200,
			headers: {
				"content-type": meta.content_type || "application/octet-stream",
				"content-length": String(total),
				"content-disposition": `attachment; filename="${ORIGINAL_NAME}"`,
				"cache-control": "private, no-store",
				"vary": "Cookie",
				"x-content-type-options": "nosniff",
			},
		});
	} catch (error) {
		return errorResponse(error, request);
	}
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const token = request.headers.get("x-upload-token") ?? "";
		const tokenHash = await sha256Hex(token);
		if (!constantTimeEqual(tokenHash, UPLOAD_TOKEN_SHA256)) return notFound();

		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);

		const alreadyUploaded = await DB
			.prepare("SELECT value FROM settings WHERE key = ?")
			.bind(UPLOADED_SETTING_KEY)
			.first<{ value: string }>();
		if (alreadyUploaded) return new Response("Gone", { status: 410, headers: { "cache-control": "no-store" } });

		const contentLength = Number(request.headers.get("content-length") ?? "0");
		if (!Number.isFinite(contentLength) || contentLength <= 0) {
			return jsonResponse({ ok: false, error: "Missing Content-Length." }, 400);
		}
		if (contentLength > MAX_FILE_BYTES) {
			return jsonResponse({ ok: false, error: "File is too large." }, 413);
		}

		const bytes = new Uint8Array(await request.arrayBuffer());
		if (bytes.byteLength === 0 || bytes.byteLength !== contentLength || bytes.byteLength > MAX_FILE_BYTES) {
			return jsonResponse({ ok: false, error: "Invalid file size." }, 400);
		}

		const chunks: ArrayBuffer[] = [];
		for (let offset = 0; offset < bytes.byteLength; offset += CHUNK_BYTES) {
			const slice = bytes.slice(offset, Math.min(offset + CHUNK_BYTES, bytes.byteLength));
			chunks.push(slice.buffer);
		}

		const now = new Date().toISOString();
		await DB.batch([
			DB.prepare("DELETE FROM private_file_blobs WHERE file_name = ?").bind(FILE_NAME),
			DB.prepare(
				`INSERT INTO private_files (name, content_type, size, original_name, updated_at)
				 VALUES (?, ?, ?, ?, ?)
				 ON CONFLICT(name) DO UPDATE SET
				   content_type = excluded.content_type,
				   size = excluded.size,
				   original_name = excluded.original_name,
				   updated_at = excluded.updated_at`,
			).bind(FILE_NAME, "application/octet-stream", bytes.byteLength, ORIGINAL_NAME, now),
			...chunks.map((chunk, index) =>
				DB.prepare("INSERT INTO private_file_blobs (file_name, chunk_index, data) VALUES (?, ?, ?)").bind(
					FILE_NAME,
					index,
					chunk,
				),
			),
			DB.prepare(
				"INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
			).bind(UPLOADED_SETTING_KEY, now),
		]);

		return jsonResponse({
			ok: true,
			size: bytes.byteLength,
			chunks: chunks.length,
			sha256: await sha256Hex(bytes),
		});
	} catch (error) {
		return errorResponse(error, request);
	}
};

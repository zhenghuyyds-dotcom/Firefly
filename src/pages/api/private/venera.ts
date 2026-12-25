import type { APIRoute } from "astro";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";
import { errorResponse } from "@/lib/http";

const FILE_NAME = "venera/final.venera";
const ORIGINAL_NAME = "venera-final.venera";
const OWNER_USER_ID = 1;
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

import type { APIRoute } from "astro";
import {
	extractMediaIds,
	getOwnedMedia,
	MEDIA_ID_PATTERN,
	readMediaBytes,
} from "@/lib/media";
import { getSharedEntry, isShareToken } from "@/lib/shares";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";

const NOT_FOUND_HEADERS = {
	"content-type": "application/json; charset=utf-8",
	"cache-control": "no-store",
};

function notFound(): Response {
	return new Response(JSON.stringify({ ok: false, error: "分享链接已失效，或图片不存在。" }), {
		status: 404,
		headers: NOT_FOUND_HEADERS,
	});
}

export const GET: APIRoute = async ({ request, params }) => {
	try {
		const token = params.token ?? "";
		const id = params.id ?? "";
		if (!isShareToken(token) || !MEDIA_ID_PATTERN.test(id)) return notFound();
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const entry = await getSharedEntry(DB, token);
		if (!entry || !entry.user_id) return notFound();
		if (!extractMediaIds(entry.content).includes(id)) return notFound();
		const media = await getOwnedMedia(DB, entry.user_id, id);
		if (!media) return notFound();
		const etag = `"shared-${media.id}-${media.size}"`;
		if (request.headers.get("if-none-match") === etag) {
			return new Response(null, {
				status: 304,
				headers: { etag, "cache-control": "private, no-store" },
			});
		}
		const bytes = await readMediaBytes(DB, media);
		const headers = new Headers({
			"content-type": media.content_type,
			"content-length": String(bytes.byteLength),
			"cache-control": "private, no-store",
			"x-content-type-options": "nosniff",
			"content-disposition": "inline",
			"referrer-policy": "no-referrer",
			etag,
		});
		return new Response(bytes.buffer as ArrayBuffer, { status: 200, headers });
	} catch (error) {
		console.error("Shared media fetch failed:", error);
		return notFound();
	}
};

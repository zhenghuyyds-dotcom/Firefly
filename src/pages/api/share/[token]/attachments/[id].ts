import type { APIRoute } from "astro";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";
import {
	ATTACHMENT_ID_PATTERN,
	contentDispositionHeader,
	extractAttachmentIds,
	getOwnedAttachment,
	readAttachmentBytes,
} from "@/lib/attachments";
import { getSharedEntry, isShareToken } from "@/lib/shares";

function notFound(): Response {
	return new Response(JSON.stringify({ ok: false, error: "分享链接已失效，或附件不存在。" }), {
		status: 404,
		headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
	});
}

export const GET: APIRoute = async ({ request, params }) => {
	try {
		const token = params.token ?? "";
		const id = params.id ?? "";
		if (!isShareToken(token) || !ATTACHMENT_ID_PATTERN.test(id)) return notFound();
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const entry = await getSharedEntry(DB, token);
		if (!entry || !entry.user_id) return notFound();
		if (!extractAttachmentIds(entry.content).includes(id)) return notFound();
		const attachment = await getOwnedAttachment(DB, entry.user_id, id);
		if (!attachment) return notFound();
		const etag = `"shared-${attachment.id}-${attachment.size}"`;
		if (request.headers.get("if-none-match") === etag) {
			return new Response(null, {
				status: 304,
				headers: { etag, "cache-control": "private, no-store" },
			});
		}
		const bytes = await readAttachmentBytes(DB, attachment);
		const headers = new Headers({
			"content-type": "application/octet-stream",
			"content-length": String(bytes.byteLength),
			"cache-control": "private, no-store",
			"x-content-type-options": "nosniff",
			"content-disposition": contentDispositionHeader(attachment.original_name),
			"referrer-policy": "no-referrer",
			etag,
		});
		return new Response(bytes.buffer as ArrayBuffer, { status: 200, headers });
	} catch (error) {
		console.error("Shared attachment fetch failed:", error);
		return notFound();
	}
};

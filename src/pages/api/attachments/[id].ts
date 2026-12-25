import type { APIRoute } from "astro";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";
import { AppError, assertSameOrigin, errorResponse, jsonResponse } from "@/lib/http";
import {
	ATTACHMENT_ID_PATTERN,
	contentDispositionHeader,
	deleteOwnedAttachment,
	getOwnedAttachment,
	readAttachmentBytes,
} from "@/lib/attachments";

function requireId(raw: string | undefined): string {
	if (!raw || !ATTACHMENT_ID_PATTERN.test(raw)) throw new AppError(404, "没有找到这个附件。");
	return raw;
}

function notFoundResponse(): Response {
	return new Response(JSON.stringify({ ok: false, error: "没有找到这个附件。" }), {
		status: 404,
		headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
	});
}

export const GET: APIRoute = async ({ request, params }) => {
	try {
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const user = await getSessionUser(DB, request);
		if (!user) throw new AppError(401, "登录状态已过期，请重新登录后再查看。");
		const id = requireId(params.id);
		const attachment = await getOwnedAttachment(DB, user.id, id);
		if (!attachment) return notFoundResponse();
		const etag = `"${attachment.id}-${attachment.size}"`;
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
			etag,
		});
		return new Response(bytes.buffer as ArrayBuffer, { status: 200, headers });
	} catch (error) {
		if (error instanceof AppError && error.status === 404) return notFoundResponse();
		return errorResponse(error, request);
	}
};

export const DELETE: APIRoute = async ({ request, url, params }) => {
	try {
		assertSameOrigin(request, url);
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const user = await getSessionUser(DB, request);
		if (!user) throw new AppError(401, "登录状态已过期，请重新登录后再试。");
		const id = requireId(params.id);
		const deleted = await deleteOwnedAttachment(DB, user.id, id);
		if (!deleted) return notFoundResponse();
		return jsonResponse({ ok: true });
	} catch (error) {
		if (error instanceof AppError && error.status === 404) return notFoundResponse();
		return errorResponse(error, request);
	}
};

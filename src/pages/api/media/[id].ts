import type { APIRoute } from "astro";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";
import { AppError, assertSameOrigin, errorResponse, jsonResponse } from "@/lib/http";
import {
	deleteOwnedMedia,
	getOwnedMedia,
	MEDIA_ID_PATTERN,
	readMediaBytes,
} from "@/lib/media";

function requireId(raw: string | undefined): string {
	if (!raw || !MEDIA_ID_PATTERN.test(raw)) throw new AppError(404, "没有找到这张图片。");
	return raw;
}

export const GET: APIRoute = async ({ request, params }) => {
	try {
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const user = await getSessionUser(DB, request);
		if (!user) throw new AppError(401, "登录状态已过期，请重新登录后再查看。");
		const id = requireId(params.id);
		const media = await getOwnedMedia(DB, user.id, id);
		if (!media) throw new AppError(404, "没有找到这张图片。");
		const etag = `"${media.id}-${media.size}"`;
		if (request.headers.get("if-none-match") === etag) {
			return new Response(null, {
				status: 304,
				headers: { etag, "cache-control": "private, max-age=31536000, immutable" },
			});
		}
		const bytes = await readMediaBytes(DB, media);
		const headers = new Headers({
			"content-type": media.content_type,
			"content-length": String(bytes.byteLength),
			"cache-control": "private, max-age=31536000, immutable",
			"x-content-type-options": "nosniff",
			"content-disposition": "inline",
			etag,
		});
		return new Response(bytes.buffer as ArrayBuffer, { status: 200, headers });
	} catch (error) {
		if (error instanceof AppError) {
			if (error.status === 404) {
				return new Response(JSON.stringify({ ok: false, error: error.message }), {
					status: 404,
					headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
				});
			}
			return errorResponse(error, request);
		}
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
		const deleted = await deleteOwnedMedia(DB, user.id, id);
		if (!deleted) throw new AppError(404, "没有找到这张图片。");
		return jsonResponse({ ok: true });
	} catch (error) {
		return errorResponse(error, request);
	}
};

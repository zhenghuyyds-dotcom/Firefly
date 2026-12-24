import type { APIRoute } from "astro";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";
import { AppError, assertSameOrigin, errorResponse, jsonResponse } from "@/lib/http";
import { MAX_MEDIA_BYTES, uploadMedia } from "@/lib/media";

export const POST: APIRoute = async ({ request, url }) => {
	try {
		assertSameOrigin(request, url);
		const contentLength = Number(request.headers.get("content-length") ?? "0");
		if (Number.isFinite(contentLength) && contentLength > MAX_MEDIA_BYTES + 64 * 1024) {
			throw new AppError(413, "图片不能超过 8MB。");
		}
		const { DB, MEDIA } = getRuntimeEnv();
		await ensureSchema(DB);
		const user = await getSessionUser(DB, request);
		if (!user) throw new AppError(401, "登录状态已过期，请重新登录后再上传。");
		let form: FormData;
		try {
			form = await request.formData();
		} catch {
			throw new AppError(400, "请求格式不正确。");
		}
		const files = form.getAll("file").filter((value): value is File => value instanceof File);
		if (files.length === 0) throw new AppError(400, "请选择要上传的图片。");
		if (files.length > 1) throw new AppError(400, "一次只能上传一张图片。");
		const { media, url: mediaSrc } = await uploadMedia(DB, MEDIA, user.id, files[0]);
		return jsonResponse(
			{
				ok: true,
				image: {
					id: media.id,
					url: mediaSrc,
					content_type: media.content_type,
					size: media.size,
					name: media.original_name,
				},
			},
			201,
		);
	} catch (error) {
		return errorResponse(error, request);
	}
};

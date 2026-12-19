import type { APIRoute } from "astro";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";
import { AppError, assertSameOrigin, errorResponse, jsonResponse, readJsonBody } from "@/lib/http";
import { renderMarkdown } from "@/lib/markdown";
import { normalizeStyleRules, type RawStylePayload } from "@/lib/style-rules";

export const POST: APIRoute = async ({ request, url }) => {
	try {
		assertSameOrigin(request, url);
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const user = await getSessionUser(DB, request);
		if (!user) throw new AppError(401, "登录状态已过期，请重新登录后再继续编辑。");
		const body = await readJsonBody(request);
		if (typeof body.content !== "string") throw new AppError(400, "日记内容格式不正确。");
		if (body.content.length > 100_000)
			throw new AppError(413, "日记内容太长了，最多 100000 个字。");
		const style =
			body.style && typeof body.style === "object" && !Array.isArray(body.style)
				? normalizeStyleRules(body.style as RawStylePayload)
				: normalizeStyleRules(undefined);
		const html = renderMarkdown(body.content, style);
		return jsonResponse({ ok: true, html });
	} catch (error) {
		return errorResponse(error, request);
	}
};

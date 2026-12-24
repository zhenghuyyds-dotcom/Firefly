import type { APIRoute } from "astro";
import { getSessionUser, setDefaultPaperColor } from "@/lib/auth";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";
import { AppError, assertSameOrigin, errorResponse, jsonResponse, readJsonBody } from "@/lib/http";
import { DEFAULT_PAPER_COLOR, normalizeHexColor } from "@/lib/palette";

export const POST: APIRoute = async ({ request, url }) => {
	try {
		assertSameOrigin(request, url);
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const user = await getSessionUser(DB, request);
		if (!user) throw new AppError(401, "登录状态已过期，请重新登录后再保存。");
		const body = await readJsonBody(request);
		const raw = body.paper_color;
		let color = DEFAULT_PAPER_COLOR;
		if (raw !== null && raw !== undefined && raw !== "") {
			const normalized = normalizeHexColor(raw);
			if (!normalized) throw new AppError(400, "纸张颜色格式不正确。");
			color = normalized;
		}
		const saved = await setDefaultPaperColor(DB, user.id, color);
		return jsonResponse({ ok: true, default_paper_color: saved });
	} catch (error) {
		return errorResponse(error, request);
	}
};

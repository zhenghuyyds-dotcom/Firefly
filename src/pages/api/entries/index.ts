import type { APIRoute } from "astro";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";
import { createEntry } from "@/lib/entries";
import { AppError, assertSameOrigin, errorResponse, jsonResponse, readJsonBody } from "@/lib/http";

export const POST: APIRoute = async ({ request, url }) => {
	try {
		assertSameOrigin(request, url);
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const user = await getSessionUser(DB, request);
		if (!user) throw new AppError(401, "登录状态已过期，请重新登录后再保存。");
		const body = await readJsonBody(request);
		const entry = await createEntry(DB, user.id, body);
		return jsonResponse({ ok: true, entry }, 201);
	} catch (error) {
		return errorResponse(error, request);
	}
};

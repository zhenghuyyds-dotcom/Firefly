import type { APIRoute } from "astro";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";
import { createFolder, listUserFolders } from "@/lib/folders";
import { AppError, assertSameOrigin, errorResponse, jsonResponse, readJsonBody } from "@/lib/http";

export const GET: APIRoute = async ({ request }) => {
	try {
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const user = await getSessionUser(DB, request);
		if (!user) throw new AppError(401, "登录状态已过期，请重新登录。");
		const folders = await listUserFolders(DB, user.id);
		return jsonResponse({ ok: true, folders });
	} catch (error) {
		return errorResponse(error, request);
	}
};

export const POST: APIRoute = async ({ request, url }) => {
	try {
		assertSameOrigin(request, url);
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const user = await getSessionUser(DB, request);
		if (!user) throw new AppError(401, "登录状态已过期，请重新登录后再试。");
		const body = await readJsonBody(request);
		const folder = await createFolder(DB, user.id, body.name);
		return jsonResponse({ ok: true, folder }, 201);
	} catch (error) {
		return errorResponse(error, request);
	}
};

import type { APIRoute } from "astro";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";
import { deleteEntry, getEntryByPublicId, isValidPublicId, updateEntry } from "@/lib/entries";
import { AppError, assertSameOrigin, errorResponse, jsonResponse, readJsonBody } from "@/lib/http";

function requireId(raw: string | undefined): string {
	if (!raw || !isValidPublicId(raw)) throw new AppError(404, "没有找到这篇日记。");
	return raw;
}

export const PUT: APIRoute = async ({ request, url, params }) => {
	try {
		assertSameOrigin(request, url);
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const user = await getSessionUser(DB, request);
		if (!user) throw new AppError(401, "登录状态已过期，请重新登录后再保存。");
		const id = requireId(params.id);
		const body = await readJsonBody(request);
		const entry = await updateEntry(DB, id, body);
		return jsonResponse({ ok: true, entry });
	} catch (error) {
		return errorResponse(error);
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
		const existing = await getEntryByPublicId(DB, id, { includePrivate: true });
		if (!existing) throw new AppError(404, "没有找到这篇日记，可能已经删除了。");
		await deleteEntry(DB, id);
		return jsonResponse({ ok: true });
	} catch (error) {
		return errorResponse(error);
	}
};

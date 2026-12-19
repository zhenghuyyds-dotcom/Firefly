import type { APIRoute } from "astro";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";
import { deleteFolder, normalizeFolderId, renameFolder } from "@/lib/folders";
import { AppError, assertSameOrigin, errorResponse, jsonResponse, readJsonBody } from "@/lib/http";

function requireFolderId(raw: string | undefined): number {
	const id = normalizeFolderId(raw);
	if (id === null) throw new AppError(404, "没有找到这个文件夹。");
	return id;
}

const renameHandler: APIRoute = async ({ request, url, params }) => {
	try {
		assertSameOrigin(request, url);
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const user = await getSessionUser(DB, request);
		if (!user) throw new AppError(401, "登录状态已过期，请重新登录后再试。");
		const id = requireFolderId(params.id);
		const body = await readJsonBody(request);
		const folder = await renameFolder(DB, user.id, id, body.name);
		return jsonResponse({ ok: true, folder });
	} catch (error) {
		return errorResponse(error, request);
	}
};

export const PUT = renameHandler;
export const PATCH = renameHandler;

export const DELETE: APIRoute = async ({ request, url, params }) => {
	try {
		assertSameOrigin(request, url);
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const user = await getSessionUser(DB, request);
		if (!user) throw new AppError(401, "登录状态已过期，请重新登录后再试。");
		const id = requireFolderId(params.id);
		const deleted = await deleteFolder(DB, user.id, id);
		if (!deleted) throw new AppError(404, "没有找到这个文件夹，可能已被删除。");
		return jsonResponse({ ok: true });
	} catch (error) {
		return errorResponse(error, request);
	}
};

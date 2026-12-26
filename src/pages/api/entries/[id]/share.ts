import type { APIRoute } from "astro";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";
import { getOwnedEntry, isValidPublicId } from "@/lib/entries";
import { AppError, assertSameOrigin, errorResponse, jsonResponse, readJsonBody } from "@/lib/http";
import {
	createEntryShare,
	deleteEntryShare,
	getEntryShare,
	sharePath,
	shareUrl,
} from "@/lib/shares";

function requireId(raw: string | undefined): string {
	if (!raw || !isValidPublicId(raw)) throw new AppError(404, "没有找到这篇日记。");
	return raw;
}

function sharePayload(
	share: { token: string } | null,
	origin: string,
): { enabled: boolean; token: string | null; path: string | null; url: string | null } {
	if (!share) return { enabled: false, token: null, path: null, url: null };
	return {
		enabled: true,
		token: share.token,
		path: sharePath(share.token),
		url: shareUrl(share.token, origin),
	};
}

export const GET: APIRoute = async ({ request, url, params }) => {
	try {
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const user = await getSessionUser(DB, request);
		if (!user) throw new AppError(401, "登录状态已过期，请重新登录。");
		const id = requireId(params.id);
		const entry = await getOwnedEntry(DB, id, user.id);
		if (!entry) throw new AppError(404, "没有找到这篇日记。");
		const share = await getEntryShare(DB, user.id, id);
		return jsonResponse({ ok: true, ...sharePayload(share, url.origin) });
	} catch (error) {
		return errorResponse(error, request);
	}
};

export const POST: APIRoute = async ({ request, url, params }) => {
	try {
		assertSameOrigin(request, url);
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const user = await getSessionUser(DB, request);
		if (!user) throw new AppError(401, "登录状态已过期，请重新登录后再试。");
		const id = requireId(params.id);
		const entry = await getOwnedEntry(DB, id, user.id);
		if (!entry) throw new AppError(404, "没有找到这篇日记。");
		const body = await readJsonBody(request);
		const rotate = body.regenerate === true;
		const share = await createEntryShare(DB, user.id, id, rotate);
		return jsonResponse({ ok: true, ...sharePayload(share, url.origin) });
	} catch (error) {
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
		const entry = await getOwnedEntry(DB, id, user.id);
		if (!entry) throw new AppError(404, "没有找到这篇日记。");
		await deleteEntryShare(DB, user.id, id);
		return jsonResponse({ ok: true, ...sharePayload(null, url.origin) });
	} catch (error) {
		return errorResponse(error, request);
	}
};

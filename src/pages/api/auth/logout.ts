import type { APIRoute } from "astro";
import { destroySession, SESSION_COOKIE } from "@/lib/auth";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";
import { assertSameOrigin, errorResponse, jsonResponse } from "@/lib/http";

export const POST: APIRoute = async ({ request, url }) => {
	try {
		assertSameOrigin(request, url);
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		await destroySession(DB, request);
		const secure = url.protocol === "https:" ? "; Secure" : "";
		return jsonResponse({ ok: true }, 200, {
			"set-cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${secure}`,
		});
	} catch (error) {
		return errorResponse(error, request);
	}
};

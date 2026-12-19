import type { APIRoute } from "astro";
import { registerUser, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "@/lib/auth";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";
import { assertSameOrigin, errorResponse, jsonResponse, readJsonBody } from "@/lib/http";

export const POST: APIRoute = async ({ request, url }) => {
	try {
		assertSameOrigin(request, url);
		const { DB } = getRuntimeEnv();
		await ensureSchema(DB);
		const body = await readJsonBody(request);
		const result = await registerUser(DB, request, {
			username: body.username,
			password: body.password,
		});
		const secure = url.protocol === "https:" ? "; Secure" : "";
		return jsonResponse({ ok: true, user: result.user }, 201, {
			"set-cookie": `${SESSION_COOKIE}=${encodeURIComponent(result.token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SECONDS}${secure}`,
		});
	} catch (error) {
		return errorResponse(error, request);
	}
};

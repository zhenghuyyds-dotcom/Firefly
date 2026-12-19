import type { APIRoute } from "astro";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, setupOwner } from "@/lib/auth";
import { ensureSchema, getRuntimeEnv } from "@/lib/db";
import { assertSameOrigin, errorResponse, jsonResponse, readJsonBody } from "@/lib/http";

export const POST: APIRoute = async ({ request, url }) => {
	try {
		assertSameOrigin(request, url);
		const { DB, SETUP_CODE } = getRuntimeEnv();
		await ensureSchema(DB);
		const body = await readJsonBody(request);
		const result = await setupOwner(
			DB,
			{ username: body.username, password: body.password, setupCode: body.setupCode },
			SETUP_CODE,
		);
		const secure = url.protocol === "https:" ? "; Secure" : "";
		return jsonResponse({ ok: true, user: result.user }, 200, {
			"set-cookie": `${SESSION_COOKIE}=${encodeURIComponent(result.token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SECONDS}${secure}`,
		});
	} catch (error) {
		return errorResponse(error, request);
	}
};

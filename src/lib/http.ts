import { getLocaleFromRequest, translateApiError } from "./i18n";

export const MAX_JSON_BODY_BYTES = 400_000;
const GENERIC_ERROR_MESSAGE = "服务器开了个小差，请稍后再试。";
const KNOWN_INTERNAL_ERRORS = new Set(["用户表升级尚未完成，请稍后再试。"]);

export class AppError extends Error {
	status: number;
	constructor(status: number, message: string) {
		super(message);
		this.name = "AppError";
		this.status = status;
	}
}

export function jsonResponse(
	data: unknown,
	status = 200,
	extraHeaders: Record<string, string> = {},
): Response {
	const headers = new Headers({
		"content-type": "application/json; charset=utf-8",
		"cache-control": "no-store",
		...extraHeaders,
	});
	return new Response(JSON.stringify(data), { status, headers });
}

export function errorResponse(error: unknown, request?: Request): Response {
	const locale = request ? getLocaleFromRequest(request) : "zh";
	if (error instanceof AppError) {
		return jsonResponse({ ok: false, error: translateApiError(error.message, locale) }, error.status);
	}
	console.error("Unhandled API error:", error);
	const knownMessage =
		error instanceof Error && KNOWN_INTERNAL_ERRORS.has(error.message)
			? error.message
			: GENERIC_ERROR_MESSAGE;
	return jsonResponse({ ok: false, error: translateApiError(knownMessage, locale) }, 500);
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
	const contentLength = Number(request.headers.get("content-length") ?? "0");
	if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BODY_BYTES) {
		throw new AppError(413, "内容太大了，请精简一下再保存。");
	}
	const text = await request.text();
	if (text.length > MAX_JSON_BODY_BYTES) {
		throw new AppError(413, "内容太大了，请精简一下再保存。");
	}
	if (!text.trim()) throw new AppError(400, "请求内容不能为空。");
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new AppError(400, "请求格式不正确。");
	}
	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
		throw new AppError(400, "请求格式不正确。");
	}
	return parsed as Record<string, unknown>;
}

export function parseCookies(header: string | null): Record<string, string> {
	const result: Record<string, string> = {};
	if (!header) return result;
	for (const piece of header.split(";")) {
		const index = piece.indexOf("=");
		if (index === -1) continue;
		const key = piece.slice(0, index).trim();
		const rawValue = piece.slice(index + 1).trim();
		if (!key) continue;
		try {
			result[key] = decodeURIComponent(rawValue);
		} catch {
			result[key] = rawValue;
		}
	}
	return result;
}

export function getCookie(request: Request, name: string): string | null {
	return parseCookies(request.headers.get("cookie"))[name] ?? null;
}

export function assertSameOrigin(request: Request, url: URL): void {
	const origin = request.headers.get("origin");
	if (!origin) return;
	if (origin !== url.origin) {
		throw new AppError(403, "请求来源校验失败，请刷新页面后重试。");
	}
}

export function safeNextPath(value: unknown, fallback = "/studio"): string {
	if (typeof value !== "string") return fallback;
	if (!value.startsWith("/") || value.startsWith("//")) return fallback;
	if (value.includes("\\") || value.includes("..") || value.startsWith("/api/")) return fallback;
	if (
		!(
			value === "/studio" ||
			value.startsWith("/studio/") ||
			value.startsWith("/studio?") ||
			value.startsWith("/diary/")
		)
	) {
		return fallback;
	}
	return value;
}

export function clientIp(request: Request): string {
	return (
		request.headers.get("cf-connecting-ip") ??
		request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
		request.headers.get("x-real-ip") ??
		"local"
	);
}

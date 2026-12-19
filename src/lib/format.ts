import type { Locale } from "./i18n";

const TIME_ZONE = "Asia/Shanghai";

export function pad2(value: number): string {
	return String(value).padStart(2, "0");
}

export function formatDateParts(iso: string, locale: Locale = "zh"): {
	year: string;
	month: string;
	day: string;
	weekday: string;
	hour: string;
	minute: string;
} {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) {
		return { year: "—", month: "—", day: "—", weekday: "", hour: "—", minute: "—" };
	}
	const parts = new Intl.DateTimeFormat(locale === "en" ? "en-US" : "zh-CN", {
		timeZone: TIME_ZONE,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		weekday: "long",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	}).formatToParts(date);
	const get = (type: Intl.DateTimeFormatPartTypes) =>
		parts.find((part) => part.type === type)?.value ?? "";
	return {
		year: get("year"),
		month: get("month"),
		day: get("day"),
		weekday: get("weekday"),
		hour: get("hour"),
		minute: get("minute"),
	};
}

function monthShort(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "—";
	return new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, month: "short" }).format(date);
}

export function formatDate(
	iso: string,
	style: "long" | "short" | "numeric" = "long",
	locale: Locale = "zh",
): string {
	const { month, day } = formatDateParts(iso, locale);
	if (style === "numeric") return `${month}.${day}`;
	if (locale === "en") return `${monthShort(iso)} ${Number(day)}`;
	if (style === "short") return `${Number(month)} 月 ${Number(day)} 日`;
	return `${Number(month)} 月 ${Number(day)} 日`;
}

export function formatTime(iso: string, locale: Locale = "zh"): string {
	const { hour, minute } = formatDateParts(iso, locale);
	return `${hour}:${minute}`;
}

export function formatDateTime(iso: string, locale: Locale = "zh"): string {
	return `${formatDate(iso, "long", locale)} ${formatTime(iso, locale)}`;
}

/** Validate the optional diary date stored as YYYY-MM-DD. Empty means "not filled". */
export function normalizeDiaryDate(value: unknown): string | null {
	if (value === undefined || value === null) return "";
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	if (!trimmed) return "";
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
	if (!match) return null;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return null;
	const date = new Date(0);
	date.setUTCHours(0, 0, 0, 0);
	date.setUTCFullYear(year, month - 1, day);
	if (
		date.getUTCFullYear() !== year ||
		date.getUTCMonth() !== month - 1 ||
		date.getUTCDate() !== day
	) {
		return null;
	}
	return `${match[1]}-${match[2]}-${match[3]}`;
}

/** Show the user-chosen diary date without the year decoration. */
export function formatDiaryDate(value: string, locale: Locale = "zh"): string {
	const normalized = normalizeDiaryDate(value);
	if (!normalized) return typeof value === "string" ? value.trim() : "";
	const [year, month, day] = normalized.split("-").map(Number);
	const date = new Date(0);
	date.setUTCHours(0, 0, 0, 0);
	date.setUTCFullYear(year, month - 1, day);
	const weekday = new Intl.DateTimeFormat(locale === "en" ? "en-US" : "zh-CN", {
		timeZone: "UTC",
		weekday: "long",
	}).format(date);
	if (locale === "en") {
		const monthName = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short" }).format(date);
		return `${monthName} ${day} · ${weekday}`;
	}
	return `${month} 月 ${day} 日 · ${weekday}`;
}

export function displayEntryTitle(title: unknown, fallback = "", locale: Locale = "zh"): string {
	const explicit = typeof title === "string" ? title.trim() : "";
	if (explicit) return explicit;
	const compact = (fallback || "").replace(/\s+/g, " ").trim();
	if (!compact) return locale === "en" ? "Untitled" : "无题";
	return compact.length > 48 ? `${compact.slice(0, 48).trimEnd()}…` : compact;
}

export function normalizeSearchQuery(value: string): string {
	return (value || "").replace(/＃/g, "#").trim();
}

export function splitSearchTerms(value: string): string[] {
	const normalized = normalizeSearchQuery(value);
	return normalized ? normalized.split(/\s+/).filter(Boolean) : [];
}

/** Search is literal and case-insensitive; multiple terms (including #tags) must all match. */
export function matchesDiarySearch(searchText: string, query: string): boolean {
	const terms = splitSearchTerms(query);
	if (!terms.length) return true;
	const haystack = (searchText || "").toLowerCase();
	return terms.every((term) => haystack.includes(term.toLowerCase()));
}

export function monthLabel(iso: string, locale: Locale = "zh"): string {
	const { year, month } = formatDateParts(iso, locale);
	if (locale === "en") return `${monthShort(iso)} ${year}`;
	return `${year} 年 ${Number(month)} 月`;
}

export function yearLabel(iso: string, locale: Locale = "zh"): string {
	return formatDateParts(iso, locale).year;
}

export function plainTextFromMarkdown(markdown: string): string {
	return markdown
		.replace(/```[\s\S]*?```/g, " ")
		.replace(/~~~[\s\S]*?~~~/g, " ")
		.replace(/`([^`]*)`/g, "$1")
		.replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
		.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
		.replace(/<[^>]+>/g, " ")
		.replace(/^\s{0,3}(#{1,6}|>|[-+*]|\d+\.)\s+/gm, "")
		.replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, " ")
		.replace(/[*_~]/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

export function plainTextFromHtml(html: string): string {
	return html
		.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/(p|div|h[1-6]|li|blockquote|tr|pre)>/gi, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&lt;/gi, "<")
		.replace(/&gt;/gi, ">")
		.replace(/&quot;/gi, '"')
		.replace(/&#39;/gi, "'")
		.replace(/[ \t]+/g, " ")
		.replace(/\s*\n\s*/g, "\n")
		.replace(/\n{2,}/g, " ")
		.trim();
}

/** Plain text for search: keep inline styling from splitting a #hashtag while separating blocks. */
export function plainTextFromHtmlForSearch(html: string): string {
	return html
		.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/(p|div|h[1-6]|li|blockquote|tr|pre|table|ul|ol)>/gi, "\n")
		.replace(/<[^>]+>/g, "")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&lt;/gi, "<")
		.replace(/&gt;/gi, ">")
		.replace(/&quot;/gi, '"')
		.replace(/&#39;/gi, "'")
		.replace(/[ \t]+/g, " ")
		.replace(/\s*\n\s*/g, "\n")
		.trim();
}

export function excerptFromText(text: string, maxLength = 96): string {
	const normalized = text.replace(/\s+/g, " ").trim();
	if (normalized.length <= maxLength) return normalized;
	return `${normalized.slice(0, maxLength).trimEnd()}…`;
}

export function makeExcerpt(markdown: string, maxLength = 96): string {
	return excerptFromText(plainTextFromMarkdown(markdown), maxLength);
}

export function countPlainText(text: string): number {
	if (!text) return 0;
	const cjk = text.match(/[\u3400-\u9fff\uf900-\ufaff]/g)?.length ?? 0;
	const nonCjk = text.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, " ");
	const words = nonCjk.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length ?? 0;
	return cjk + words;
}

export function countWords(markdown: string): number {
	return countPlainText(plainTextFromMarkdown(markdown));
}

/** Deterministic pseudo-random id for a new diary entry. */
export function makePublicId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(10));
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function escapeXml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&apos;");
}

const TIME_ZONE = "Asia/Shanghai";

export function pad2(value: number): string {
	return String(value).padStart(2, "0");
}

export function formatDateParts(iso: string): {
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
	const parts = new Intl.DateTimeFormat("zh-CN", {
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

export function formatDate(iso: string, style: "long" | "short" | "numeric" = "long"): string {
	const { month, day } = formatDateParts(iso);
	if (style === "numeric") return `${month}.${day}`;
	if (style === "short") return `${Number(month)} 月 ${Number(day)} 日`;
	return `${Number(month)} 月 ${Number(day)} 日`;
}

export function formatTime(iso: string): string {
	const { hour, minute } = formatDateParts(iso);
	return `${hour}:${minute}`;
}

export function formatDateTime(iso: string): string {
	return `${formatDate(iso, "long")} ${formatTime(iso)}`;
}

export function monthLabel(iso: string): string {
	const { year, month } = formatDateParts(iso);
	return `${year} 年 ${Number(month)} 月`;
}

export function yearLabel(iso: string): string {
	return formatDateParts(iso).year;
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

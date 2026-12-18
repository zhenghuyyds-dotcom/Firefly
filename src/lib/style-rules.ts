import {
	FONT_FAMILY_CSS,
	type FontStyleValue,
	normalizeFontStyle,
	normalizeHexColor,
} from "./palette";

export type TextColorRule = {
	text: string;
	color: string;
};

export type HighlightRule = {
	from: number;
	to: number;
	color: string;
};

export type FontStyleRule = {
	text: string;
	style: FontStyleValue;
};

export type RawStylePayload = {
	textColors?: unknown;
	highlights?: unknown;
	fontStyles?: unknown;
};

export type CleanStyleRules = {
	textColors: TextColorRule[];
	highlights: HighlightRule[];
	fontStyles: FontStyleRule[];
};

export type StyledRun = {
	text: string;
	color?: string;
	font?: FontStyleValue;
	highlight?: string;
};

export const EMPTY_STYLE_RULES: CleanStyleRules = {
	textColors: [],
	highlights: [],
	fontStyles: [],
};

export const MAX_COLOR_RULES = 36;
export const MAX_HIGHLIGHT_RULES = 24;
export const MAX_FONT_RULES = 24;

export function escapeHtml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

export function normalizeStyleRules(payload: RawStylePayload | null | undefined): CleanStyleRules {
	if (!payload || typeof payload !== "object") {
		return { textColors: [], highlights: [], fontStyles: [] };
	}

	const textColors: TextColorRule[] = [];
	if (Array.isArray(payload.textColors)) {
		for (const raw of payload.textColors) {
			if (textColors.length >= MAX_COLOR_RULES) break;
			if (!raw || typeof raw !== "object") continue;
			const candidate = raw as Record<string, unknown>;
			const text = typeof candidate.text === "string" ? candidate.text.trim() : "";
			const color = normalizeHexColor(candidate.color);
			if (!text || !color || text.includes("\n") || text.includes("\r") || text.length > 500)
				continue;
			if (textColors.some((item) => item.text === text && item.color === color)) continue;
			textColors.push({ text, color });
		}
	}

	const fontStyles: FontStyleRule[] = [];
	if (Array.isArray(payload.fontStyles)) {
		for (const raw of payload.fontStyles) {
			if (fontStyles.length >= MAX_FONT_RULES) break;
			if (!raw || typeof raw !== "object") continue;
			const candidate = raw as Record<string, unknown>;
			const text = typeof candidate.text === "string" ? candidate.text.trim() : "";
			const style = normalizeFontStyle(candidate.style);
			if (!text || !style || text.includes("\n") || text.includes("\r") || text.length > 500)
				continue;
			if (fontStyles.some((item) => item.text === text && item.style === style)) continue;
			fontStyles.push({ text, style });
		}
	}

	const candidates: HighlightRule[] = [];
	if (Array.isArray(payload.highlights)) {
		for (const raw of payload.highlights) {
			if (!raw || typeof raw !== "object") continue;
			const candidate = raw as Record<string, unknown>;
			const from = typeof candidate.from === "number" ? Math.trunc(candidate.from) : -1;
			const to = typeof candidate.to === "number" ? Math.trunc(candidate.to) : -1;
			const color = normalizeHexColor(candidate.color);
			if (!color || from < 0 || to <= from || to - from > 4000) continue;
			candidates.push({ from, to, color });
		}
	}
	candidates.sort((a, b) => a.from - b.from || b.to - a.to || a.color.localeCompare(b.color));
	const highlights: HighlightRule[] = [];
	let lastEnd = -1;
	for (const candidate of candidates) {
		if (highlights.length >= MAX_HIGHLIGHT_RULES) break;
		if (candidate.from < lastEnd) continue;
		highlights.push(candidate);
		lastEnd = candidate.to;
	}

	return { textColors, highlights, fontStyles };
}

/** Split a content string into editable text chunks and non-editable inline-code chunks. */
export function editableChunks(content: string): { text: string; editable: boolean }[] {
	const chunks: { text: string; editable: boolean }[] = [];
	const codePattern = /(`+[^`\n]*`+)/g;
	let lastIndex = 0;
	for (const match of content.matchAll(codePattern)) {
		const index = match.index ?? 0;
		if (index > lastIndex) chunks.push({ text: content.slice(lastIndex, index), editable: true });
		chunks.push({ text: match[0], editable: false });
		lastIndex = index + match[0].length;
	}
	if (lastIndex < content.length) chunks.push({ text: content.slice(lastIndex), editable: true });
	return chunks;
}

function occurrences(haystack: string, needle: string): number[] {
	if (!needle) return [];
	const positions: number[] = [];
	let from = 0;
	while (from <= haystack.length - needle.length) {
		const index = haystack.indexOf(needle, from);
		if (index === -1) break;
		positions.push(index);
		from = index + Math.max(1, needle.length);
	}
	return positions;
}

type RunOptions = {
	applyTextColors?: boolean;
	applyFontStyles?: boolean;
	applyHighlights?: boolean;
};

/**
 * Convert a plain-text fragment (with a known offset in the original Markdown)
 * into contiguous styled runs. Code nodes are never passed to this function,
 * so fenced blocks and inline code stay untouched by styling rules.
 */
export function styledRuns(
	plain: string,
	globalStart: number,
	rules: CleanStyleRules,
	options: RunOptions = {},
): StyledRun[] {
	if (!plain) return [];
	const length = plain.length;
	const boundaries = new Set<number>([0, length]);

	type LocalColor = { start: number; end: number; color: string };
	type LocalFont = { start: number; end: number; font: FontStyleValue };
	type LocalHighlight = { start: number; end: number; color: string };

	const colorMatches: LocalColor[] = [];
	const fontMatches: LocalFont[] = [];
	const highlightMatches: LocalHighlight[] = [];

	if (options.applyTextColors !== false) {
		for (const rule of rules.textColors) {
			for (const start of occurrences(plain, rule.text)) {
				colorMatches.push({ start, end: start + rule.text.length, color: rule.color });
			}
		}
	}
	if (options.applyFontStyles !== false) {
		for (const rule of rules.fontStyles) {
			for (const start of occurrences(plain, rule.text)) {
				fontMatches.push({ start, end: start + rule.text.length, font: rule.style });
			}
		}
	}
	if (options.applyHighlights !== false) {
		const globalEnd = globalStart + length;
		for (const rule of rules.highlights) {
			const start = Math.max(rule.from, globalStart);
			const end = Math.min(rule.to, globalEnd);
			if (end <= start) continue;
			highlightMatches.push({
				start: start - globalStart,
				end: end - globalStart,
				color: rule.color,
			});
		}
	}

	for (const item of [...colorMatches, ...fontMatches, ...highlightMatches]) {
		boundaries.add(item.start);
		boundaries.add(item.end);
	}

	colorMatches.sort((a, b) => a.start - b.start || b.end - a.end);
	fontMatches.sort((a, b) => a.start - b.start || b.end - a.end);
	highlightMatches.sort((a, b) => a.start - b.start || b.end - a.end);

	const sorted = [...boundaries].sort((a, b) => a - b);
	const runs: StyledRun[] = [];
	for (let index = 0; index < sorted.length - 1; index++) {
		const start = sorted[index];
		const end = sorted[index + 1];
		if (end <= start) continue;
		const text = plain.slice(start, end);
		if (!text) continue;
		const color = colorMatches.find((item) => item.start <= start && item.end >= end)?.color;
		const font = fontMatches.find((item) => item.start <= start && item.end >= end)?.font;
		const highlight = highlightMatches.find(
			(item) => item.start <= start && item.end >= end,
		)?.color;

		const previous = runs[runs.length - 1];
		if (
			previous &&
			previous.color === color &&
			previous.font === font &&
			previous.highlight === highlight
		) {
			previous.text += text;
		} else {
			runs.push({ text, color, font, highlight });
		}
	}
	return runs;
}

export function runToHtml(run: StyledRun): string {
	let html = escapeHtml(run.text);
	if (run.color) {
		html = `<span class="diary-text" style="color:${run.color}">${html}</span>`;
	}
	if (run.font) {
		html = `<span data-ff="${run.font}" style="font-family:${FONT_FAMILY_CSS[run.font]}">${html}</span>`;
	}
	if (run.highlight) {
		html = `<mark class="diary-mark" style="background-color:${run.highlight}">${html}</mark>`;
	}
	return html;
}

export function renderStyledSegment(
	plain: string,
	globalStart: number,
	rules: CleanStyleRules,
	options: RunOptions = {},
): string {
	return styledRuns(plain, globalStart, rules, options).map(runToHtml).join("");
}

/** Preview helper used by the palette when there is no Markdown offset yet. */
export function applyTextRulesToPlain(text: string, rules: CleanStyleRules): string {
	return renderStyledSegment(text, 0, rules, { applyHighlights: false });
}

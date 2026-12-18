export type ColorOption = {
	name: string;
	value: string;
};

export type FontStyleValue = "sans" | "serif" | "mono" | "hand" | "display";

export const DEFAULT_PAPER_COLOR = "#fffdf5";
export const DEFAULT_INK_COLOR = "#1b1b1b";

export const INK_COLORS: readonly ColorOption[] = [
	{ name: "墨黑", value: "#1b1b1b" },
	{ name: "石墨", value: "#57534e" },
	{ name: "纸白", value: "#ffffff" },
	{ name: "珊瑚", value: "#ff6b6b" },
	{ name: "柿子橙", value: "#f97316" },
	{ name: "柠檬黄", value: "#eab308" },
	{ name: "薄荷绿", value: "#10b981" },
	{ name: "天空蓝", value: "#0ea5e9" },
	{ name: "电光紫", value: "#8b5cf6" },
	{ name: "泡泡粉", value: "#ec4899" },
];

export const HIGHLIGHT_COLORS: readonly ColorOption[] = [
	{ name: "荧光黄", value: "#f3ff5c" },
	{ name: "蜜桃粉", value: "#ffd6e7" },
	{ name: "薄荷青", value: "#a7f3d0" },
	{ name: "晴空蓝", value: "#bae6fd" },
	{ name: "葡萄紫", value: "#ddd6fe" },
	{ name: "杏子橙", value: "#fed7aa" },
	{ name: "番茄红", value: "#fecaca" },
	{ name: "云朵白", value: "#ffffff" },
];

export const PAPER_COLORS: readonly ColorOption[] = [
	{ name: "奶油白", value: "#fffdf5" },
	{ name: "暖杏色", value: "#fff3d9" },
	{ name: "樱粉", value: "#ffe4ec" },
	{ name: "薄荷", value: "#e3f8ec" },
	{ name: "晴空", value: "#e3f2ff" },
	{ name: "淡紫", value: "#eee7ff" },
	{ name: "柠檬", value: "#f7ffb8" },
	{ name: "纯白", value: "#ffffff" },
	{ name: "墨夜", value: "#1f2430" },
	{ name: "深海", value: "#102a43" },
	{ name: "咖啡", value: "#3b2f2f" },
	{ name: "雾灰", value: "#e9e5dc" },
	{ name: "橘汽水", value: "#ffe0c2" },
	{ name: "青柠", value: "#d9f7e8" },
	{ name: "蔷薇", value: "#f5d0e6" },
	{ name: "牛仔蓝", value: "#dbe7f7" },
];

export const FONT_STYLES: readonly { name: string; value: FontStyleValue; sample: string }[] = [
	{ name: "默认", value: "sans", sample: "Aa" },
	{ name: "衬线", value: "serif", sample: "Aa" },
	{ name: "等宽", value: "mono", sample: "Aa" },
	{ name: "手写", value: "hand", sample: "字" },
	{ name: "醒目", value: "display", sample: "Aa" },
];

export const FONT_FAMILY_CSS: Record<FontStyleValue, string> = {
	sans: "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', system-ui, sans-serif",
	serif: "'Songti SC', 'STSong', 'Noto Serif SC', 'SimSun', Georgia, serif",
	mono: "'Cascadia Code', 'SFMono-Regular', Consolas, 'Liberation Mono', monospace",
	hand: "'Kaiti SC', 'STKaiti', 'KaiTi', 'LXGW WenKai', cursive",
	display: "Impact, 'Arial Black', 'Microsoft YaHei', 'PingFang SC', sans-serif",
};

export const FONT_STYLE_VALUES = FONT_STYLES.map((style) => style.value);

export const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

export function normalizeHexColor(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const trimmed = value.trim().toLowerCase();
	return HEX_COLOR_RE.test(trimmed) ? trimmed : null;
}

export function normalizePaperColor(value: unknown): string {
	return normalizeHexColor(value) ?? DEFAULT_PAPER_COLOR;
}

export function normalizeHexColorList(value: unknown, limit = 16): string[] {
	if (!Array.isArray(value)) return [];
	const seen = new Set<string>();
	const colors: string[] = [];
	for (const item of value) {
		const color = normalizeHexColor(item);
		if (!color || seen.has(color)) continue;
		seen.add(color);
		colors.push(color);
		if (colors.length >= limit) break;
	}
	return colors;
}

export function normalizeFontStyle(value: unknown): FontStyleValue | null {
	if (typeof value !== "string") return null;
	return (FONT_STYLE_VALUES as string[]).includes(value) ? (value as FontStyleValue) : null;
}

/** Pick readable text color for a paper background. */
export function isDarkColor(hex: string): boolean {
	const color = normalizeHexColor(hex);
	if (!color) return false;
	const r = Number.parseInt(color.slice(1, 3), 16);
	const g = Number.parseInt(color.slice(3, 5), 16);
	const b = Number.parseInt(color.slice(5, 7), 16);
	const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
	return luminance < 0.5;
}

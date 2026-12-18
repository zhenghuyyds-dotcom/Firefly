<script lang="ts">
import { onMount, tick, untrack } from "svelte";
import { countWords, formatDateTime } from "@/lib/format";
import {
	FONT_FAMILY_CSS,
	FONT_STYLES,
	type FontStyleValue,
	HIGHLIGHT_COLORS,
	INK_COLORS,
	isDarkColor,
	normalizeHexColor,
	PAPER_COLORS,
} from "@/lib/palette";
import { MAX_COLOR_RULES, MAX_FONT_RULES, MAX_HIGHLIGHT_RULES } from "@/lib/style-rules";

type TextColorRule = { text: string; color: string };
type FontStyleRule = { text: string; style: FontStyleValue };
type HighlightRule = { from: number; to: number; color: string };
type StyleRules = {
	textColors: TextColorRule[];
	highlights: HighlightRule[];
	fontStyles: FontStyleRule[];
};
type EditorStatus = "published" | "private";
type EditorEntry = {
	public_id: string;
	title: string;
	content: string;
	paper_color: string;
	style: StyleRules;
	status: EditorStatus;
	created_at: string;
	updated_at: string;
};
type Panel = "text" | "font" | "highlight" | "paper";
type PanelMessage = { kind: "ok" | "warn" | "info"; text: string };
type SaveMessage = { kind: "success" | "error" | "info"; text: string };
type GuideItem = {
	title: string;
	syntax: string;
	description: string;
	insert: string;
	selectText?: string;
};

let { entry = null, userName = "写日记的人" }: { entry?: EditorEntry | null; userName?: string } =
	$props();

function cloneRules(input?: StyleRules | null): StyleRules {
	return {
		textColors: (input?.textColors ?? []).map((rule) => ({ text: rule.text, color: rule.color })),
		highlights: (input?.highlights ?? []).map((rule) => ({
			from: rule.from,
			to: rule.to,
			color: rule.color,
		})),
		fontStyles: (input?.fontStyles ?? []).map((rule) => ({ text: rule.text, style: rule.style })),
	};
}

function makeSnapshot() {
	return JSON.stringify({ title, content, paperColor, status, style: rules });
}

const initial = untrack(() => {
	const initialRules = cloneRules(entry?.style);
	return {
		title: entry?.title ?? "",
		content: entry?.content ?? "",
		paperColor: entry?.paper_color ?? "#fffdf5",
		status: (entry?.status ?? "published") as EditorStatus,
		rules: initialRules,
		id: entry?.public_id ?? null,
		updatedAt: entry?.updated_at ?? null,
	};
});
let title = $state(initial.title);
let content = $state(initial.content);
let paperColor = $state(initial.paperColor);
let status = $state<EditorStatus>(initial.status);
let rules = $state<StyleRules>(initial.rules);
let savedId = $state<string | null>(initial.id);
let lastSavedAt = $state<string | null>(initial.updatedAt);
let savedSnapshot = $state(
	JSON.stringify({
		title: initial.title,
		content: initial.content,
		paperColor: initial.paperColor,
		status: initial.status,
		style: initial.rules,
	}),
);

let textareaEl = $state<HTMLTextAreaElement>();
let titleInputEl = $state<HTMLInputElement>();
let toolsEl = $state<HTMLElement>();
let plusButtonEl = $state<HTMLButtonElement>();
let showTools = $state(false);
let activePanel = $state<Panel>("text");
let selection = $state({ start: 0, end: 0 });
let panelMessage = $state<PanelMessage | null>(null);
let saveMessage = $state<SaveMessage | null>(null);
let saving = $state(false);
let previewHtml = $state("");
let previewLoading = $state(false);
let previewError = $state("");
let showGuide = $state(false);
let customInkHex = $state("#ff6b6b");
let customHighlightHex = $state("#f3ff5c");
let customPaperHex = $state("#fffdf5");

let currentSnapshot = $derived(makeSnapshot());
let dirty = $derived(currentSnapshot !== savedSnapshot);
let wordCount = $derived(countWords(content));
let charCount = $derived(content.length);
let lineCount = $derived(content ? content.split("\n").length : 1);
let isDark = $derived(isDarkColor(paperColor));
let paperCssVars = $derived(
	`--paper:${paperColor}; --paper-ink:${isDark ? "#fffdf5" : "#1b1b1b"}; --paper-muted:${
		isDark ? "rgba(255,253,245,.68)" : "rgba(27,27,27,.64)"
	}; --paper-rule:${isDark ? "rgba(255,253,245,.22)" : "rgba(27,27,27,.18)"}; --paper-soft:${
		isDark ? "rgba(255,255,255,.09)" : "rgba(27,27,27,.06)"
	};`,
);
let selectionText = $derived(content.slice(selection.start, selection.end));
let cleanSelection = $derived(cleanRuleText(selectionText));
let selectedTextColor = $derived(
	cleanSelection
		? (rules.textColors.find((rule) => rule.text === cleanSelection)?.color ?? null)
		: null,
);
let selectedFont = $derived(
	cleanSelection
		? (rules.fontStyles.find((rule) => rule.text === cleanSelection)?.style ?? null)
		: null,
);
let selectionLabel = $derived.by(() => {
	if (selection.start === selection.end) return "未选中文字";
	const label = cleanSelection || selectionText.trim();
	return `已选 ${selectionText.length} 字符${label ? `：「${shortText(label, 14)}」` : ""}`;
});

const guideItems: GuideItem[] = [
	{
		title: "一级标题",
		syntax: "# 标题",
		description: "给今天起个名字，独占一行。",
		insert: "# 今天的标题",
		selectText: "今天的标题",
	},
	{
		title: "二级标题",
		syntax: "## 小标题",
		description: "把一天分成几个小段落。",
		insert: "## 小标题",
		selectText: "小标题",
	},
	{
		title: "加粗",
		syntax: "**重点**",
		description: "强调一句话里最重要的部分。",
		insert: "**重点文字**",
		selectText: "重点文字",
	},
	{
		title: "斜体",
		syntax: "*轻轻强调*",
		description: "让语气轻一点，像在耳边说。",
		insert: "*轻轻强调*",
		selectText: "轻轻强调",
	},
	{
		title: "删除线",
		syntax: "~~划掉~~",
		description: "把不想再提的那句话划掉。",
		insert: "~~划掉的字~~",
		selectText: "划掉的字",
	},
	{
		title: "引用",
		syntax: "> 摘抄",
		description: "摘抄喜欢的句子，或留给未来的自己。",
		insert: "> 摘抄一句喜欢的话",
		selectText: "摘抄一句喜欢的话",
	},
	{
		title: "无序列表",
		syntax: "- 列表项",
		description: "把今天的小事一件一件列出来。",
		insert: "- 第一件事\n- 第二件事\n- 第三件事",
		selectText: "第一件事",
	},
	{
		title: "有序列表",
		syntax: "1. 列表项",
		description: "需要顺序的时候用数字列表。",
		insert: "1. 第一件事\n2. 第二件事\n3. 第三件事",
		selectText: "第一件事",
	},
	{
		title: "待办事项",
		syntax: "- [ ] 待办",
		description: "写下来，明天再打勾。",
		insert: "- [ ] 待办事项",
		selectText: "待办事项",
	},
	{
		title: "行内代码",
		syntax: "`code`",
		description: "适合短的命令、词或代码。",
		insert: "`code`",
		selectText: "code",
	},
	{
		title: "代码块",
		syntax: "```语言 ... ```",
		description: "多行代码或想原样保留的文字。",
		insert: "```js\n// 写下几行代码\nconst mood = '开心';\n```",
		selectText: "// 写下几行代码\nconst mood = '开心';",
	},
	{
		title: "链接",
		syntax: "[文字](链接)",
		description: "指向另一篇喜欢的文章或网站。",
		insert: "[链接文字](https://example.com)",
		selectText: "链接文字",
	},
	{
		title: "表格",
		syntax: "| 列 | 列 |",
		description: "记录食谱、清单或对照表。",
		insert: "| 左列 | 右列 |\n| --- | --- |\n| 内容 | 内容 |",
		selectText: "左列",
	},
	{ title: "分隔线", syntax: "---", description: "把不同心情隔开一小段。", insert: "\n---\n" },
];

function shortText(text: string, max = 16): string {
	const oneLine = text.replace(/\s+/g, " ").trim();
	return oneLine.length > max ? `${oneLine.slice(0, max)}…` : oneLine;
}

/** Strip simple Markdown wrappers so a rule targets the visible text. */
function cleanRuleText(raw: string): string {
	let text = raw.trim();
	text = text
		.replace(/^#{1,6}\s+/, "")
		.replace(/^>\s?/, "")
		.replace(/^[-+*]\s+(?:\[[ xX]\]\s+)?/, "")
		.replace(/^\d+\.\s+/, "");
	text = text
		.replace(/(\*\*|__|~~)(?=\S)([\s\S]*?\S)\1/g, "$2")
		.replace(/(\*|_)(?=\S)([^*\n]*?\S)\1/g, "$2");
	return text.trim();
}

function colorLabel(value: string): string {
	const normalized = value.toLowerCase();
	for (const group of [INK_COLORS, HIGHLIGHT_COLORS, PAPER_COLORS]) {
		const found = group.find((item) => item.value.toLowerCase() === normalized);
		if (found) return found.name;
	}
	return normalized.toUpperCase();
}

function isTouchingCode(source: string, start: number, end: number): boolean {
	const raw = source.slice(start, end);
	if (raw.includes("`")) return true;
	const before = source.slice(0, start);
	if ((before.match(/```/g)?.length ?? 0) % 2 === 1) return true;
	const lineStart = before.lastIndexOf("\n") + 1;
	if ((before.slice(lineStart).match(/`/g)?.length ?? 0) % 2 === 1) return true;
	return false;
}

function warn(text: string) {
	panelMessage = { kind: "warn", text };
}

function syncSelection() {
	if (!textareaEl) return;
	selection = {
		start: textareaEl.selectionStart ?? 0,
		end: textareaEl.selectionEnd ?? 0,
	};
}

function inlineSelection(): { raw: string; clean: string } | null {
	if (!textareaEl) {
		warn("先在正文里选中要修改的文字，再点开 ＋ 选择样式。");
		return null;
	}
	const start = textareaEl.selectionStart ?? 0;
	const end = textareaEl.selectionEnd ?? 0;
	syncSelection();
	if (start === end) {
		warn("先选中一段文字，再点颜色或字体。");
		return null;
	}
	const source = textareaEl.value;
	const raw = source.slice(start, end);
	if (!raw.trim()) {
		warn("选中的是空白，先选中文字再试。");
		return null;
	}
	if (raw.includes("\n")) {
		warn("文字颜色和字体一次只能选同一行里的文字；跨行可以改用「背景标记」。");
		return null;
	}
	if (isTouchingCode(source, start, end)) {
		warn("代码块和行内代码会保持原样，不能改颜色或字体。");
		return null;
	}
	const clean = cleanRuleText(raw);
	if (!clean) {
		warn("请选中普通的文字，不要只选 Markdown 符号。");
		return null;
	}
	return { raw, clean };
}

function applyTextColor(value: string) {
	const color = normalizeHexColor(value);
	if (!color) {
		warn("颜色格式不正确，请输入像 #ff6b6b 这样的六位色值。");
		return;
	}
	const picked = inlineSelection();
	if (!picked) return;
	const { clean } = picked;
	const existing = rules.textColors.find((rule) => rule.text === clean);
	if (existing && existing.color === color) {
		panelMessage = { kind: "info", text: `“${shortText(clean)}”已经是${colorLabel(color)}了。` };
		return;
	}
	if (!existing && rules.textColors.length >= MAX_COLOR_RULES) {
		warn(`最多保存 ${MAX_COLOR_RULES} 条文字颜色规则。可以先清除不用的颜色再试。`);
		return;
	}
	rules = {
		...rules,
		textColors: existing
			? rules.textColors.map((rule) => (rule.text === clean ? { ...rule, color } : rule))
			: [...rules.textColors, { text: clean, color }],
	};
	customInkHex = color;
	panelMessage = {
		kind: "ok",
		text: `已把“${shortText(clean)}”改成${colorLabel(color)}，右边预览已经更新。`,
	};
}

function clearTextColor() {
	const picked = inlineSelection();
	if (!picked) return;
	const { clean } = picked;
	if (!rules.textColors.some((rule) => rule.text === clean)) {
		panelMessage = { kind: "info", text: `“${shortText(clean)}”目前没有单独的文字颜色。` };
		return;
	}
	rules = { ...rules, textColors: rules.textColors.filter((rule) => rule.text !== clean) };
	panelMessage = { kind: "ok", text: `已清除“${shortText(clean)}”的文字颜色。` };
}

function applyFontStyle(style: FontStyleValue) {
	const picked = inlineSelection();
	if (!picked) return;
	const { clean } = picked;
	const existing = rules.fontStyles.find((rule) => rule.text === clean);
	if (existing && existing.style === style) {
		const label = FONT_STYLES.find((item) => item.value === style)?.name ?? style;
		panelMessage = { kind: "info", text: `“${shortText(clean)}”已经是${label}了。` };
		return;
	}
	if (!existing && rules.fontStyles.length >= MAX_FONT_RULES) {
		warn(`最多保存 ${MAX_FONT_RULES} 条字体规则。可以先清除不用的字体再试。`);
		return;
	}
	rules = {
		...rules,
		fontStyles: existing
			? rules.fontStyles.map((rule) => (rule.text === clean ? { ...rule, style } : rule))
			: [...rules.fontStyles, { text: clean, style }],
	};
	const label = FONT_STYLES.find((item) => item.value === style)?.name ?? style;
	panelMessage = {
		kind: "ok",
		text: `已把“${shortText(clean)}”换成${label}，右边预览已经更新。`,
	};
}

function clearFontStyle() {
	const picked = inlineSelection();
	if (!picked) return;
	const { clean } = picked;
	if (!rules.fontStyles.some((rule) => rule.text === clean)) {
		panelMessage = { kind: "info", text: `“${shortText(clean)}”目前没有单独的字体样式。` };
		return;
	}
	rules = { ...rules, fontStyles: rules.fontStyles.filter((rule) => rule.text !== clean) };
	panelMessage = { kind: "ok", text: `已清除“${shortText(clean)}”的字体样式。` };
}

function highlightSelection(): { from: number; to: number } | null {
	if (!textareaEl) {
		warn("先在正文里选中要标记的文字，再点开 ＋ 选择背景色。");
		return null;
	}
	const source = textareaEl.value;
	let from = textareaEl.selectionStart ?? 0;
	let to = textareaEl.selectionEnd ?? 0;
	syncSelection();
	if (from === to) {
		warn("先选中一段文字，再选背景色。");
		return null;
	}
	while (from < to && /\s/.test(source[from])) from++;
	while (to > from && /\s/.test(source[to - 1])) to--;
	if (to <= from) {
		warn("选中的是空白，先选中文字再试。");
		return null;
	}
	if (isTouchingCode(source, from, to)) {
		warn("代码块和行内代码会保持原样，不能用荧光笔标记。");
		return null;
	}
	return { from, to };
}

function subtractHighlight(rule: HighlightRule, from: number, to: number): HighlightRule[] {
	if (rule.to <= from || rule.from >= to) return [rule];
	const pieces: HighlightRule[] = [];
	if (rule.from < from) pieces.push({ ...rule, to: from });
	if (rule.to > to) pieces.push({ ...rule, from: to });
	return pieces;
}

function applyHighlight(value: string) {
	const color = normalizeHexColor(value);
	if (!color) {
		warn("颜色格式不正确，请输入像 #f3ff5c 这样的六位色值。");
		return;
	}
	const range = highlightSelection();
	if (!range) return;
	const next: HighlightRule[] = [];
	for (const rule of rules.highlights) {
		next.push(...subtractHighlight(rule, range.from, range.to));
	}
	next.push({ from: range.from, to: range.to, color });
	next.sort((a, b) => a.from - b.from);
	if (next.length > MAX_HIGHLIGHT_RULES) {
		warn(`最多保留 ${MAX_HIGHLIGHT_RULES} 处背景标记，请先清除一些不用的标记。`);
		return;
	}
	rules = { ...rules, highlights: next };
	customHighlightHex = color;
	panelMessage = {
		kind: "ok",
		text: `已经给选中的文字铺上${colorLabel(color)}背景，右边预览已经更新。`,
	};
}

function clearSelectionHighlight() {
	const range = highlightSelection();
	if (!range) return;
	const next: HighlightRule[] = [];
	for (const rule of rules.highlights) {
		next.push(...subtractHighlight(rule, range.from, range.to));
	}
	if (next.length === rules.highlights.length) {
		panelMessage = { kind: "info", text: "选中的文字目前没有背景标记。" };
		return;
	}
	rules = { ...rules, highlights: next };
	panelMessage = { kind: "ok", text: "已擦掉选中的背景标记。" };
}

function clearAllHighlights() {
	if (rules.highlights.length === 0) {
		panelMessage = { kind: "info", text: "现在还没有背景标记。" };
		return;
	}
	rules = { ...rules, highlights: [] };
	panelMessage = { kind: "ok", text: "已经清除全部背景标记。" };
}

function applyPaperColor(value: string) {
	const color = normalizeHexColor(value);
	if (!color) {
		warn("颜色格式不正确，请输入像 #ffe4ec 这样的六位色值。");
		return;
	}
	paperColor = color;
	customPaperHex = color;
	panelMessage = { kind: "ok", text: `纸张换成了${colorLabel(color)}。` };
}

function switchPanel(panel: Panel) {
	activePanel = panel;
	panelMessage = null;
}

function toggleTools() {
	showTools = !showTools;
	if (showTools) {
		panelMessage = null;
	}
}

function handleWindowClick(event: MouseEvent) {
	if (!showTools) return;
	const target = event.target as Node | null;
	if (!target) return;
	if (toolsEl?.contains(target) || plusButtonEl?.contains(target)) return;
	showTools = false;
}

async function focusAndSelect(start: number, end: number) {
	await tick();
	if (!textareaEl) return;
	textareaEl.focus();
	textareaEl.setSelectionRange(start, end);
	syncSelection();
	schedulePreview();
}

function wrapSelection(before: string, after: string, placeholder: string) {
	if (!textareaEl) return;
	const source = textareaEl.value;
	const start = textareaEl.selectionStart ?? source.length;
	const end = textareaEl.selectionEnd ?? start;
	const selected = source.slice(start, end) || placeholder;
	content = source.slice(0, start) + before + selected + after + source.slice(end);
	const nextStart = start + before.length;
	void focusAndSelect(nextStart, nextStart + selected.length);
}

function prefixLines(prefix: string) {
	if (!textareaEl) return;
	const source = textareaEl.value;
	const start = textareaEl.selectionStart ?? 0;
	const end = textareaEl.selectionEnd ?? start;
	const lineStart = source.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
	let lineEnd = source.indexOf("\n", end);
	if (lineEnd === -1) lineEnd = source.length;
	const block = source.slice(lineStart, lineEnd);
	const nextBlock = block
		.split("\n")
		.map((line) => `${prefix}${line}`)
		.join("\n");
	content = source.slice(0, lineStart) + nextBlock + source.slice(lineEnd);
	const cursor = lineStart + prefix.length;
	void focusAndSelect(cursor, cursor);
}

function insertFromGuide(item: GuideItem) {
	showGuide = false;
	if (!textareaEl) return;
	const source = textareaEl.value;
	const start = textareaEl.selectionStart ?? source.length;
	const end = textareaEl.selectionEnd ?? start;
	content = source.slice(0, start) + item.insert + source.slice(end);
	if (item.selectText) {
		const offset = item.insert.indexOf(item.selectText);
		if (offset >= 0) {
			void focusAndSelect(start + offset, start + offset + item.selectText.length);
			return;
		}
	}
	const cursor = start + item.insert.length;
	void focusAndSelect(cursor, cursor);
}

function handleContentInput() {
	syncSelection();
	schedulePreview();
}

function handleTitleInput() {
	if (saveMessage?.kind === "error") saveMessage = null;
}

// Live preview: the server renders with the exact same sanitizer and Markdown
// pipeline used on the public diary page, avoiding two drifting renderers.
let previewTimer: ReturnType<typeof setTimeout> | undefined;
let previewController: AbortController | null = null;
let previewSeq = 0;

function schedulePreview(delay = 180) {
	if (previewTimer) clearTimeout(previewTimer);
	previewTimer = setTimeout(() => void runPreview(), delay);
}

async function runPreview() {
	if (previewTimer) {
		clearTimeout(previewTimer);
		previewTimer = undefined;
	}
	previewController?.abort();
	const controller = new AbortController();
	previewController = controller;
	const seq = ++previewSeq;
	previewLoading = true;
	previewError = "";
	try {
		const response = await fetch("/api/preview", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ content, style: rules }),
			signal: controller.signal,
		});
		const data = await response.json().catch(() => null);
		if (seq !== previewSeq) return;
		if (response.status === 401) {
			previewError = "登录状态好像过期了，请重新登录后再继续编辑。";
			return;
		}
		if (!response.ok || !data?.ok) {
			throw new Error(data?.error ?? "预览生成失败");
		}
		previewHtml = typeof data.html === "string" ? data.html : "";
	} catch (error) {
		if ((error as Error).name === "AbortError") return;
		if (seq === previewSeq) {
			previewError = "预览暂时没有生成成功，可以再输入几个字或稍后再试。";
		}
	} finally {
		if (seq === previewSeq) previewLoading = false;
	}
}

async function save() {
	if (saving) return;
	if (!title.trim()) {
		saveMessage = { kind: "error", text: "先给这篇日记起个标题吧。" };
		titleInputEl?.focus();
		return;
	}
	saving = true;
	saveMessage = { kind: "info", text: "正在把今天收进日记本…" };
	const wasNew = savedId === null;
	try {
		const target = savedId ? `/api/entries/${encodeURIComponent(savedId)}` : "/api/entries";
		const response = await fetch(target, {
			method: savedId ? "PUT" : "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				title,
				content,
				paper_color: paperColor,
				status,
				style: rules,
			}),
		});
		const data = await response.json().catch(() => null);
		if (response.status === 401) {
			const next = savedId ? `/studio/edit/${savedId}` : "/studio/new";
			window.location.href = `/login?next=${encodeURIComponent(next)}`;
			return;
		}
		if (!response.ok || !data?.ok) {
			throw new Error(data?.error ?? "保存失败，请稍后再试。");
		}
		const saved = data.entry as EditorEntry;
		title = saved.title;
		content = saved.content;
		paperColor = saved.paper_color;
		status = saved.status;
		rules = cloneRules(saved.style);
		savedId = saved.public_id;
		lastSavedAt = saved.updated_at;
		savedSnapshot = JSON.stringify({
			title: saved.title,
			content: saved.content,
			paperColor: saved.paper_color,
			status: saved.status,
			style: cloneRules(saved.style),
		});
		if (wasNew) {
			window.history.replaceState({}, "", `/studio/edit/${saved.public_id}`);
		}
		saveMessage = { kind: "success", text: "已保存 ✓ 今天的这一页收好了。" };
		schedulePreview(30);
	} catch (error) {
		saveMessage = {
			kind: "error",
			text: error instanceof Error ? error.message : "保存失败，请稍后再试。",
		};
	} finally {
		saving = false;
	}
}

function confirmLeave(event: MouseEvent) {
	if (dirty && !window.confirm("这篇日记还有没保存的修改，确定离开吗？")) {
		event.preventDefault();
	}
}

function handleKeydown(event: KeyboardEvent) {
	if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
		event.preventDefault();
		void save();
		return;
	}
	if (event.key === "Escape") {
		if (showTools) showTools = false;
		else if (showGuide) showGuide = false;
	}
}

function handleBeforeUnload(event: BeforeUnloadEvent) {
	if (dirty) {
		event.preventDefault();
		event.returnValue = "";
	}
}

// Any edit to Markdown or to a colour / font / highlight rule refreshes the
// same server-rendered preview that the saved diary page will display.
$effect(() => {
	void content;
	void JSON.stringify(rules);
	schedulePreview(160);
});

onMount(() => {
	return () => {
		if (previewTimer) clearTimeout(previewTimer);
		previewController?.abort();
	};
});
</script>

<svelte:window
	onkeydown={handleKeydown}
	onbeforeunload={handleBeforeUnload}
	onclick={handleWindowClick}
/>

<div class="editor-shell">
	<header class="editor-topbar">
		<div class="editor-topbar__left">
			<a class="btn btn--small btn--ghost" href="/studio" onclick={confirmLeave}>
				<span aria-hidden="true">←</span> 我的书桌
			</a>
			<div class="editor-topbar__title">
				<span class="editor-topbar__kicker">{savedId ? "EDITING · 编辑日记" : "NEW ENTRY · 新日记"}</span>
				<span class="editor-topbar__author">{userName} 的日记本</span>
			</div>
		</div>
		<div class="editor-topbar__right">
			{#if lastSavedAt}
				<span class="editor-saved-time">上次保存 {formatDateTime(lastSavedAt)}</span>
			{/if}
			<span class="dirty-chip" class:dirty-chip--dirty={dirty}>
				<span class="dirty-chip__dot" aria-hidden="true"></span>
				{dirty ? "有未保存的修改" : "内容已同步"}
			</span>
			<button
				class="btn btn--small btn--ghost"
				type="button"
				onclick={() => {
					showTools = false;
					showGuide = true;
				}}
			>
				Markdown 指南
			</button>
			{#if savedId && status === "published"}
				<a
					class="btn btn--small btn--ghost"
					href={`/diary/${savedId}`}
					target="_blank"
					rel="noopener"
					onclick={confirmLeave}>看看成稿 ↗</a
				>
			{/if}
			<button
				class="btn btn--small btn--primary editor-save-btn"
				type="button"
				onclick={save}
				disabled={saving}
			>
				{saving ? "保存中…" : savedId ? "保存修改" : "保存日记"}
				<kbd>Ctrl S</kbd>
			</button>
		</div>
	</header>

	<section class="editor-meta">
		<div class="editor-meta__title-row">
			<label class="editor-meta__label" for="diary-title">给今天起个名字</label>
			<input
				id="diary-title"
				class="title-input"
				type="text"
				maxlength="100"
				placeholder="例如：下雨天，也要出门走走"
				autocomplete="off"
				bind:this={titleInputEl}
				bind:value={title}
				oninput={handleTitleInput}
			/>
		</div>
		<div class="editor-meta__bottom">
			<div class="status-toggle" aria-label="这篇日记是否公开">
				<button
					class="status-option"
					class:status-option--active={status === "published"}
					type="button"
					aria-pressed={status === "published"}
					onclick={() => (status = "published")}
				>
					<span class="status-option__dot" aria-hidden="true"></span>
					<span><strong>公开</strong><small>所有人可见 · 收进公共日记本</small></span>
				</button>
				<button
					class="status-option"
					class:status-option--active={status === "private"}
					type="button"
					aria-pressed={status === "private"}
					onclick={() => (status = "private")}
				>
					<span class="status-option__lock" aria-hidden="true">◇</span>
					<span><strong>私密</strong><small>只有自己可见</small></span>
				</button>
			</div>
			<div class="paper-indicator" title="当前纸张颜色">
				<span class="paper-indicator__chip" style={`background:${paperColor}`}></span>
				<span>当前纸张 <code>{paperColor.toUpperCase()}</code></span>
			</div>
			<div class="editor-counts" aria-live="polite">
				<span><strong>{wordCount}</strong> 字</span>
				<span><strong>{charCount}</strong> 字符</span>
				<span><strong>{lineCount}</strong> 行</span>
			</div>
		</div>
	</section>

	<div class="editor-workspace">
		<section class="editor-pane editor-pane--write editor-composer" aria-label="日记编辑区">
			<div class="pane-header">
				<span class="pane-label"><span class="pane-letter">A</span> 写下今天</span>
				<span class="pane-hint">点 ＋ 打开全部工具</span>
			</div>
			<div class="composer-input-row">
				<button
					bind:this={plusButtonEl}
					class="composer-plus"
					class:composer-plus--open={showTools}
					type="button"
					aria-label={showTools ? "收起格式与样式工具" : "打开格式与样式工具"}
					aria-expanded={showTools}
					aria-controls="composer-tools"
					title={showTools ? "收起工具" : "格式与样式工具"}
					onclick={toggleTools}
				>
					<span aria-hidden="true">+</span>
				</button>
				<textarea
					id="diary-content"
					class="editor-textarea"
					aria-label="日记正文，支持 Markdown"
					spellcheck="false"
					placeholder={"今天发生了什么？直接在这里写下第一句话。\n\n点左边的 ＋，展开标题、加粗、颜色、字体、荧光笔和纸张工具。\n选中文字后，从 ＋ 里挑一个喜欢的样式。"}
					bind:this={textareaEl}
					bind:value={content}
					oninput={handleContentInput}
					onclick={syncSelection}
					onkeyup={syncSelection}
					onselect={syncSelection}
					onfocus={syncSelection}
				></textarea>
			</div>

			{#if showTools}
				<div
					class="composer-tools"
					id="composer-tools"
					bind:this={toolsEl}
					role="dialog"
					aria-label="格式与样式工具"
				>
					<div class="composer-tools__head">
						<span class="composer-tools__title">全部工具</span>
						<span class="selection-chip" title={selectionLabel}>{selectionLabel}</span>
					</div>

					<div class="md-toolbar" role="toolbar" aria-label="Markdown 快捷格式">
						<button type="button" title="一级标题" aria-label="一级标题" onclick={() => prefixLines("# ")}>H1</button>
						<button type="button" title="二级标题" aria-label="二级标题" onclick={() => prefixLines("## ")}>H2</button>
						<span class="md-toolbar__divider" aria-hidden="true"></span>
						<button type="button" title="加粗" aria-label="加粗" onclick={() => wrapSelection("**", "**", "重点文字")}><strong>B</strong></button>
						<button type="button" title="斜体" aria-label="斜体" onclick={() => wrapSelection("*", "*", "轻轻强调")}><em>I</em></button>
						<button type="button" title="删除线" aria-label="删除线" onclick={() => wrapSelection("~~", "~~", "划掉的字")}><s>S</s></button>
						<span class="md-toolbar__divider" aria-hidden="true"></span>
						<button type="button" title="引用" onclick={() => prefixLines("> ")}>引用</button>
						<button type="button" title="无序列表" onclick={() => prefixLines("- ")}>列表</button>
						<button type="button" title="待办事项" onclick={() => prefixLines("- [ ] ")}>待办</button>
						<span class="md-toolbar__divider" aria-hidden="true"></span>
						<button type="button" title="行内代码" onclick={() => wrapSelection("`", "`", "code")}>代码</button>
						<button type="button" title="链接" onclick={() => wrapSelection("[", "](https://)", "链接文字")}>链接</button>
					</div>

					<div class="style-tabs" aria-label="样式工具切换">
						<button
							type="button"
							class="style-tab"
							class:style-tab--active={activePanel === "text"}
							aria-pressed={activePanel === "text"}
							onclick={() => switchPanel("text")}>文字颜色</button
						>
						<button
							type="button"
							class="style-tab"
							class:style-tab--active={activePanel === "font"}
							aria-pressed={activePanel === "font"}
							onclick={() => switchPanel("font")}>字体样式</button
						>
						<button
							type="button"
							class="style-tab"
							class:style-tab--active={activePanel === "highlight"}
							aria-pressed={activePanel === "highlight"}
							onclick={() => switchPanel("highlight")}>背景标记</button
						>
						<button
							type="button"
							class="style-tab"
							class:style-tab--active={activePanel === "paper"}
							aria-pressed={activePanel === "paper"}
							onclick={() => switchPanel("paper")}>纸张颜色</button
						>
					</div>

					{#if panelMessage}
						<p class="panel-message" data-kind={panelMessage.kind} role="status">{panelMessage.text}</p>
					{/if}

					<div class="style-panel">
						{#if activePanel === "text"}
							<p class="panel-desc">先选中<strong>同一行</strong>的一段文字，再点一个颜色。</p>
							<div class="swatch-grid swatch-grid--ink">
								{#each INK_COLORS as swatch (swatch.value)}
									<button
										type="button"
										class="swatch"
										class:swatch--active={selectedTextColor === swatch.value}
										title={`${swatch.name} ${swatch.value}`}
										aria-label={`文字颜色：${swatch.name}`}
										aria-pressed={selectedTextColor === swatch.value}
										onclick={() => applyTextColor(swatch.value)}
									>
										<span class="swatch__chip" style={`background:${swatch.value}`}></span>
										<span class="swatch__name">{swatch.name}</span>
									</button>
								{/each}
							</div>
							<div class="custom-color">
								<label class="custom-color__label" for="custom-ink">
									自定义文字颜色 <span>HEX</span>
								</label>
								<div class="custom-color__row">
									<input
										class="color-picker"
										type="color"
										aria-label="打开调色器选择文字颜色"
										value={normalizeHexColor(customInkHex) ?? "#ff6b6b"}
										oninput={(event) => (customInkHex = event.currentTarget.value)}
									/>
									<input
										id="custom-ink"
										class="hex-input"
										type="text"
										maxlength="7"
										spellcheck="false"
										placeholder="#ff6b6b"
										bind:value={customInkHex}
									/>
									<button class="btn btn--tiny btn--primary" type="button" onclick={() => applyTextColor(customInkHex)}>
										用这个颜色
									</button>
								</div>
							</div>
							<div class="panel-actions">
								<button
									class="btn btn--tiny btn--ghost"
									type="button"
									disabled={!selectedTextColor}
									onclick={clearTextColor}>清除所选文字颜色</button
								>
							</div>
							<p class="panel-tip">颜色会跟着文字内容走：同一串文字在整篇日记里再次出现，也会一起变色。</p>
						{:else if activePanel === "font"}
							<p class="panel-desc">选中同一行里的文字，再挑一种字体风格。选中后可以随时换回来。</p>
							<div class="font-grid">
								{#each FONT_STYLES as style (style.value)}
									<button
										type="button"
										class="font-option"
										class:font-option--active={selectedFont === style.value}
										aria-pressed={selectedFont === style.value}
										style={`font-family:${FONT_FAMILY_CSS[style.value]}`}
										onclick={() => applyFontStyle(style.value)}
									>
										<span class="font-option__sample">{style.sample}</span>
										<span class="font-option__name">{style.name}</span>
									</button>
								{/each}
							</div>
							<div class="font-preview-strip" aria-hidden="true">
								<span>今天也要好好写字</span>
								<small>每种字体都会出现在纸上的预览里</small>
							</div>
							<div class="panel-actions">
								<button
									class="btn btn--tiny btn--ghost"
									type="button"
									disabled={!selectedFont}
									onclick={clearFontStyle}>清除所选字体样式</button
								>
							</div>
							<p class="panel-tip">字体来自你的设备，不会加载外部字体文件；没有安装对应字体时会自动使用相近的备用字体。</p>
						{:else if activePanel === "highlight"}
							<p class="panel-desc">选中任意一段文字（可以跨行），选个颜色，就像用荧光笔划重点。</p>
							<div class="swatch-grid swatch-grid--highlight">
								{#each HIGHLIGHT_COLORS as swatch (swatch.value)}
									<button
										type="button"
										class="swatch"
										title={`${swatch.name} ${swatch.value}`}
										aria-label={`背景标记：${swatch.name}`}
										onclick={() => applyHighlight(swatch.value)}
									>
										<span class="swatch__chip" style={`background:${swatch.value}`}></span>
										<span class="swatch__name">{swatch.name}</span>
									</button>
								{/each}
							</div>
							<div class="custom-color">
								<label class="custom-color__label" for="custom-highlight">
									自定义标记颜色 <span>HEX</span>
								</label>
								<div class="custom-color__row">
									<input
										class="color-picker"
										type="color"
										aria-label="打开调色器选择背景标记颜色"
										value={normalizeHexColor(customHighlightHex) ?? "#f3ff5c"}
										oninput={(event) => (customHighlightHex = event.currentTarget.value)}
									/>
									<input
										id="custom-highlight"
										class="hex-input"
										type="text"
										maxlength="7"
										spellcheck="false"
										placeholder="#f3ff5c"
										bind:value={customHighlightHex}
									/>
									<button
										class="btn btn--tiny btn--primary"
										type="button"
										onclick={() => applyHighlight(customHighlightHex)}>划重点</button
									>
								</div>
							</div>
							<div class="panel-actions">
								<button class="btn btn--tiny btn--ghost" type="button" onclick={clearSelectionHighlight}>擦除所选标记</button>
								<button class="btn btn--tiny btn--ghost" type="button" onclick={clearAllHighlights}>清除全部标记</button>
							</div>
							<p class="panel-tip">背景标记按选中的位置保存，可以精准地只标记半句话；不同颜色相邻时会自动分段。</p>
						{:else}
							<p class="panel-desc">整张纸的底色都可以换，选一张今天的心情。深色纸会自动改用浅色正文。</p>
							<div class="swatch-grid swatch-grid--paper">
								{#each PAPER_COLORS as swatch (swatch.value)}
									<button
										type="button"
										class="paper-swatch"
										class:paper-swatch--active={paperColor === swatch.value}
										title={`${swatch.name} ${swatch.value}`}
										aria-label={`纸张颜色：${swatch.name}`}
										aria-pressed={paperColor === swatch.value}
										onclick={() => applyPaperColor(swatch.value)}
									>
										<span class="paper-swatch__chip" style={`background:${swatch.value}`}>
											{#if paperColor === swatch.value}<span aria-hidden="true">✓</span>{/if}
										</span>
										<span class="paper-swatch__name">{swatch.name}</span>
									</button>
								{/each}
							</div>
							<div class="custom-color">
								<label class="custom-color__label" for="custom-paper">
									自定义纸张颜色 <span>HEX</span>
								</label>
								<div class="custom-color__row">
									<input
										class="color-picker"
										type="color"
										aria-label="打开调色器选择纸张颜色"
										value={normalizeHexColor(customPaperHex) ?? "#fffdf5"}
										oninput={(event) => (customPaperHex = event.currentTarget.value)}
									/>
									<input
										id="custom-paper"
										class="hex-input"
										type="text"
										maxlength="7"
										spellcheck="false"
										placeholder="#fffdf5"
										bind:value={customPaperHex}
									/>
									<button class="btn btn--tiny btn--primary" type="button" onclick={() => applyPaperColor(customPaperHex)}>
										换这张纸
									</button>
								</div>
							</div>
							<p class="panel-tip">纸张颜色会随日记一起保存，公开后所有访客都会看到同一张彩色纸。</p>
						{/if}
					</div>
				</div>
			{/if}

			<div class="write-footer">
				<span>✎ 直接打字，右边实时预览</span>
				<span>选中文字 → 点 ＋ 换颜色 / 字体 / 荧光笔</span>
			</div>
		</section>

		<section class="editor-pane editor-pane--preview" aria-label="实时预览" aria-busy={previewLoading}>
			<div class="pane-header">
				<span class="pane-label"><span class="pane-letter">B</span> 纸上的样子</span>
				<span class="pane-hint">{previewLoading ? "排版中…" : "实时预览"}</span>
			</div>
			<div class="paper-frame">
				<article
					class="paper-sheet prose"
					class:paper-sheet--dark={isDark}
					style={paperCssVars}
					aria-live="polite"
				>
					{#if previewError}
						<p class="preview-error" role="status">{previewError}</p>
					{:else if previewHtml}
						{@html previewHtml}
					{:else if previewLoading}
						<div class="preview-placeholder">
							<span class="preview-placeholder__star" aria-hidden="true">✦</span>
							<p>正在把文字排到纸上…</p>
						</div>
					{:else}
						<div class="preview-placeholder">
							<span class="preview-placeholder__star" aria-hidden="true">✦</span>
							<p>左边写下第一句话，<br />右边就会在这里出现。</p>
						</div>
					{/if}
				</article>
			</div>
		</section>
	</div>

	{#if saveMessage}
		<p class="editor-toast" data-kind={saveMessage.kind} role="status">{saveMessage.text}</p>
	{/if}

	{#if showGuide}
		<div class="modal-backdrop">
			<div class="guide-modal" role="dialog" aria-modal="true" aria-labelledby="guide-title">
				<header class="guide-modal__head">
					<div>
						<span class="eyebrow"><span class="eyebrow__dot"></span> MARKDOWN CHEATSHEET</span>
						<h2 id="guide-title">Markdown 小抄</h2>
					</div>
					<button class="btn btn--small btn--ghost" type="button" onclick={() => (showGuide = false)}>
						关闭 <kbd>Esc</kbd>
					</button>
				</header>
				<p class="guide-modal__intro">
					不用一次记住全部。点「插入」，对应的写法会出现在光标位置；也可以先选中左边文字，再点插入。
				</p>
				<div class="guide-grid">
					{#each guideItems as item (item.title)}
						<article class="guide-item">
							<div class="guide-item__head">
								<span class="guide-item__title">{item.title}</span>
								<button class="btn btn--tiny btn--primary" type="button" onclick={() => insertFromGuide(item)}>
									插入
								</button>
							</div>
							<code class="guide-item__syntax">{item.syntax}</code>
							<p>{item.description}</p>
						</article>
					{/each}
				</div>
				<footer class="guide-modal__foot">
					小提示：按 <kbd>Ctrl</kbd> + <kbd>S</kbd> 也可以随时保存。颜色、字体和背景都在左边的 ＋ 工具面板里设置。
				</footer>
			</div>
		</div>
	{/if}
</div>

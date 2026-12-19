<script lang="ts">
import { onMount, tick, untrack } from "svelte";
import { countWords, formatDateTime } from "@/lib/format";
import {
	HIGHLIGHT_COLORS,
	INK_COLORS,
	isDarkColor,
	normalizeHexColor,
} from "@/lib/palette";

type EditorStatus = "published" | "private";
type EditorEntry = {
	public_id: string;
	title: string;
	content: string;
	content_format?: "markdown" | "html";
	paper_color: string;
	status: EditorStatus;
	created_at: string;
	updated_at: string;
};
type SaveMessage = { kind: "success" | "error" | "info"; text: string };
type PaletteKind = "none" | "ink" | "highlight";
type BlockTag = "H1" | "H2" | "H3" | "P";

let {
	entry = null,
	userName = "写日记的人",
	initialHtml = "",
}: { entry?: EditorEntry | null; userName?: string; initialHtml?: string } = $props();

function makeSnapshot(html: string, title: string, paper: string, status: EditorStatus): string {
	return JSON.stringify({ title, content: html, paperColor: paper, status });
}

const initial = untrack(() => ({
	id: entry?.public_id ?? null,
	title: entry?.title ?? "",
	paperColor: entry?.paper_color ?? "#fffdf5",
	status: (entry?.status ?? "published") as EditorStatus,
	html: initialHtml ?? "",
	updatedAt: entry?.updated_at ?? null,
}));

let title = $state(initial.title);
let paperColor = $state(initial.paperColor);
let status = $state<EditorStatus>(initial.status);
let savedId = $state<string | null>(initial.id);
let lastSavedAt = $state<string | null>(initial.updatedAt);
let contentHtml = $state(initial.html);
let plainText = $state("");
let savedSnapshot = $state(
	makeSnapshot(initial.html, initial.title, initial.paperColor, initial.status),
);
let saving = $state(false);
let saveMessage = $state<SaveMessage | null>(null);

let editorEl = $state<HTMLDivElement>();
let toolbarEl = $state<HTMLDivElement>();
let toolbarVisible = $state(false);
let toolbarLeft = $state(0);
let toolbarTop = $state(0);
let activePalette = $state<PaletteKind>("none");
let selectedText = $state("");
let customInkHex = $state("#ff6b6b");
let customHighlightHex = $state("#f3ff5c");
let formatState = $state({
	bold: false,
	italic: false,
	underline: false,
	strike: false,
	block: "P" as BlockTag | string,
});

let savedRange: Range | null = null;
let updateFrame: number | null = null;

let currentSnapshot = $derived(makeSnapshot(contentHtml, title, paperColor, status));
let dirty = $derived(currentSnapshot !== savedSnapshot);
let wordCount = $derived(countWords(plainText));
let charCount = $derived(plainText.length);
let lineCount = $derived(plainText ? plainText.split("\n").length : 1);
let isDark = $derived(isDarkColor(paperColor));
let paperDotStyle = $derived(`background:${paperColor};${isDark ? "border-color:#f2eee1;" : ""}`);

function colorToHex(value: string): string | null {
	const trimmed = value.trim();
	if (!trimmed) return null;
	if (trimmed.startsWith("#")) return normalizeHexColor(trimmed);
	const match = trimmed.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
	if (!match) return null;
	const parts = [match[1], match[2], match[3]].map((part) =>
		Math.max(0, Math.min(255, Number(part)))
			.toString(16)
			.padStart(2, "0"),
	);
	return `#${parts.join("")}`;
}

function normalizeEditorHtml(root: HTMLElement): string {
	const clone = root.cloneNode(true) as HTMLElement;
	clone.querySelectorAll<HTMLElement>("[style]").forEach((element) => {
		const parts: string[] = [];
		const color = colorToHex(element.style.color);
		if (color) parts.push(`color:${color}`);
		const background = colorToHex(element.style.backgroundColor);
		if (background) parts.push(`background-color:${background}`);
		const fontFamily = element.style.fontFamily.trim();
		if (fontFamily) parts.push(`font-family:${fontFamily}`);
		const fontWeight = element.style.fontWeight.trim();
		if (fontWeight) parts.push(`font-weight:${fontWeight}`);
		const fontStyle = element.style.fontStyle.trim();
		if (fontStyle) parts.push(`font-style:${fontStyle}`);
		const textDecoration = element.style.textDecoration.trim();
		if (textDecoration) parts.push(`text-decoration:${textDecoration}`);
		if (parts.length) element.setAttribute("style", parts.join(";"));
		else element.removeAttribute("style");
	});
	return clone.innerHTML.trim();
}

function readEditorText(): string {
	if (!editorEl) return "";
	return (editorEl.innerText || "").replace(/\u00a0/g, " ").replace(/\n{3,}/g, "\n\n").trimEnd();
}

function readEditorHtml(): string {
	if (!editorEl) return "";
	const text = readEditorText();
	if (!text.trim()) return "";
	return normalizeEditorHtml(editorEl);
}

function refreshFromEditor(): void {
	if (!editorEl) return;
	plainText = readEditorText();
	contentHtml = readEditorHtml();
	editorEl.dataset.empty = plainText.trim() ? "false" : "true";
}

function currentBlockTag(): string {
	if (!editorEl) return "P";
	const selection = window.getSelection();
	if (!selection || selection.rangeCount === 0) return "P";
	let node: Node | null = selection.getRangeAt(0).startContainer;
	const blocks = ["H1", "H2", "H3", "H4", "H5", "H6", "P", "BLOCKQUOTE", "LI", "PRE", "DIV"];
	while (node && node !== editorEl) {
		if (node.nodeType === Node.ELEMENT_NODE) {
			const tag = (node as HTMLElement).tagName.toUpperCase();
			if (blocks.includes(tag)) return tag;
		}
		node = node.parentNode;
	}
	return "P";
}

function updateFormatState(): void {
	let block = "P";
	try {
		block = currentBlockTag();
	} catch {
		block = "P";
	}
	try {
		formatState = {
			bold: document.queryCommandState("bold"),
			italic: document.queryCommandState("italic"),
			underline: document.queryCommandState("underline"),
			strike: document.queryCommandState("strikeThrough"),
			block,
		};
	} catch {
		formatState = { bold: false, italic: false, underline: false, strike: false, block };
	}
}

function keepSelection(node: HTMLElement) {
	const preventMouseFocusLoss = (event: MouseEvent) => {
		if (event.button === 0) event.preventDefault();
	};
	node.addEventListener("mousedown", preventMouseFocusLoss);
	return {
		destroy() {
			node.removeEventListener("mousedown", preventMouseFocusLoss);
		},
	};
}

async function updateToolbar(): Promise<void> {
	if (updateFrame !== null) {
		cancelAnimationFrame(updateFrame);
		updateFrame = null;
	}
	const selection = window.getSelection();
	if (!editorEl || !selection || selection.rangeCount === 0 || selection.isCollapsed) {
		toolbarVisible = false;
		savedRange = null;
		selectedText = "";
		return;
	}
	const range = selection.getRangeAt(0);
	const inEditor = editorEl.contains(range.commonAncestorContainer);
	const text = range.toString();
	if (!inEditor || !text.trim()) {
		toolbarVisible = false;
		return;
	}
	savedRange = range.cloneRange();
	selectedText = text.replace(/\s+/g, " ").trim().slice(0, 24);
	updateFormatState();
	const initialRect = range.getBoundingClientRect();
	toolbarLeft = Math.round(initialRect.left);
	toolbarTop = Math.round(Math.max(10, initialRect.top - 12));
	toolbarVisible = true;
	await tick();
	if (!toolbarEl || !toolbarVisible) return;
	const width = toolbarEl.offsetWidth;
	const height = toolbarEl.offsetHeight;
	const rect = range.getBoundingClientRect();
	let left = rect.left + rect.width / 2 - width / 2;
	left = Math.max(10, Math.min(left, window.innerWidth - width - 10));
	let top = rect.top - height - 12;
	if (top < 10) top = rect.bottom + 12;
	if (top + height > window.innerHeight - 10) {
		top = Math.max(10, window.innerHeight - height - 10);
	}
	toolbarLeft = Math.round(left);
	toolbarTop = Math.round(top);
}

function scheduleToolbarUpdate(): void {
	if (updateFrame !== null) cancelAnimationFrame(updateFrame);
	updateFrame = requestAnimationFrame(() => {
		updateFrame = null;
		void updateToolbar();
	});
}

function handleSelectionChange(): void {
	const selection = window.getSelection();
	if (!editorEl || !selection) {
		toolbarVisible = false;
		return;
	}
	const anchor = selection.anchorNode;
	const focus = selection.focusNode;
	const withinEditor = Boolean(
		(anchor && editorEl.contains(anchor)) || (focus && editorEl.contains(focus)),
	);
	if (withinEditor) {
		if (toolbarVisible) activePalette = "none";
		scheduleToolbarUpdate();
	}
	else if (toolbarVisible) toolbarVisible = false;
}

function restoreSelection(): boolean {
	if (!editorEl || !savedRange) return false;
	if (!editorEl.contains(savedRange.commonAncestorContainer)) return false;
	editorEl.focus({ preventScroll: true });
	const selection = window.getSelection();
	if (!selection) return false;
	selection.removeAllRanges();
	selection.addRange(savedRange.cloneRange());
	return true;
}

function afterFormat(): void {
	refreshFromEditor();
	if (saveMessage?.kind === "error") saveMessage = null;
	window.setTimeout(() => {
		scheduleToolbarUpdate();
	}, 0);
}

function runCommand(command: string, value?: string): void {
	if (!restoreSelection()) return;
	document.execCommand("styleWithCSS", false, false);
	document.execCommand(command, false, value);
	afterFormat();
}

function toggleBlock(tag: "H1" | "H2" | "H3" | "BLOCKQUOTE"): void {
	if (!restoreSelection()) return;
	const current = currentBlockTag();
	document.execCommand("styleWithCSS", false, false);
	if (current === tag) document.execCommand("formatBlock", false, "p");
	else document.execCommand("formatBlock", false, tag.toLowerCase());
	afterFormat();
}

function applyColor(value: string, kind: "ink" | "highlight"): void {
	const color = normalizeHexColor(value);
	if (!color || !restoreSelection()) return;
	document.execCommand("styleWithCSS", false, true);
	const command = kind === "ink" ? "foreColor" : "hiliteColor";
	const applied = document.execCommand(command, false, color);
	if (!applied && kind === "highlight") {
		document.execCommand("backColor", false, color);
	}
	document.execCommand("styleWithCSS", false, false);
	activePalette = "none";
	afterFormat();
}

function clearFormatting(): void {
	if (!restoreSelection()) return;
	document.execCommand("removeFormat");
	const current = currentBlockTag();
	if (["H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE"].includes(current)) {
		document.execCommand("formatBlock", false, "p");
	}
	activePalette = "none";
	afterFormat();
}

function togglePalette(kind: Exclude<PaletteKind, "none">): void {
	activePalette = activePalette === kind ? "none" : kind;
	window.requestAnimationFrame(() => {
		void updateToolbar();
	});
}

function handleEditorInput(): void {
	refreshFromEditor();
	if (saveMessage?.kind === "error") saveMessage = null;
}

function handlePaste(event: ClipboardEvent): void {
	event.preventDefault();
	const text = event.clipboardData?.getData("text/plain") ?? "";
	if (!text) return;
	if (!restoreSelection()) {
		if (!editorEl) return;
		editorEl.focus();
	}
	const lines = text.replace(/\r\n?/g, "\n").split("\n");
	document.execCommand("styleWithCSS", false, false);
	lines.forEach((line, index) => {
		if (index > 0) document.execCommand("insertParagraph");
		if (line) document.execCommand("insertText", false, line);
	});
	afterFormat();
}

function deriveTitle(): string {
	const firstLine = (plainText || "")
		.split("\n")
		.map((line) => line.trim())
		.find(Boolean);
	return (firstLine || "无题").slice(0, 100);
}

async function save(): Promise<void> {
	if (saving) return;
	const html = readEditorHtml();
	if (!html) {
		saveMessage = { kind: "error", text: "先写下一点内容吧。" };
		editorEl?.focus();
		return;
	}
	const saveTitle = savedId && title.trim() ? title.trim() : deriveTitle();
	saving = true;
	saveMessage = { kind: "info", text: "正在把今天收进日记本…" };
	const wasNew = savedId === null;
	try {
		const target = savedId ? `/api/entries/${encodeURIComponent(savedId)}` : "/api/entries";
		const response = await fetch(target, {
			method: savedId ? "PUT" : "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				title: saveTitle,
				content: html,
				content_format: "html",
				paper_color: paperColor,
				status,
				style: { textColors: [], highlights: [], fontStyles: [] },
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
		paperColor = saved.paper_color;
		status = saved.status;
		savedId = saved.public_id;
		lastSavedAt = saved.updated_at;
		if (editorEl) {
			editorEl.innerHTML = saved.content;
			refreshFromEditor();
		}
		savedSnapshot = makeSnapshot(contentHtml, saved.title, saved.paper_color, saved.status);
		if (wasNew) {
			window.history.replaceState({}, "", `/studio/edit/${saved.public_id}`);
		}
		saveMessage = { kind: "success", text: "已保存 ✓ 今天的这一页收好了。" };
	} catch (error) {
		saveMessage = {
			kind: "error",
			text: error instanceof Error ? error.message : "保存失败，请稍后再试。",
		};
	} finally {
		saving = false;
	}
}

function confirmLeave(event: MouseEvent): void {
	if (dirty && !window.confirm("这篇日记还有没保存的修改，确定离开吗？")) {
		event.preventDefault();
	}
}

function handleKeydown(event: KeyboardEvent): void {
	if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
		event.preventDefault();
		void save();
		return;
	}
	if (event.key === "Escape" && toolbarVisible) {
		toolbarVisible = false;
	}
}

function handleBeforeUnload(event: BeforeUnloadEvent): void {
	if (dirty) {
		event.preventDefault();
		event.returnValue = "";
	}
}

function handleViewportChange(): void {
	if (toolbarVisible) scheduleToolbarUpdate();
}

onMount(() => {
	try {
		document.execCommand("defaultParagraphSeparator", false, "p");
	} catch {}
	if (editorEl) {
		editorEl.innerHTML = initial.html;
		refreshFromEditor();
		if (savedId) {
			savedSnapshot = makeSnapshot(contentHtml, title, paperColor, status);
		}
	}
	document.addEventListener("selectionchange", handleSelectionChange);
	window.addEventListener("scroll", handleViewportChange, true);
	window.addEventListener("resize", handleViewportChange);
	return () => {
		document.removeEventListener("selectionchange", handleSelectionChange);
		window.removeEventListener("scroll", handleViewportChange, true);
		window.removeEventListener("resize", handleViewportChange);
		if (updateFrame !== null) cancelAnimationFrame(updateFrame);
	};
});
</script>

<svelte:window onkeydown={handleKeydown} onbeforeunload={handleBeforeUnload} />

<div class="editor-shell">
	<header class="editor-topbar">
		<div class="editor-topbar__left">
			<a class="btn btn--small btn--ghost" href="/studio" onclick={confirmLeave}>
				<span aria-hidden="true">←</span> 私密日记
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

	<section class="editor-meta" aria-label="日记设置">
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
			<label class="paper-indicator" title="点击更换纸张颜色">
				<span class="paper-indicator__chip" style={paperDotStyle}></span>
				<span>当前纸张 <code>{paperColor.toUpperCase()}</code></span>
				<input
					class="paper-picker-input"
					type="color"
					aria-label="选择纸张颜色"
					value={normalizeHexColor(paperColor) ?? "#fffdf5"}
					oninput={(event) => (paperColor = event.currentTarget.value)}
				/>
			</label>
			<div class="editor-counts" aria-live="polite">
				<span><strong>{wordCount}</strong> 字</span>
				<span><strong>{charCount}</strong> 字符</span>
				<span><strong>{lineCount}</strong> 行</span>
			</div>
		</div>
	</section>

	<div class="editor-single">
		<section class="editor-pane editor-pane--write editor-composer" aria-label="日记编辑区">
			<div class="pane-header">
				<span class="pane-label"><span class="pane-letter">A</span> 写下今天</span>
				<span class="pane-hint">选中文字，弹出格式工具</span>
			</div>
			<div
				bind:this={editorEl}
				class="rich-editor prose"
				contenteditable="true"
				role="textbox"
				aria-multiline="true"
				aria-label="日记正文"
				spellcheck="true"
				data-empty="true"
				data-placeholder="开始写今天的日记……选中文字可以设置标题、加粗、颜色等样式。"
				oninput={handleEditorInput}
				onpaste={handlePaste}
			></div>
			<div class="write-footer">
				<span>✎ 直接打字，写完点保存</span>
				<span>选中文字 → 弹出标题、加粗、颜色工具</span>
			</div>
		</section>
	</div>

	{#if toolbarVisible}
		<div
			bind:this={toolbarEl}
			class="selection-toolbar"
			role="toolbar"
			aria-label={`文字格式工具${selectedText ? `：${selectedText}` : ""}`}
			style={`left:${toolbarLeft}px; top:${toolbarTop}px`}
			use:keepSelection
		>
			<div class="selection-toolbar__row">
				<button
					type="button"
					class="tool-btn"
					class:tool-btn--active={formatState.block === "H1"}
					title="一级标题"
					aria-label="一级标题"
					onclick={() => toggleBlock("H1")}>H1</button
				>
				<button
					type="button"
					class="tool-btn"
					class:tool-btn--active={formatState.block === "H2"}
					title="二级标题"
					aria-label="二级标题"
					onclick={() => toggleBlock("H2")}>H2</button
				>
				<button
					type="button"
					class="tool-btn"
					class:tool-btn--active={formatState.block === "H3"}
					title="三级标题"
					aria-label="三级标题"
					onclick={() => toggleBlock("H3")}>H3</button
				>
				<span class="selection-toolbar__divider" aria-hidden="true"></span>
				<button
					type="button"
					class="tool-btn tool-btn--bold"
					class:tool-btn--active={formatState.bold}
					title="加粗"
					aria-label="加粗"
					aria-pressed={formatState.bold}
					onclick={() => runCommand("bold")}>B</button
				>
				<button
					type="button"
					class="tool-btn tool-btn--italic"
					class:tool-btn--active={formatState.italic}
					title="斜体"
					aria-label="斜体"
					aria-pressed={formatState.italic}
					onclick={() => runCommand("italic")}>I</button
				>
				<button
					type="button"
					class="tool-btn tool-btn--underline"
					class:tool-btn--active={formatState.underline}
					title="下划线"
					aria-label="下划线"
					aria-pressed={formatState.underline}
					onclick={() => runCommand("underline")}>U</button
				>
				<button
					type="button"
					class="tool-btn tool-btn--strike"
					class:tool-btn--active={formatState.strike}
					title="删除线"
					aria-label="删除线"
					aria-pressed={formatState.strike}
					onclick={() => runCommand("strikeThrough")}>S</button
				>
				<span class="selection-toolbar__divider" aria-hidden="true"></span>
				<button
					type="button"
					class="tool-btn tool-btn--text"
					class:tool-btn--active={activePalette === "ink"}
					title="字体颜色"
					aria-label="字体颜色"
					aria-expanded={activePalette === "ink"}
					onclick={() => togglePalette("ink")}>字色</button
				>
				<button
					type="button"
					class="tool-btn tool-btn--text"
					class:tool-btn--active={activePalette === "highlight"}
					title="背景颜色"
					aria-label="背景颜色"
					aria-expanded={activePalette === "highlight"}
					onclick={() => togglePalette("highlight")}>背景</button
				>
				<span class="selection-toolbar__divider" aria-hidden="true"></span>
				<button
					type="button"
					class="tool-btn tool-btn--text"
					class:tool-btn--active={formatState.block === "BLOCKQUOTE"}
					title="引用"
					aria-label="引用"
					aria-pressed={formatState.block === "BLOCKQUOTE"}
					onclick={() => toggleBlock("BLOCKQUOTE")}>引用</button
				>
				<button
					type="button"
					class="tool-btn tool-btn--text"
					title="无序列表"
					aria-label="无序列表"
					onclick={() => runCommand("insertUnorderedList")}>列表</button
				>
				<button
					type="button"
					class="tool-btn tool-btn--text"
					title="有序列表"
					aria-label="有序列表"
					onclick={() => runCommand("insertOrderedList")}>有序</button
				>
				<button
					type="button"
					class="tool-btn tool-btn--text tool-btn--muted"
					title="清除选中文字的格式"
					aria-label="清除格式"
					onclick={clearFormatting}>清除</button
				>
			</div>
			{#if activePalette === "ink"}
				<div class="selection-toolbar__palette">
					{#each INK_COLORS as swatch (swatch.value)}
						<button
							type="button"
							class="tool-swatch"
							style={`background:${swatch.value}`}
							title={`文字颜色：${swatch.name}`}
							aria-label={`文字颜色：${swatch.name}`}
							onclick={() => applyColor(swatch.value, "ink")}
						></button>
					{/each}
					<input
						class="tool-color-input"
						type="color"
						aria-label="自定义文字颜色"
						bind:value={customInkHex}
					/>
					<button
						type="button"
						class="tool-btn tool-btn--text"
						onclick={() => applyColor(customInkHex, "ink")}>应用</button
					>
				</div>
			{:else if activePalette === "highlight"}
				<div class="selection-toolbar__palette">
					{#each HIGHLIGHT_COLORS as swatch (swatch.value)}
						<button
							type="button"
							class="tool-swatch"
							style={`background:${swatch.value}`}
							title={`背景颜色：${swatch.name}`}
							aria-label={`背景颜色：${swatch.name}`}
							onclick={() => applyColor(swatch.value, "highlight")}
						></button>
					{/each}
					<input
						class="tool-color-input"
						type="color"
						aria-label="自定义背景颜色"
						bind:value={customHighlightHex}
					/>
					<button
						type="button"
						class="tool-btn tool-btn--text"
						onclick={() => applyColor(customHighlightHex, "highlight")}>应用</button
					>
				</div>
			{/if}
		</div>
	{/if}

	{#if saveMessage}
		<p class="editor-toast" data-kind={saveMessage.kind} role="status">{saveMessage.text}</p>
	{/if}
</div>

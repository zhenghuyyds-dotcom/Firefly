<script lang="ts">
import { onMount, tick, untrack } from "svelte";
import { countWords, formatDateTime } from "@/lib/format";
import { getDictionary, type Locale } from "@/lib/i18n";
import {
	DEFAULT_PAPER_COLOR,
	FONT_FAMILY_CSS,
	FONT_STYLES,
	type FontStyleValue,
	HIGHLIGHT_COLORS,
	INK_COLORS,
	isDarkColor,
	normalizeHexColor,
	PAPER_COLORS,
} from "@/lib/palette";
import {
	convertPastedHtml,
	normalizeCssColor,
	plainTextToEditorHtml,
	plainTextToInlineHtml,
	safeLinkHref,
} from "@/lib/pasted-html";

type EditorEntry = {
	public_id: string;
	title: string;
	content: string;
	content_format?: "markdown" | "html";
	diary_date?: string;
	weather?: string;
	folder_id?: number | null;
	paper_color: string;
	created_at: string;
	updated_at: string;
};
type SaveMessage = { kind: "success" | "error" | "info"; text: string };
type EditorFolder = { id: number; name: string };
type PaletteKind = "none" | "ink" | "highlight" | "font";
type BlockTag = "H1" | "H2" | "H3" | "P";
type DropPosition = "before" | "after";
type OutlineItem = { id: string; level: number; text: string };
type InsertCommandGroup = "basic" | "advanced" | "media";
type InsertUrlCommand = "video" | "audio" | "bookmark";
type ShareBusy = "save" | "create" | "regenerate" | "disable" | null;
type SharePayload = {
	ok?: boolean;
	enabled?: boolean;
	token?: string | null;
	path?: string | null;
	url?: string | null;
	error?: string;
};
type InsertCommandId =
	| "text"
	| "h1"
	| "h2"
	| "h3"
	| "bullets"
	| "numbers"
	| "todo"
	| "quote"
	| "callout"
	| "toggle"
	| "code"
	| "divider"
	| "table"
	| "equation"
	| "date"
	| "image"
	| "file"
	| InsertUrlCommand;
type InsertCommandDef = {
	id: InsertCommandId;
	group: InsertCommandGroup;
	icon: string;
	label: string;
	hint: string;
	keywords: string;
};
const OUTLINE_HEADING_SELECTOR = "h1, h2, h3, h4, h5, h6";
const OUTLINE_WIDE_QUERY = "(min-width: 1320px)";
const SAFE_FONT_FAMILY_RE = /^[A-Za-z0-9\s,'"-]+$/;
const INSERT_URL_COMMANDS = new Set<InsertUrlCommand>(["video", "audio", "bookmark"]);
const EXTRA_BLOCK_CONTENT_SELECTOR =
	"video, audio, hr, table, details, .diary-callout, .diary-bookmark, .diary-equation, .diary-media-embed";
const EDITOR_MEDIA_SELECTOR = `img[data-media-id], figure[data-attachment-id], ${EXTRA_BLOCK_CONTENT_SELECTOR}`;
const AUTO_SAVE_DELAY_MS = 1000;
const AUTO_SAVE_RETRY_MS = 6000;
const MAX_IMAGE_INPUT_BYTES = 24 * 1024 * 1024;
const MAX_IMAGE_OUTPUT_SIDE = 2000;
const MAX_IMAGE_DIRECT_BYTES = 1.2 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const TOP_LEVEL_BLOCK_TAGS = new Set([
	"P",
	"DIV",
	"H1",
	"H2",
	"H3",
	"H4",
	"H5",
	"H6",
	"BLOCKQUOTE",
	"UL",
	"OL",
	"PRE",
	"HR",
	"TABLE",
	"FIGURE",
	"DETAILS",
]);
const REMOVABLE_EMPTY_BLOCK_TAGS = new Set([
	"P",
	"DIV",
	"H1",
	"H2",
	"H3",
	"H4",
	"H5",
	"H6",
	"BLOCKQUOTE",
	"UL",
	"OL",
]);

let {
	entry = null,
	userName = "",
	initialHtml = "",
	folders = [],
	initialFolderId = null,
	initialPaperColor = "",
	defaultPaperColor = DEFAULT_PAPER_COLOR,
	locale = "zh",
}: {
	entry?: EditorEntry | null;
	userName?: string;
	initialHtml?: string;
	folders?: EditorFolder[];
	initialFolderId?: number | null;
	initialPaperColor?: string;
	defaultPaperColor?: string;
	locale?: Locale;
} = $props();
const dict = $derived(getDictionary(locale));
const t = $derived(dict.editor);
const shareT = $derived(dict.share);
const displayUserName = $derived(userName || t.defaultAuthor);

function swatchName(swatch: { name: string; nameEn: string }): string {
	return locale === "en" ? swatch.nameEn : swatch.name;
}

function fontName(style: { value: FontStyleValue }): string {
	return t.fontStyles[style.value];
}

function fontSample(sample: string): string {
	return locale === "en" ? "Aa" : sample;
}

function makeSnapshot(
	html: string,
	title: string,
	diaryDate: string,
	weather: string,
	folderValue: string,
	paper: string,
): string {
	return JSON.stringify({
		title,
		diaryDate,
		weather,
		folderValue,
		content: html,
		paperColor: paper,
	});
}

const initial = untrack(() => ({
	id: entry?.public_id ?? null,
	title: entry?.title ?? "",
	diaryDate: entry?.diary_date ?? "",
	weather: entry?.weather ?? "",
	folderId: entry?.folder_id ?? initialFolderId ?? null,
	paperColor: entry?.paper_color ?? normalizeHexColor(initialPaperColor) ?? DEFAULT_PAPER_COLOR,
	html: initialHtml ?? "",
	updatedAt: entry?.updated_at ?? null,
}));

let title = $state(initial.title);
let entryDate = $state(initial.diaryDate);
let weather = $state(initial.weather);
let folderValue = $state(initial.folderId !== null ? String(initial.folderId) : "");
let folderOptions = $derived([
	{ value: "", label: dict.common.uncategorized },
	...folders.map((folder) => ({ value: String(folder.id), label: folder.name })),
]);
let currentFolderLabel = $derived(
	folderOptions.find((option) => option.value === folderValue)?.label ?? dict.common.uncategorized,
);
let paperColor = $state(initial.paperColor);
let savedId = $state<string | null>(initial.id);
let lastSavedAt = $state<string | null>(initial.updatedAt);
let contentHtml = $state(initial.html);
let plainText = $state("");
let savedSnapshot = $state(
	makeSnapshot(
		initial.html,
		initial.title,
		initial.diaryDate,
		initial.weather,
		folderValue,
		initial.paperColor,
	),
);
let saving = $state(false);
let saveMessage = $state<SaveMessage | null>(null);
let editorReady = $state(false);
let saveFailed = $state(false);
let paperMenuOpen = $state(false);
let folderMenuOpen = $state(false);
let folderTriggerEl = $state<HTMLButtonElement | null>(null);
let folderMenuEl = $state<HTMLDivElement | null>(null);
let weatherMenuOpen = $state(false);
let weatherActiveIndex = $state(-1);
let weatherInputEl = $state<HTMLInputElement | null>(null);
let pinnedColor = $state(
	untrack(() => normalizeHexColor(defaultPaperColor) ?? DEFAULT_PAPER_COLOR),
);
let pinBusy = $state(false);
let imageBusy = $state(false);
let selectedImageId = $state<string | null>(null);
let imageRemoveLeft = $state(0);
let imageRemoveTop = $state(0);
let imageToolbarLeft = $state(0);
let imageToolbarTop = $state(0);
let imageHandleLeft = $state(0);
let imageHandleTop = $state(0);
let imageAlign = $state<"left" | "center" | "right">("center");
let imageHasCustomWidth = $state(false);
let imageResizing = $state(false);
let imageResizePercent = $state(0);
let fileInputEl = $state<HTMLInputElement | null>(null);
let headerImageBtnEl = $state<HTMLButtonElement | null>(null);
let showImageFab = $state(false);
let attachmentBusy = $state(false);
let attachmentInputEl = $state<HTMLInputElement | null>(null);
let attachmentDownloadingId = $state<string | null>(null);
let fileDragActive = $state(false);
let shareOpen = $state(false);
let shareLoading = $state(false);
let shareBusy = $state<ShareBusy>(null);
let shareEnabled = $state(false);
let shareUrl = $state("");
let shareError = $state("");
let shareNotice = $state("");
let shareCopied = $state(false);
let shareDialogEl = $state<HTMLDivElement | null>(null);
let shareTriggerEl = $state<HTMLButtonElement | null>(null);
let shareInputEl = $state<HTMLInputElement | null>(null);

let paneEl = $state<HTMLElement>();
let editorEl = $state<HTMLDivElement>();
let toolbarEl = $state<HTMLDivElement>();
let toolbarVisible = $state(false);
let toolbarLeft = $state(0);
let toolbarTop = $state(0);
let activePalette = $state<PaletteKind>("none");
let selectedText = $state("");
let customInkHex = $state("#ff6b6b");
let customHighlightHex = $state("#f3ff5c");
let blockIndex = $state(-1);
let blockCount = $state(1);
let blockRailTop = $state(0);
let blockRailLeft = $state(12);
let blockRailVisible = $state(false);
let blockRailNested = $state(false);
let blockRailEl = $state<HTMLDivElement | null>(null);
let blockContainerEl: HTMLElement | null = null;
let blockMenuOpen = $state(false);
let blockMenuEl = $state<HTMLDivElement | null>(null);
let blockMenuTop = $state<number | null>(null);
let blockMenuLeft = $state<number | null>(null);
let blockInsertOpen = $state(false);
let blockInsertQuery = $state("");
let blockInsertActive = $state(0);
let blockInsertUrlMode = $state<InsertUrlCommand | null>(null);
let blockInsertUrl = $state("");
let blockInsertError = $state("");
let blockInsertSearchEl = $state<HTMLInputElement | null>(null);
let blockInsertUrlEl = $state<HTMLInputElement | null>(null);
let blockInsertMenuEl = $state<HTMLDivElement | null>(null);
let blockInsertMenuTop = $state<number | null>(null);
let blockInsertMenuLeft = $state<number | null>(null);
let blockInsertMenuMaxHeight = $state<number | null>(null);
let draggingBlockIndex = $state(-1);
let draggingBlockContainerEl: HTMLElement | null = null;
let dropTargetIndex = $state(-1);
let dropPosition = $state<DropPosition | null>(null);
let dropIndicatorTop = $state(0);
let dropIndicatorLeft = $state(72);
let dropIndicatorRight = $state(22);
let outlineItems = $state<OutlineItem[]>([]);
let outlineActiveIndex = $state(-1);
let outlineOpen = $state(false);
let outlineWide = $state(false);
let outlineEl = $state<HTMLElement | null>(null);
let outlineFabEl = $state<HTMLButtonElement | null>(null);
let formatState = $state({
	bold: false,
	italic: false,
	underline: false,
	strike: false,
	block: "P" as BlockTag | string,
	task: false,
});
let insertCommands = $derived(insertCommandDefs());
let filteredInsertCommands = $derived(filterInsertCommands(insertCommands, blockInsertQuery));

let savedRange: Range | null = null;
let updateFrame: number | null = null;
let outlineFrame: number | null = null;
let outlineScrollLockUntil = 0;
let saveInFlight: Promise<void> | null = null;
let autoSaveTimer: number | null = null;
let imageAnchorBlock: HTMLElement | null = null;
let imageTargetRange: Range | null = null;
let shareCopyTimer: number | null = null;

let currentSnapshot = $derived(
	makeSnapshot(contentHtml, title, entryDate, weather, folderValue, paperColor),
);
let dirty = $derived(currentSnapshot !== savedSnapshot);
let wordCount = $derived(countWords(plainText));
let charCount = $derived(plainText.length);
let lineCount = $derived(plainText ? plainText.split("\n").length : 1);
let isDark = $derived(isDarkColor(paperColor));
let paperDotStyle = $derived(`background:${paperColor};${isDark ? "border-color:#f2eee1;" : ""}`);
let paperInk = $derived(isDark ? "#fffdf5" : "#1b1b1b");
let paperMuted = $derived(isDark ? "rgba(255,253,245,.68)" : "rgba(27,27,27,.64)");
let paperRule = $derived(isDark ? "rgba(255,253,245,.2)" : "rgba(27,27,27,.18)");
let paperSoft = $derived(isDark ? "rgba(255,253,245,.09)" : "rgba(27,27,27,.06)");
let editorPaperVars = $derived(
	`--paper:${paperColor};--paper-ink:${paperInk};--paper-muted:${paperMuted};--paper-rule:${paperRule};--paper-soft:${paperSoft}`,
);
let editorPaperStyle = $derived(
	`${editorPaperVars};background-color:${paperColor};background-image:radial-gradient(${paperRule} 1px, transparent 1px);background-size:25px 25px;color:${paperInk}`,
);

function normalizeTopLevelBlocks(root: HTMLElement): void {
	const fragment = document.createDocumentFragment();
	let inlineNodes: Node[] = [];
	const flushInline = () => {
		if (!inlineNodes.length) return;
		const meaningful = inlineNodes.some(
			(node) => node.nodeType !== Node.TEXT_NODE || Boolean((node.textContent || "").trim()),
		);
		if (meaningful) {
			const paragraph = document.createElement("p");
			for (const node of inlineNodes) paragraph.appendChild(node);
			fragment.appendChild(paragraph);
		}
		inlineNodes = [];
	};
	for (const child of Array.from(root.childNodes)) {
		if (
			child.nodeType === Node.ELEMENT_NODE &&
			TOP_LEVEL_BLOCK_TAGS.has((child as HTMLElement).tagName)
		) {
			flushInline();
			if (
				REMOVABLE_EMPTY_BLOCK_TAGS.has((child as HTMLElement).tagName) &&
				!nodeHasVisibleContent(child)
			) {
				continue;
			}
			fragment.appendChild(child);
		} else if (child.nodeType === Node.TEXT_NODE && !(child.textContent || "").trim()) {
			if (inlineNodes.length) inlineNodes.push(child);
		} else {
			inlineNodes.push(child);
		}
	}
	flushInline();
	root.replaceChildren(fragment);
}

function isToggleBody(element: Element | null): element is HTMLElement {
	return (
		element instanceof HTMLElement &&
		element.tagName === "DIV" &&
		element.parentElement instanceof HTMLElement &&
		element.parentElement.matches("details.diary-toggle")
	);
}

function blocksForContainer(container: HTMLElement | null): HTMLElement[] {
	if (!container) return [];
	return Array.from(container.children).filter(
		(child): child is HTMLElement => child instanceof HTMLElement,
	);
}

function activeBlockContainer(): HTMLElement | null {
	if (!editorEl) return null;
	if (blockContainerEl && blockContainerEl !== editorEl) {
		if (isToggleBody(blockContainerEl) && editorEl.contains(blockContainerEl)) {
			return blockContainerEl;
		}
		blockContainerEl = null;
	}
	return editorEl;
}

function activeBlocks(): HTMLElement[] {
	return blocksForContainer(activeBlockContainer());
}

function blockContainerForNode(node: Node | null): HTMLElement | null {
	if (!editorEl || !node || (node !== editorEl && !editorEl.contains(node))) return null;
	let current: Node | null = node;
	while (current && current !== editorEl) {
		if (current instanceof HTMLElement && isToggleBody(current)) return current;
		current = current.parentNode;
	}
	return editorEl;
}

function closestBlockInContainer(container: HTMLElement, start: Node | null): HTMLElement | null {
	if (!start || (start !== container && !container.contains(start))) return null;
	let node: Node | null = start;
	while (node && node.parentNode !== container) node = node.parentNode;
	return node instanceof HTMLElement && node.parentElement === container ? node : null;
}

function blockLocationForNode(
	start: Node | null,
): { container: HTMLElement; block: HTMLElement; index: number } | null {
	const container = blockContainerForNode(start);
	if (!container) return null;
	const block = closestBlockInContainer(container, start);
	if (!block) return null;
	const index = blocksForContainer(container).indexOf(block);
	return index >= 0 ? { container, block, index } : null;
}

function normalizeToggleBodies(root: HTMLElement): void {
	root.querySelectorAll<HTMLElement>("details.diary-toggle > div").forEach((body) => {
		normalizeTopLevelBlocks(body);
		if (!body.children.length) body.innerHTML = "<p><br></p>";
	});
}

function ensureEditorHasBlock(root: HTMLElement): void {
	normalizeTopLevelBlocks(root);
	if (!root.children.length) root.innerHTML = "<p><br></p>";
}

function normalizeEditorHtml(root: HTMLElement): string {
	const clone = root.cloneNode(true) as HTMLElement;
	normalizeTopLevelBlocks(clone);
	normalizeToggleBodies(clone);
	clone.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((input) => {
		if (input.checked) input.setAttribute("checked", "");
		else input.removeAttribute("checked");
		input.removeAttribute("disabled");
		input.removeAttribute("contenteditable");
	});
	clone.querySelectorAll("[contenteditable]").forEach((element) => element.removeAttribute("contenteditable"));
	clone.querySelectorAll<HTMLElement>("figure[data-media-id]").forEach((figure) => {
		figure.classList.add("diary-figure");
		figure.removeAttribute("draggable");
		const align = figure.dataset.align;
		figure.dataset.align = align === "left" || align === "right" ? align : "center";
		const width = Number.parseInt(figure.dataset.width ?? "", 10);
		if (Number.isFinite(width) && width >= 12 && width <= 100) {
			figure.dataset.width = String(width);
			figure.style.width = `${width}%`;
		} else {
			figure.removeAttribute("data-width");
			figure.style.removeProperty("width");
		}
	});
	clone.querySelectorAll<HTMLElement>("figure[data-attachment-id]").forEach((figure) => {
		const id = figure.dataset.attachmentId ?? "";
		if (!/^[a-f0-9]{24}$/.test(id)) {
			figure.remove();
			return;
		}
		figure.className = "diary-attachment";
		figure.removeAttribute("draggable");
		figure.removeAttribute("style");
	});
	clone.querySelectorAll<HTMLElement>("figure[data-media-id] img, img[data-media-id]").forEach((img) => {
		img.removeAttribute("draggable");
	});
	clone.querySelectorAll("[class]").forEach((element) => {
		if (!element.getAttribute("class")?.trim()) element.removeAttribute("class");
	});
	clone.querySelectorAll<HTMLElement>("[style]").forEach((element) => {
		const parts: string[] = [];
		if (element.matches("figure[data-media-id]")) {
			const width = Number.parseInt(element.dataset.width ?? "", 10);
			if (Number.isFinite(width) && width >= 12 && width <= 100) parts.push(`width:${width}%`);
		}
		const color = normalizeCssColor(element.style.color);
		if (color) parts.push(`color:${color}`);
		const background = normalizeCssColor(element.style.backgroundColor);
		if (background) parts.push(`background-color:${background}`);
		const fontFamily = element.style.fontFamily.trim();
		if (fontFamily && SAFE_FONT_FAMILY_RE.test(fontFamily)) parts.push(`font-family:${fontFamily}`);
		const fontWeight = element.style.fontWeight.trim().toLowerCase();
		if (/^(normal|bold|bolder|lighter|[1-9]00)$/.test(fontWeight)) parts.push(`font-weight:${fontWeight}`);
		const fontStyle = element.style.fontStyle.trim().toLowerCase();
		if (/^(normal|italic|oblique)$/.test(fontStyle)) parts.push(`font-style:${fontStyle}`);
		const decorationRaw = (element.style.textDecorationLine || element.style.textDecoration || "").toLowerCase();
		const hasUnderline = decorationRaw.includes("underline");
		const hasLineThrough = decorationRaw.includes("line-through");
		let textDecoration = "";
		if (hasUnderline && hasLineThrough) textDecoration = "underline line-through";
		else if (hasUnderline) textDecoration = "underline";
		else if (hasLineThrough) textDecoration = "line-through";
		if (textDecoration) parts.push(`text-decoration:${textDecoration}`);
		if (parts.length) element.setAttribute("style", parts.join(";"));
		else element.removeAttribute("style");
	});
	return clone.innerHTML.trim();
}

function prepareEditorInputs(root: HTMLElement): void {
	normalizeToggleBodies(root);
	root.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((input) => {
		input.disabled = false;
		input.removeAttribute("disabled");
		if (input.checked) input.setAttribute("checked", "");
		else input.removeAttribute("checked");
	});
	root.querySelectorAll<HTMLElement>("figure[data-media-id]").forEach((figure) => {
		figure.classList.add("diary-figure");
		figure.setAttribute("contenteditable", "false");
		if (figure.dataset.align !== "left" && figure.dataset.align !== "right") {
			figure.dataset.align = "center";
		}
	});
	root.querySelectorAll<HTMLElement>("figure[data-attachment-id]").forEach((figure) => {
		figure.className = "diary-attachment";
		figure.setAttribute("contenteditable", "false");
	});
	root.querySelectorAll<HTMLMediaElement>("video, audio").forEach((media) => {
		media.setAttribute("contenteditable", "false");
		media.controls = true;
	});
	root.querySelectorAll<HTMLImageElement>("figure[data-media-id] img, img[data-media-id]").forEach((img) => {
		img.draggable = false;
	});
}

function readEditorText(): string {
	if (!editorEl) return "";
	return (editorEl.innerText || "")
		.replace(/\u00a0/g, " ")
		.replace(/\n{3,}/g, "\n\n")
		.trimEnd();
}

function readEditorHtml(): string {
	if (!editorEl) return "";
	const text = readEditorText();
	const hasMedia = Boolean(editorEl.querySelector(EDITOR_MEDIA_SELECTOR));
	if (!text.trim() && !hasMedia) return "";
	return normalizeEditorHtml(editorEl);
}

function refreshFromEditor(): void {
	if (!editorEl) return;
	editorEl.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((input) => {
		if (input.checked) input.setAttribute("checked", "");
		else input.removeAttribute("checked");
	});
	plainText = readEditorText();
	contentHtml = readEditorHtml();
	const hasMedia = Boolean(editorEl.querySelector(EDITOR_MEDIA_SELECTOR));
	editorEl.dataset.empty = plainText.trim() || hasMedia ? "false" : "true";
	if (selectedImageId && !editorEl.querySelector(`figure[data-media-id="${selectedImageId}"]`)) {
		selectedImageId = null;
	}
	const container = activeBlockContainer() ?? editorEl;
	blockCount = blocksForContainer(container).length;
	if (blockIndex >= blockCount) {
		blockIndex = blockCount - 1;
		blockMenuOpen = false;
		closeBlockInsertMenu();
	}
	if (blockRailVisible && blockIndex >= 0) updateBlockRailForIndex(blockIndex);
	refreshOutline();
}

function resetSelectedImage(): void {
	selectedImageId = null;
	editorEl?.querySelectorAll("figure.diary-figure--selected").forEach((element) => {
		element.classList.remove("diary-figure--selected");
	});
}

function selectedImageFigure(): HTMLElement | null {
	if (!editorEl || !selectedImageId) return null;
	return editorEl.querySelector<HTMLElement>(`figure[data-media-id="${selectedImageId}"]`);
}

function updateImageSelectionLayout(): void {
	const figure = selectedImageFigure();
	if (!figure) return;
	const rect = figure.getBoundingClientRect();
	const imgRect = figure.querySelector("img")?.getBoundingClientRect() ?? rect;
	const removeSize = 34;
	imageRemoveLeft = Math.round(
		Math.max(8, Math.min(window.innerWidth - removeSize - 8, imgRect.right - removeSize - 8)),
	);
	imageRemoveTop = Math.round(Math.max(8, imgRect.top + 8));
	imageHandleLeft = Math.round(Math.max(12, Math.min(window.innerWidth - 12, imgRect.right)));
	imageHandleTop = Math.round(
		Math.max(30, Math.min(window.innerHeight - 30, imgRect.top + imgRect.height / 2)),
	);
	const toolbarSafeWidth = 220;
	imageToolbarLeft = Math.round(
		Math.max(8, Math.min(window.innerWidth - toolbarSafeWidth - 8, imgRect.left)),
	);
	const above = imgRect.top - 46;
	imageToolbarTop = Math.round(
		above >= 8 ? above : Math.max(8, Math.min(window.innerHeight - 46, imgRect.top + 8)),
	);
}

function showImageRemoveButton(figure: HTMLElement): void {
	selectedImageId = figure.dataset.mediaId ?? null;
	const align = figure.dataset.align;
	imageAlign = align === "left" || align === "right" ? align : "center";
	imageHasCustomWidth = Boolean(figure.dataset.width);
	editorEl?.querySelectorAll("figure.diary-figure--selected").forEach((element) => {
		element.classList.remove("diary-figure--selected");
	});
	figure.classList.add("diary-figure--selected");
	updateImageSelectionLayout();
}

function setImageAlign(align: "left" | "center" | "right"): void {
	const figure = selectedImageFigure();
	if (!figure) return;
	figure.dataset.align = align;
	imageAlign = align;
	refreshFromEditor();
	updateImageSelectionLayout();
}

function resetImageSize(): void {
	const figure = selectedImageFigure();
	if (!figure) return;
	figure.removeAttribute("data-width");
	figure.style.removeProperty("width");
	imageHasCustomWidth = false;
	refreshFromEditor();
	updateImageSelectionLayout();
}

function startImageResize(event: PointerEvent): void {
	const figure = selectedImageFigure();
	const img = figure?.querySelector("img");
	if (!figure || !img || !editorEl) return;
	event.preventDefault();
	event.stopPropagation();
	const imgRect = img.getBoundingClientRect();
	const editorStyle = getComputedStyle(editorEl);
	const figureStyle = getComputedStyle(figure);
	const contentWidth =
		editorEl.clientWidth -
		parseFloat(editorStyle.paddingLeft || "0") -
		parseFloat(editorStyle.paddingRight || "0");
	if (contentWidth <= 0) return;
	const extraWidth =
		parseFloat(figureStyle.paddingLeft || "0") +
		parseFloat(figureStyle.paddingRight || "0") +
		parseFloat(figureStyle.borderLeftWidth || "0") +
		parseFloat(figureStyle.borderRightWidth || "0");
	const startWidth = imgRect.width;
	const startX = event.clientX;
	const minPercent = Math.max(12, Math.min(100, ((80 + extraWidth) / contentWidth) * 100));
	const previousUserSelect = document.body.style.userSelect;
	document.body.style.userSelect = "none";
	imageResizing = true;
	imageResizePercent = Math.round(((startWidth + extraWidth) / contentWidth) * 100);
	imageHasCustomWidth = true;
	const onMove = (moveEvent: PointerEvent) => {
		const delta = moveEvent.clientX - startX;
		const percent = Math.max(
			minPercent,
			Math.min(100, ((startWidth + delta + extraWidth) / contentWidth) * 100),
		);
		const rounded = Math.round(percent);
		figure.dataset.width = String(rounded);
		figure.style.width = `${rounded}%`;
		imageResizePercent = rounded;
		updateImageSelectionLayout();
	};
	const onEnd = () => {
		window.removeEventListener("pointermove", onMove);
		window.removeEventListener("pointerup", onEnd);
		window.removeEventListener("pointercancel", onEnd);
		document.body.style.userSelect = previousUserSelect;
		imageResizing = false;
		refreshFromEditor();
		updateImageSelectionLayout();
	};
	window.addEventListener("pointermove", onMove);
	window.addEventListener("pointerup", onEnd);
	window.addEventListener("pointercancel", onEnd);
}

function handleEditorImageClick(event: MouseEvent): boolean {
	const target = event.target instanceof Element ? event.target : null;
	const figure = target?.closest("figure[data-media-id]") as HTMLElement | null;
	if (!figure || !editorEl?.contains(figure)) return false;
	showImageRemoveButton(figure);
	return true;
}

async function prepareImageFile(file: File): Promise<File> {
	if (file.type && !ALLOWED_IMAGE_TYPES.has(file.type)) throw new Error(t.imageBadType);
	if (file.size > MAX_IMAGE_INPUT_BYTES) throw new Error(t.imageTooLarge);
	if (file.size === 0) throw new Error(t.imageBadType);
	if (file.type === "image/gif") {
		if (file.size > 8 * 1024 * 1024) throw new Error(t.imageTooLarge);
		return file;
	}
	let bitmap: ImageBitmap;
	try {
		bitmap = await createImageBitmap(file);
	} catch {
		throw new Error(t.imageBadType);
	}
	const width = bitmap.width;
	const height = bitmap.height;
	if (file.size <= MAX_IMAGE_DIRECT_BYTES && Math.max(width, height) <= MAX_IMAGE_OUTPUT_SIDE) {
		bitmap.close?.();
		return file;
	}
	const scale = Math.min(1, MAX_IMAGE_OUTPUT_SIDE / Math.max(width, height));
	const outWidth = Math.max(1, Math.round(width * scale));
	const outHeight = Math.max(1, Math.round(height * scale));
	const canvas = document.createElement("canvas");
	canvas.width = outWidth;
	canvas.height = outHeight;
	const context = canvas.getContext("2d");
	if (!context) {
		bitmap.close?.();
		throw new Error(t.imageUploadFailed);
	}
	context.drawImage(bitmap, 0, 0, outWidth, outHeight);
	bitmap.close?.();
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.86));
	if (!blob) throw new Error(t.imageUploadFailed);
	if (blob.size > 8 * 1024 * 1024) {
		throw new Error(t.imageTooLarge);
	}
	const base = (file.name || "image").replace(/\.[^.]+$/, "").slice(0, 80) || "image";
	return new File([blob], `${base}.webp`, { type: blob.type || "image/webp" });
}

function insertFigureAtActiveAnchor(figure: HTMLElement): void {
	if (!editorEl) return;
	let anchor = imageAnchorBlock && editorEl.contains(imageAnchorBlock) ? imageAnchorBlock : null;
	let container = anchor ? blockContainerForNode(anchor) : null;
	if (!anchor && imageTargetRange) {
		const location = blockLocationForNode(imageTargetRange.startContainer);
		anchor = location?.block ?? null;
		container = location?.container ?? null;
	}
	if (anchor && container && anchor.parentElement === container) {
		const anchorOnlyBlock = container.children.length === 1;
		const anchorEmpty =
			anchorOnlyBlock &&
			!(anchor.textContent || "").replace(/[\u200b\u00a0]/g, " ").trim() &&
			!anchor.querySelector("img, input, hr, table, pre, figure");
		if (anchorEmpty) {
			container.insertBefore(figure, anchor);
			anchor.remove();
		} else {
			anchor.after(figure);
		}
	} else {
		container = editorEl;
		editorEl.appendChild(figure);
	}
	let next = figure.nextElementSibling as HTMLElement | null;
	if (!next) {
		next = document.createElement("p");
		next.innerHTML = "<br>";
		figure.after(next);
	}
	imageAnchorBlock = figure;
	blockContainerEl = container === editorEl ? null : container;
	blockIndex = blocksForContainer(container).indexOf(figure);
	refreshFromEditor();
	placeCaretAtEnd(next);
	window.setTimeout(() => updateBlockRailFromSelection(), 0);
}

function insertImageFigure(url: string, id: string, originalName: string): void {
	if (!editorEl) return;
	const figure = document.createElement("figure");
	figure.className = "diary-figure";
	figure.dataset.mediaId = id;
	figure.dataset.align = "center";
	figure.setAttribute("contenteditable", "false");
	const img = document.createElement("img");
	img.src = url;
	img.alt = originalName.replace(/\.[^.]+$/, "").slice(0, 80) || "image";
	img.dataset.mediaId = id;
	img.loading = "lazy";
	img.decoding = "async";
	img.draggable = false;
	figure.appendChild(img);

	insertFigureAtActiveAnchor(figure);
}

async function uploadImages(files: File[]): Promise<void> {
	if (!files.length || imageBusy) return;
	imageBusy = true;
	let uploaded = 0;
	try {
		for (const original of files) {
			const file = await prepareImageFile(original);
			const form = new FormData();
			form.append("file", file, file.name);
			const response = await fetch("/api/media", { method: "POST", body: form });
			const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string; image?: { id: string; url: string } } | null;
			if (response.status === 401) {
				window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
				return;
			}
			if (!response.ok || !data?.ok || !data.image) throw new Error(data?.error ?? t.imageUploadFailed);
			insertImageFigure(data.image.url, data.image.id, original.name);
			uploaded += 1;
		}
		if (uploaded > 0) saveMessage = { kind: "success", text: t.imageUploaded };
	} catch (error) {
		saveMessage = {
			kind: "error",
			text: error instanceof TypeError ? t.imageUploadFailed : error instanceof Error ? error.message : t.imageUploadFailed,
		};
	} finally {
		imageBusy = false;
		imageTargetRange = null;
		imageAnchorBlock = null;
	}
}

function pickImage(): void {
	if (imageBusy || !editorEl) return;
	imageTargetRange = null;
	imageAnchorBlock = null;
	const selection = window.getSelection();
	if (selection && selection.rangeCount > 0) {
		const range = selection.getRangeAt(0);
		if (editorEl.contains(range.commonAncestorContainer)) {
			imageTargetRange = range.cloneRange();
			imageAnchorBlock = blockLocationForNode(range.startContainer)?.block ?? null;
		}
	}
	fileInputEl?.click();
}

async function handleImageInput(event: Event): Promise<void> {
	const input = event.currentTarget as HTMLInputElement;
	const files = Array.from(input.files ?? []);
	input.value = "";
	if (files.length) await uploadImages(files);
}

function isImageFile(file: File): boolean {
	return file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif)$/i.test(file.name);
}

function formatAttachmentSize(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes < 0) return "";
	if (bytes < 1024) return `${Math.round(bytes)} B`;
	const units = ["KB", "MB", "GB"];
	let value = bytes / 1024;
	let unitIndex = 0;
	while (value >= 1024 && unitIndex < units.length - 1) {
		value /= 1024;
		unitIndex += 1;
	}
	return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`;
}

function insertAttachmentFigure(url: string, id: string, originalName: string, size: number): void {
	if (!editorEl) return;
	const name = originalName || "attachment";
	const figure = document.createElement("figure");
	figure.className = "diary-attachment";
	figure.dataset.attachmentId = id;
	figure.setAttribute("contenteditable", "false");

	const icon = document.createElement("span");
	icon.className = "diary-attachment__icon";
	icon.setAttribute("aria-hidden", "true");
	icon.textContent = "↓";

	const meta = document.createElement("span");
	meta.className = "diary-attachment__meta";
	const nameEl = document.createElement("span");
	nameEl.className = "diary-attachment__name";
	nameEl.textContent = name;
	nameEl.title = name;
	const sizeEl = document.createElement("span");
	sizeEl.className = "diary-attachment__size";
	sizeEl.textContent = formatAttachmentSize(size);
	meta.append(nameEl, sizeEl);

	const download = document.createElement("a");
	download.className = "diary-attachment__download";
	download.href = url;
	download.download = name;
	download.textContent = t.attachmentDownload;
	download.title = t.attachmentFileAria.replace("{name}", name);
	download.setAttribute("aria-label", t.attachmentFileAria.replace("{name}", name));
	figure.append(icon, meta, download);

	insertFigureAtActiveAnchor(figure);
}

/**
 * Download through fetch + blob instead of navigating to the API URL.
 * Besides giving us a real error message, this keeps embedded WebViews
 * (including the Windows shell) from mistaking a download navigation for
 * an offline page.
 */
async function handleAttachmentDownload(
	event: MouseEvent,
	anchor: HTMLAnchorElement,
): Promise<void> {
	if (event.button !== 0) return;
	event.preventDefault();
	const figure = anchor.closest<HTMLElement>("figure[data-attachment-id]");
	const id = figure?.dataset.attachmentId ?? "";
	if (!/^[a-f0-9]{24}$/.test(id) || attachmentDownloadingId) return;
	const name =
		anchor.getAttribute("download") ||
		figure?.querySelector(".diary-attachment__name")?.textContent?.trim() ||
		"attachment";
	attachmentDownloadingId = id;
	anchor.classList.add("is-downloading");
	anchor.setAttribute("aria-busy", "true");
	try {
		// Fetch the attachment and download it through an object URL. This keeps
		// embedded WebViews from navigating to the API URL, and lets the Windows
		// shell resolve name collisions before the download manager starts.
		const response = await fetch(`/api/attachments/${id}`, {
			credentials: "same-origin",
			cache: "no-store",
		});
		if (!response.ok) throw new Error(t.attachmentDownloadFailed);
		const blob = await response.blob();
		if (!blob.size) throw new Error(t.attachmentDownloadFailed);
		const objectUrl = URL.createObjectURL(blob);
		const trigger = document.createElement("a");
		trigger.href = objectUrl;
		trigger.download = name;
		trigger.rel = "noopener";
		trigger.style.display = "none";
		document.body.appendChild(trigger);
		trigger.click();
		trigger.remove();
		window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
	} catch (error) {
		saveMessage = {
			kind: "error",
			text: error instanceof Error && error.message ? error.message : t.attachmentDownloadFailed,
		};
	} finally {
		attachmentDownloadingId = null;
		anchor.classList.remove("is-downloading");
		anchor.removeAttribute("aria-busy");
	}
}

async function uploadAttachments(files: File[]): Promise<void> {
	if (!files.length || attachmentBusy) return;
	attachmentBusy = true;
	let uploaded = 0;
	try {
		for (const file of files) {
			if (file.size > 20 * 1024 * 1024) throw new Error(t.attachmentTooLarge);
			const form = new FormData();
			form.append("file", file, file.name || "attachment");
			const response = await fetch("/api/attachments", { method: "POST", body: form });
			const data = (await response.json().catch(() => null)) as
				| {
						ok?: boolean;
						error?: string;
						attachment?: { id: string; url: string; name: string; size: number };
				  }
				| null;
			if (response.status === 401) {
				window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
				return;
			}
			if (!response.ok || !data?.ok || !data.attachment) {
				throw new Error(data?.error ?? t.attachmentUploadFailed);
			}
			insertAttachmentFigure(
				data.attachment.url,
				data.attachment.id,
				data.attachment.name || file.name,
				data.attachment.size ?? file.size,
			);
			uploaded += 1;
		}
		if (uploaded > 0) saveMessage = { kind: "success", text: t.attachmentUploaded };
	} catch (error) {
		saveMessage = {
			kind: "error",
			text:
				error instanceof TypeError
					? t.attachmentUploadFailed
					: error instanceof Error
						? error.message
						: t.attachmentUploadFailed,
		};
	} finally {
		attachmentBusy = false;
		imageTargetRange = null;
		imageAnchorBlock = null;
	}
}

function pickAttachment(): void {
	if (attachmentBusy || !editorEl) return;
	imageTargetRange = null;
	imageAnchorBlock = null;
	const selection = window.getSelection();
	if (selection && selection.rangeCount > 0) {
		const range = selection.getRangeAt(0);
		if (editorEl.contains(range.commonAncestorContainer)) {
			imageTargetRange = range.cloneRange();
			imageAnchorBlock = blockLocationForNode(range.startContainer)?.block ?? null;
		}
	}
	attachmentInputEl?.click();
}

async function handleAttachmentInput(event: Event): Promise<void> {
	const input = event.currentTarget as HTMLInputElement;
	const files = Array.from(input.files ?? []);
	input.value = "";
	if (files.length) await uploadAttachments(files);
}

async function removeSelectedImage(): Promise<void> {
	const id = selectedImageId;
	if (!id || !editorEl) return;
	const figure = editorEl.querySelector<HTMLElement>(`figure[data-media-id="${id}"]`);
	resetSelectedImage();
	if (!figure) return;
	const previous = figure.previousElementSibling as HTMLElement | null;
	figure.remove();
	ensureEditorHasBlock(editorEl);
	refreshFromEditor();
	if (previous && editorEl.contains(previous)) placeCaretAtEnd(previous);
	try {
		const response = await fetch(`/api/media/${id}`, { method: "DELETE" });
		if (response.status === 401) {
			window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
			return;
		}
		const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
		if (!response.ok || !data?.ok) throw new Error(data?.error ?? t.imageRemoveFailed);
	} catch {
		// The figure is already gone from the entry; saving also prunes unreferenced media.
	}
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

function closestTaskItem(start: Node | null): HTMLLIElement | null {
	if (!editorEl) return null;
	let node = start;
	while (node && node !== editorEl) {
		if (
			node.nodeType === Node.ELEMENT_NODE &&
			(node as HTMLElement).tagName === "LI" &&
			(node as HTMLElement).classList.contains("task-list-item")
		) {
			return node as HTMLLIElement;
		}
		node = node.parentNode;
	}
	return null;
}

function topLevelBlocks(): HTMLElement[] {
	if (!editorEl) return [];
	return Array.from(editorEl.children).filter(
		(child): child is HTMLElement => child instanceof HTMLElement,
	);
}

function closestTopLevelBlock(start: Node | null): HTMLElement | null {
	if (!editorEl || !start || start === editorEl || !editorEl.contains(start)) return null;
	let node: Node | null = start;
	while (node && node.parentNode !== editorEl) node = node.parentNode;
	return node instanceof HTMLElement ? node : null;
}

function blockIndexForNode(node: HTMLElement | null): number {
	if (!node) return -1;
	return blockLocationForNode(node)?.index ?? -1;
}

function insertCommandDefs(): InsertCommandDef[] {
	return [
		{ id: "text", group: "basic", icon: "T", label: t.insertText, hint: t.insertTextHint, keywords: "text paragraph p pn 文本 正文 段落" },
		{ id: "h1", group: "basic", icon: "H1", label: t.insertHeading1, hint: t.insertHeading1Hint, keywords: "h1 heading title 一级 标题1" },
		{ id: "h2", group: "basic", icon: "H2", label: t.insertHeading2, hint: t.insertHeading2Hint, keywords: "h2 heading title 二级 标题2" },
		{ id: "h3", group: "basic", icon: "H3", label: t.insertHeading3, hint: t.insertHeading3Hint, keywords: "h3 heading title 三级 标题3" },
		{ id: "bullets", group: "basic", icon: "•", label: t.insertBullets, hint: t.insertBulletsHint, keywords: "bullet list ul 列表 项目符号 无序" },
		{ id: "numbers", group: "basic", icon: "1.", label: t.insertNumbers, hint: t.insertNumbersHint, keywords: "number list ol 编号 有序 步骤" },
		{ id: "todo", group: "basic", icon: "☑", label: t.insertTodo, hint: t.insertTodoHint, keywords: "todo task checkbox 待办 任务 勾选" },
		{ id: "quote", group: "basic", icon: "❝", label: t.insertQuote, hint: t.insertQuoteHint, keywords: "quote blockquote 引用" },
		{ id: "callout", group: "basic", icon: "💡", label: t.insertCallout, hint: t.insertCalloutHint, keywords: "callout note tip 提示框 提示 强调" },
		{ id: "toggle", group: "basic", icon: "▸", label: t.insertToggle, hint: t.insertToggleHint, keywords: "toggle details fold 折叠 展开" },
		{ id: "code", group: "basic", icon: "</>", label: t.insertCode, hint: t.insertCodeHint, keywords: "code pre snippet 代码" },
		{ id: "divider", group: "basic", icon: "—", label: t.insertDivider, hint: t.insertDividerHint, keywords: "divider hr line 分割线 分隔" },
		{ id: "table", group: "advanced", icon: "▦", label: t.insertTable, hint: t.insertTableHint, keywords: "table grid 表格" },
		{ id: "equation", group: "advanced", icon: "∑", label: t.insertEquation, hint: t.insertEquationHint, keywords: "equation math formula latex 公式" },
		{ id: "date", group: "advanced", icon: "📅", label: t.insertDate, hint: t.insertDateHint, keywords: "date today 日期 今天" },
		{ id: "image", group: "media", icon: "🖼", label: t.insertImage, hint: t.insertImageHint, keywords: "image picture photo 图片 照片" },
		{ id: "file", group: "media", icon: "📎", label: t.insertFile, hint: t.insertFileHint, keywords: "file attachment upload 文件 附件" },
		{ id: "video", group: "media", icon: "▶", label: t.insertVideo, hint: t.insertVideoHint, keywords: "video mp4 embed 视频" },
		{ id: "audio", group: "media", icon: "♪", label: t.insertAudio, hint: t.insertAudioHint, keywords: "audio music mp3 音频 音乐" },
		{ id: "bookmark", group: "media", icon: "🔖", label: t.insertBookmark, hint: t.insertBookmarkHint, keywords: "bookmark link url 书签 链接 网页" },
	];
}

function filterInsertCommands(commands: InsertCommandDef[], query: string): InsertCommandDef[] {
	const normalized = query.trim().toLowerCase();
	if (!normalized) return commands;
	return commands
		.map((command, index) => {
			const label = command.label.toLowerCase();
			const hint = command.hint.toLowerCase();
			const keywords = command.keywords.toLowerCase();
			let score = -1;
			if (label === normalized) score = 0;
			else if (label.startsWith(normalized)) score = 1;
			else if (label.includes(normalized)) score = 2;
			else if (hint.includes(normalized)) score = 3;
			else if (keywords.includes(normalized)) score = 4;
			return { command, index, score };
		})
		.filter((entry) => entry.score >= 0)
		.sort((a, b) => a.score - b.score || a.index - b.index)
		.map((entry) => entry.command);
}

function insertGroupLabel(group: InsertCommandGroup): string {
	if (group === "basic") return t.insertGroupBasic;
	if (group === "advanced") return t.insertGroupAdvanced;
	return t.insertGroupMedia;
}

function insertUrlTitle(mode: InsertUrlCommand): string {
	if (mode === "video") return t.insertUrlTitleVideo;
	if (mode === "audio") return t.insertUrlTitleAudio;
	return t.insertUrlTitleBookmark;
}

function insertUrlPlaceholder(mode: InsertUrlCommand): string {
	if (mode === "video") return t.insertUrlPlaceholderVideo;
	if (mode === "audio") return t.insertUrlPlaceholderAudio;
	return t.insertUrlPlaceholderBookmark;
}

function resetBlockInsertState(): void {
	blockInsertOpen = false;
	blockInsertQuery = "";
	blockInsertActive = 0;
	blockInsertUrlMode = null;
	blockInsertUrl = "";
	blockInsertError = "";
	blockInsertMenuTop = null;
	blockInsertMenuLeft = null;
	blockInsertMenuMaxHeight = null;
}

function closeBlockInsertMenu(restoreFocus = false): void {
	const wasOpen = blockInsertOpen;
	resetBlockInsertState();
	if (restoreFocus && wasOpen && editorEl) {
		const blocks = activeBlocks();
		const target = blocks[blockIndex] ?? blocks[0];
		if (target) placeCaretAtEnd(target);
	}
}

function fitBlockInsertMenu(): void {
	if (!blockInsertOpen || !blockInsertMenuEl || !paneEl) return;
	const paneRect = paneEl.getBoundingClientRect();
	const naturalHeight = blockInsertMenuEl.scrollHeight + 4;
	const menuWidth = blockInsertMenuEl.offsetWidth;
	const margin = 12;
	const baseLeft = blockRailNested ? blockRailLeft + 34 : 44;
	const maxViewportRight = window.innerWidth - margin;
	let nextLeft = baseLeft;
	if (paneRect.left + nextLeft + menuWidth > maxViewportRight) {
		nextLeft = Math.max(margin - paneRect.left, maxViewportRight - menuWidth - paneRect.left);
	}
	blockInsertMenuLeft = Math.abs(nextLeft - baseLeft) > 0.5 ? Math.round(nextLeft) : null;
	const defaultTop = blockRailTop + 34;
	const defaultViewportTop = paneRect.top + defaultTop;
	const availableBelow = window.innerHeight - defaultViewportTop - margin;
	const railViewportTop = paneRect.top + blockRailTop;
	const availableAbove = railViewportTop - 8 - margin;
	if (availableBelow >= naturalHeight) {
		blockInsertMenuTop = null;
		blockInsertMenuMaxHeight = null;
		return;
	}
	if (availableAbove > availableBelow) {
		const height = Math.max(160, Math.min(naturalHeight, availableAbove));
		blockInsertMenuTop = Math.max(margin - paneRect.top, blockRailTop - 8 - height);
		blockInsertMenuMaxHeight = height < naturalHeight ? Math.floor(height) : null;
		return;
	}
	blockInsertMenuTop = null;
	blockInsertMenuMaxHeight = Math.max(160, Math.floor(Math.min(naturalHeight, availableBelow)));
}

async function openBlockInsertMenu(): Promise<void> {
	if (!editorEl || blockIndex < 0 || !activeBlocks()[blockIndex] || draggingBlockIndex >= 0) return;
	blockMenuOpen = false;
	resetBlockInsertState();
	blockInsertOpen = true;
	folderMenuOpen = false;
	paperMenuOpen = false;
	closeWeatherMenu();
	await tick();
	blockInsertSearchEl?.focus({ preventScroll: true });
	fitBlockInsertMenu();
}

async function backToInsertList(): Promise<void> {
	blockInsertUrlMode = null;
	blockInsertUrl = "";
	blockInsertError = "";
	await tick();
	blockInsertSearchEl?.focus({ preventScroll: true });
	fitBlockInsertMenu();
}

function handleInsertSearchInput(): void {
	blockInsertActive = 0;
}

function scrollInsertActiveIntoView(): void {
	void tick().then(() => {
		const active = filteredInsertCommands[blockInsertActive];
		if (!active) return;
		document.getElementById(`insert-command-${active.id}`)?.scrollIntoView({ block: "nearest" });
	});
}

function moveInsertActive(delta: number): void {
	const length = filteredInsertCommands.length;
	if (!length) return;
	blockInsertActive = (blockInsertActive + delta + length) % length;
	scrollInsertActiveIntoView();
}

function handleInsertSearchKeydown(event: KeyboardEvent): void {
	if (event.key === "ArrowDown") {
		event.preventDefault();
		moveInsertActive(1);
		return;
	}
	if (event.key === "ArrowUp") {
		event.preventDefault();
		moveInsertActive(-1);
		return;
	}
	if (event.key === "Enter") {
		event.preventDefault();
		const active = filteredInsertCommands[blockInsertActive];
		if (active) void runInsertCommand(active.id);
	}
}

function createEditorBlock(html: string): HTMLElement {
	const template = document.createElement("template");
	template.innerHTML = html;
	const element = template.content.firstElementChild;
	if (element instanceof HTMLElement) return element;
	const paragraph = document.createElement("p");
	paragraph.innerHTML = "<br>";
	return paragraph;
}

function insertBlockAfterActive(
	element: HTMLElement,
	options: { caretTarget?: HTMLElement | null; appendParagraph?: boolean } = {},
): HTMLElement | null {
	if (!editorEl) return null;
	const container = activeBlockContainer() ?? editorEl;
	const blocks = blocksForContainer(container);
	const current = blocks[blockIndex] ?? blocks[blocks.length - 1];
	if (current && current.parentElement === container) current.after(element);
	else container.appendChild(element);
	let trailing: HTMLElement | null = null;
	if (options.appendParagraph) {
		trailing = document.createElement("p");
		trailing.innerHTML = "<br>";
		element.after(trailing);
	}
	const newIndex = blocksForContainer(container).indexOf(element);
	blockContainerEl = container === editorEl ? null : container;
	if (newIndex >= 0) blockIndex = newIndex;
	refreshFromEditor();
	const focusTarget = options.caretTarget ?? trailing ?? element;
	placeCaretAtEnd(focusTarget);
	window.setTimeout(() => {
		updateBlockRailFromSelection();
		if (!blockRailNested) {
			const currentIndex = blockIndexForNode(element);
			if (currentIndex >= 0) updateBlockRailForIndex(currentIndex);
		}
	}, 0);
	return element;
}

function buildInsertTable(): HTMLElement {
	const table = document.createElement("table");
	const body = document.createElement("tbody");
	const headerRow = document.createElement("tr");
	for (let column = 0; column < 3; column += 1) {
		const cell = document.createElement("th");
		cell.innerHTML = "<br>";
		headerRow.appendChild(cell);
	}
	body.appendChild(headerRow);
	for (let row = 0; row < 2; row += 1) {
		const tr = document.createElement("tr");
		for (let column = 0; column < 3; column += 1) {
			const cell = document.createElement("td");
			cell.innerHTML = "<br>";
			tr.appendChild(cell);
		}
		body.appendChild(tr);
	}
	table.appendChild(body);
	return table;
}

function normalizeInsertUrl(raw: string): string | null {
	const value = raw.trim();
	if (!value) return null;
	try {
		const url = new URL(value);
		if (url.protocol !== "http:" && url.protocol !== "https:") return null;
		return url.toString();
	} catch {
		return null;
	}
}

function buildMediaEmbed(kind: "video" | "audio", url: string): HTMLElement {
	const wrapper = document.createElement("div");
	wrapper.className = kind === "audio" ? "diary-media-embed diary-media-embed--audio" : "diary-media-embed";
	const media = document.createElement(kind);
	media.src = url;
	media.controls = true;
	media.preload = "metadata";
	media.setAttribute("contenteditable", "false");
	if (kind === "video") media.setAttribute("playsinline", "");
	wrapper.appendChild(media);
	return wrapper;
}

function buildBookmark(url: string): HTMLElement {
	const wrapper = document.createElement("div");
	wrapper.className = "diary-bookmark";
	const link = document.createElement("a");
	link.href = url;
	link.target = "_blank";
	link.rel = "noopener noreferrer nofollow";
	const parsed = new URL(url);
	const path = `${parsed.pathname}${parsed.search}`.replace(/\/$/, "");
	const display = `${parsed.host}${path.length > 1 ? path.slice(0, 56) + (path.length > 56 ? "…" : "") : ""}`;
	link.textContent = display;
	wrapper.appendChild(link);
	return wrapper;
}

function insertTodayDate(): void {
	const formatted = new Intl.DateTimeFormat(locale === "en" ? "en-US" : "zh-CN", {
		year: "numeric",
		month: "long",
		day: "numeric",
	}).format(new Date());
	const paragraph = document.createElement("p");
	paragraph.textContent = formatted;
	insertBlockAfterActive(paragraph);
}

async function runInsertCommand(id: InsertCommandId): Promise<void> {
	if (INSERT_URL_COMMANDS.has(id as InsertUrlCommand)) {
		blockInsertUrlMode = id as InsertUrlCommand;
		blockInsertUrl = "";
		blockInsertError = "";
		await tick();
		blockInsertUrlEl?.focus({ preventScroll: true });
		fitBlockInsertMenu();
		return;
	}
	if (id === "image" || id === "file") {
		const anchor = activeBlocks()[blockIndex] ?? null;
		imageTargetRange = null;
		imageAnchorBlock = anchor;
		closeBlockInsertMenu();
		if (id === "image") {
			if (!imageBusy) fileInputEl?.click();
		} else if (!attachmentBusy) {
			attachmentInputEl?.click();
		}
		return;
	}
	closeBlockInsertMenu();
	switch (id) {
		case "text":
			insertBlockAfterActive(createEditorBlock("<p><br></p>"));
			break;
		case "h1":
			insertBlockAfterActive(createEditorBlock("<h1><br></h1>"));
			break;
		case "h2":
			insertBlockAfterActive(createEditorBlock("<h2><br></h2>"));
			break;
		case "h3":
			insertBlockAfterActive(createEditorBlock("<h3><br></h3>"));
			break;
		case "bullets": {
			const list = insertBlockAfterActive(createEditorBlock("<ul><li><br></li></ul>"));
			const item = list?.lastElementChild as HTMLElement | null;
			if (item) placeCaretAtEnd(item);
			break;
		}
		case "numbers": {
			const list = insertBlockAfterActive(createEditorBlock("<ol><li><br></li></ol>"));
			const item = list?.lastElementChild as HTMLElement | null;
			if (item) placeCaretAtEnd(item);
			break;
		}
		case "todo": {
			const list = createEditorBlock(
				'<ul class="contains-task-list"><li class="task-list-item"><input type="checkbox"><span><br></span></li></ul>',
			);
			const span = list.querySelector<HTMLElement>("li > span");
			insertBlockAfterActive(list, { caretTarget: span });
			break;
		}
		case "quote":
			insertBlockAfterActive(createEditorBlock("<blockquote><br></blockquote>"));
			break;
		case "callout": {
			const callout = createEditorBlock(
				'<div class="diary-callout"><span class="diary-callout__icon">💡</span><span class="diary-callout__content"><br></span></div>',
			);
			insertBlockAfterActive(callout, {
				caretTarget: callout.querySelector<HTMLElement>(".diary-callout__content"),
				appendParagraph: true,
			});
			break;
		}
		case "toggle": {
			const toggle = document.createElement("details");
			toggle.className = "diary-toggle";
			toggle.open = true;
			const summary = document.createElement("summary");
			summary.textContent = t.insertToggleDefault;
			const body = document.createElement("div");
			body.innerHTML = "<p><br></p>";
			toggle.append(summary, body);
			insertBlockAfterActive(toggle, {
				caretTarget: body.firstElementChild as HTMLElement | null,
				appendParagraph: true,
			});
			break;
		}
		case "code": {
			const pre = createEditorBlock("<pre><code><br></code></pre>");
			insertBlockAfterActive(pre, { caretTarget: pre.querySelector("code") });
			break;
		}
		case "divider": {
			const divider = document.createElement("hr");
			insertBlockAfterActive(divider, { appendParagraph: true });
			break;
		}
		case "table": {
			const table = buildInsertTable();
			insertBlockAfterActive(table, {
				caretTarget: table.querySelector<HTMLElement>("th"),
				appendParagraph: true,
			});
			break;
		}
		case "equation": {
			const equation = createEditorBlock('<div class="diary-equation"><br></div>');
			insertBlockAfterActive(equation, { caretTarget: equation, appendParagraph: true });
			break;
		}
		case "date":
			insertTodayDate();
			break;
	}
}

async function submitBlockInsertUrl(event: Event): Promise<void> {
	event.preventDefault();
	const mode = blockInsertUrlMode;
	if (!mode) return;
	const url = normalizeInsertUrl(blockInsertUrl);
	if (!url) {
		blockInsertError = t.insertUrlInvalid;
		return;
	}
	closeBlockInsertMenu();
	if (mode === "bookmark") {
		insertBlockAfterActive(buildBookmark(url), { appendParagraph: true });
		return;
	}
	insertBlockAfterActive(buildMediaEmbed(mode, url), { appendParagraph: true });
}

function duplicateActiveBlock(): void {
	if (!editorEl || blockIndex < 0) return;
	const container = activeBlockContainer() ?? editorEl;
	const node = blocksForContainer(container)[blockIndex];
	if (!node) return;
	const clone = node.cloneNode(true) as HTMLElement;
	node.after(clone);
	blockMenuOpen = false;
	closeBlockInsertMenu();
	refreshFromEditor();
	updateBlockRailForIndex(blockIndexForNode(clone), container);
	placeCaretAtEnd(clone);
}

function updateBlockRailForIndex(index: number, container: HTMLElement | null = null): void {
	if (!paneEl || draggingBlockIndex >= 0) return;
	const targetContainer = container ?? activeBlockContainer() ?? editorEl;
	const validContainer =
		editorEl &&
		(targetContainer === editorEl || (isToggleBody(targetContainer) && editorEl.contains(targetContainer)))
			? targetContainer
			: editorEl;
	const blocks = blocksForContainer(validContainer);
	if (index < 0 || index >= blocks.length) {
		blockRailVisible = false;
		blockMenuOpen = false;
		closeBlockInsertMenu();
		return;
	}
	const containerChanged = validContainer !== activeBlockContainer();
	if (index !== blockIndex || containerChanged) {
		blockMenuOpen = false;
		closeBlockInsertMenu();
	}
	blockContainerEl = validContainer === editorEl ? null : validContainer;
	blockIndex = index;
	blockCount = blocks.length;
	const paneRect = paneEl.getBoundingClientRect();
	const blockRect = blocks[index].getBoundingClientRect();
	blockRailTop = Math.round(blockRect.top - paneRect.top + 2);
	blockRailNested = validContainer !== editorEl;
	if (blockRailNested) {
		const compact = window.matchMedia("(max-width: 720px)").matches;
		const railWidth = blockRailEl?.offsetWidth || (compact ? 42 : 50);
		const gutter = compact ? 6 : 8;
		blockRailLeft = Math.max(4, Math.round(blockRect.left - paneRect.left - railWidth - gutter));
	} else {
		blockRailLeft = 12;
	}
	blockRailVisible = true;
}

function updateBlockRailFromSelection(): void {
	if (!editorEl || draggingBlockIndex >= 0) return;
	const selection = window.getSelection();
	if (
		!selection ||
		selection.rangeCount === 0 ||
		!selection.anchorNode ||
		!editorEl.contains(selection.anchorNode)
	) {
		return;
	}
	const location = blockLocationForNode(selection.anchorNode);
	if (location) updateBlockRailForIndex(location.index, location.container);
}

function showBlockRailForNode(node: Node | null): void {
	const location = blockLocationForNode(node);
	if (location) updateBlockRailForIndex(location.index, location.container);
}

function hideBlockRailIfIdle(): void {
	if (draggingBlockIndex >= 0 || blockMenuOpen || blockInsertOpen) return;
	if (document.activeElement !== editorEl) {
		blockRailVisible = false;
		blockMenuOpen = false;
		closeBlockInsertMenu();
	}
}

function outlineHeadings(): HTMLElement[] {
	if (!editorEl) return [];
	return Array.from(editorEl.querySelectorAll<HTMLElement>(OUTLINE_HEADING_SELECTOR));
}

function refreshOutline(): void {
	const items = outlineHeadings().map((heading, index) => {
		const rawLevel = Number.parseInt(heading.tagName.slice(1), 10);
		const level = Number.isFinite(rawLevel) ? Math.min(Math.max(rawLevel, 1), 4) : 1;
		const text =
			(heading.textContent || "")
				.replace(/[\u200B-\u200D\uFEFF]/g, "")
				.replace(/\s+/g, " ")
				.trim() || t.outlineUntitled;
		return { id: `editor-outline-${index}`, level, text };
	});
	const unchanged =
		items.length === outlineItems.length &&
		items.every(
			(item, index) =>
				item.text === outlineItems[index].text && item.level === outlineItems[index].level,
		);
	if (!unchanged) outlineItems = items;
	if (!items.length) outlineActiveIndex = -1;
	else if (outlineActiveIndex < 0 || outlineActiveIndex >= items.length) outlineActiveIndex = 0;
}

function updateOutlineActiveFromSelection(): void {
	if (!editorEl || !outlineItems.length) return;
	const selection = window.getSelection();
	if (!selection || selection.rangeCount === 0) return;
	const container = selection.getRangeAt(0).startContainer;
	const element = container.nodeType === Node.ELEMENT_NODE ? (container as Element) : container.parentElement;
	const heading = element?.closest<HTMLElement>(OUTLINE_HEADING_SELECTOR);
	if (!heading || !editorEl.contains(heading)) return;
	const index = outlineHeadings().indexOf(heading);
	if (index >= 0) {
		outlineActiveIndex = index;
		scrollOutlineActiveIntoView();
	}
}

function scrollOutlineActiveIntoView(): void {
	if (!outlineEl || !outlineOpen) return;
	const nav = outlineEl.querySelector<HTMLElement>(".editor-outline__nav");
	const active = outlineEl.querySelector<HTMLElement>(".editor-outline__link--active");
	if (!nav || !active) return;
	const navRect = nav.getBoundingClientRect();
	const itemRect = active.getBoundingClientRect();
	if (itemRect.top < navRect.top + 4) nav.scrollTop -= navRect.top + 4 - itemRect.top;
	else if (itemRect.bottom > navRect.bottom - 4) nav.scrollTop += itemRect.bottom - (navRect.bottom - 4);
}

function scheduleOutlineScrollUpdate(): void {
	if (outlineFrame !== null) return;
	outlineFrame = requestAnimationFrame(() => {
		outlineFrame = null;
		updateOutlineActiveFromScroll();
	});
}

function updateOutlineActiveFromScroll(): void {
	if (!outlineItems.length) {
		outlineActiveIndex = -1;
		return;
	}
	if (performance.now() < outlineScrollLockUntil) return;
	const headings = outlineHeadings();
	if (!headings.length) return;
	const header = document.querySelector<HTMLElement>(".site-header");
	const headerBottom = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
	const threshold =
		headerBottom + Math.min(160, Math.max(48, window.innerHeight * 0.2));
	let active = 0;
	for (let index = 0; index < headings.length; index++) {
		if (headings[index].getBoundingClientRect().top <= threshold) active = index;
		else break;
	}
	const root = document.documentElement;
	if (window.innerHeight + window.scrollY >= root.scrollHeight - 2) {
		const lastRect = headings[headings.length - 1].getBoundingClientRect();
		if (lastRect.top <= window.innerHeight - 40) active = headings.length - 1;
	}
	outlineActiveIndex = active;
	scrollOutlineActiveIntoView();
}

function toggleOutline(): void {
	outlineOpen = !outlineOpen;
	if (outlineOpen) {
		refreshOutline();
		scheduleOutlineScrollUpdate();
		void tick().then(() => {
			const focusTarget =
				outlineEl?.querySelector<HTMLElement>(".editor-outline__close") ||
				outlineEl?.querySelector<HTMLElement>(".editor-outline__link");
			focusTarget?.focus({ preventScroll: true });
		});
	} else {
		void tick().then(() => outlineFabEl?.focus({ preventScroll: true }));
	}
}

function closeOutline(returnFocus = true): void {
	if (!outlineOpen) return;
	outlineOpen = false;
	if (returnFocus) {
		void tick().then(() => outlineFabEl?.focus({ preventScroll: true }));
	}
}

async function goToOutline(index: number): Promise<void> {
	const headings = outlineHeadings();
	const heading = headings[index];
	if (!heading) return;
	outlineActiveIndex = index;
	scrollOutlineActiveIntoView();
	const wasNarrow = !outlineWide;
	if (wasNarrow) outlineOpen = false;
	const header = document.querySelector<HTMLElement>(".site-header");
	const headerBottom = header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
	const offset = headerBottom + Math.min(48, Math.max(24, window.innerHeight * 0.04));
	const top = heading.getBoundingClientRect().top + window.scrollY - offset;
	const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	outlineScrollLockUntil = performance.now() + (reduced ? 0 : 700);
	window.scrollTo({ top: Math.max(0, top), behavior: reduced ? "auto" : "smooth" });
	if (wasNarrow) {
		await tick();
		outlineFabEl?.focus({ preventScroll: true });
	}
}

function handlePaneMouseMove(event: MouseEvent): void {
	if (draggingBlockIndex >= 0) return;
	const target = event.target instanceof Element ? event.target : null;
	if (!target || target.closest(".block-rail, .block-rail__menu")) return;
	if (editorEl?.contains(target)) showBlockRailForNode(target);
}

function handlePaneMouseLeave(): void {
	hideBlockRailIfIdle();
}

function handlePaneMouseDown(event: MouseEvent): void {
	const target = event.target instanceof Element ? event.target : null;
	if (target?.closest(".block-rail, .block-rail__menu")) return;
	blockMenuOpen = false;
	closeBlockInsertMenu();
	if (target && editorEl?.contains(target)) showBlockRailForNode(target);
}

function handleEditorFocus(): void {
	updateBlockRailFromSelection();
}

function handleDocumentPointerDown(event: PointerEvent): void {
	const target = event.target instanceof Element ? event.target : null;
	if (
		selectedImageId &&
		!target?.closest("figure[data-media-id], .image-remove-btn, .image-toolbar, .image-resize-handle")
	) {
		resetSelectedImage();
	}
	if (folderMenuOpen && !target?.closest(".folder-picker")) {
		folderMenuOpen = false;
	}
	if (weatherMenuOpen && !target?.closest(".weather-picker")) {
		closeWeatherMenu();
	}
	if (paperMenuOpen && !target?.closest(".paper-picker")) {
		paperMenuOpen = false;
	}
	if (blockMenuOpen && !target?.closest(".block-rail, .block-rail__menu")) {
		blockMenuOpen = false;
	}
	if (blockInsertOpen && !target?.closest(".block-rail, .block-rail__menu")) {
		closeBlockInsertMenu();
	}
	if (outlineOpen && !outlineWide && !target?.closest(".editor-outline, .outline-fab")) {
		outlineOpen = false;
	}
	if (!target?.closest(".editor-pane--write") && draggingBlockIndex < 0) {
		blockRailVisible = false;
		blockMenuOpen = false;
		closeBlockInsertMenu();
	}
}

function folderMenuItems(): HTMLButtonElement[] {
	return folderMenuEl
		? Array.from(folderMenuEl.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'))
		: [];
}

async function openFolderMenu(focus: "selected" | "first" | "last" = "selected"): Promise<void> {
	folderMenuOpen = true;
	paperMenuOpen = false;
	blockMenuOpen = false;
	closeBlockInsertMenu();
	closeWeatherMenu();
	await tick();
	const items = folderMenuItems();
	if (!items.length) return;
	let index = items.findIndex((item) => item.getAttribute("aria-checked") === "true");
	if (index < 0 || focus === "first") index = 0;
	if (focus === "last") index = items.length - 1;
	items[index]?.focus();
}

function closeFolderMenu(returnFocus = false): void {
	if (!folderMenuOpen) return;
	folderMenuOpen = false;
	if (returnFocus) folderTriggerEl?.focus({ preventScroll: true });
}

function toggleFolderMenu(): void {
	if (folderMenuOpen) closeFolderMenu();
	else void openFolderMenu("selected");
}

function selectFolder(value: string): void {
	folderValue = value;
	closeFolderMenu(true);
}

function handleFolderTriggerKeydown(event: KeyboardEvent): void {
	if (event.key === "ArrowDown" || event.key === "ArrowUp") {
		event.preventDefault();
		if (event.key === "ArrowDown") void openFolderMenu("selected");
		else void openFolderMenu(folderMenuOpen ? "last" : "selected");
	} else if (event.key === "Escape" && folderMenuOpen) {
		event.preventDefault();
		closeFolderMenu(true);
	}
}

function handleFolderMenuKeydown(event: KeyboardEvent): void {
	const items = folderMenuItems();
	if (!items.length) return;
	const current = items.indexOf(document.activeElement as HTMLButtonElement);
	if (event.key === "ArrowDown" || event.key === "ArrowUp") {
		event.preventDefault();
		const delta = event.key === "ArrowDown" ? 1 : -1;
		const next = (current + delta + items.length) % items.length;
		items[next]?.focus();
	} else if (event.key === "Home") {
		event.preventDefault();
		items[0]?.focus();
	} else if (event.key === "End") {
		event.preventDefault();
		items[items.length - 1]?.focus();
	} else if (event.key === "Escape") {
		event.preventDefault();
		event.stopPropagation();
		closeFolderMenu(true);
	} else if (event.key === "Tab") {
		closeFolderMenu(true);
	}
}

function togglePaperMenu(): void {
	paperMenuOpen = !paperMenuOpen;
	if (paperMenuOpen) {
		folderMenuOpen = false;
		blockMenuOpen = false;
		closeBlockInsertMenu();
		closeWeatherMenu();
	}
}

function fitBlockMenu(): void {
	if (!blockMenuOpen || !blockMenuEl || !paneEl) return;
	const paneRect = paneEl.getBoundingClientRect();
	const naturalHeight = blockMenuEl.scrollHeight + 4;
	const menuWidth = blockMenuEl.offsetWidth;
	const margin = 12;
	const baseLeft = blockRailNested ? blockRailLeft + 34 : 44;
	const maxViewportRight = window.innerWidth - margin;
	let nextLeft = baseLeft;
	if (paneRect.left + nextLeft + menuWidth > maxViewportRight) {
		nextLeft = Math.max(margin - paneRect.left, maxViewportRight - menuWidth - paneRect.left);
	}
	blockMenuLeft = Math.abs(nextLeft - baseLeft) > 0.5 ? Math.round(nextLeft) : null;
	const defaultTop = blockRailTop + 34;
	const defaultViewportTop = paneRect.top + defaultTop;
	const availableBelow = window.innerHeight - defaultViewportTop - margin;
	const railViewportTop = paneRect.top + blockRailTop;
	const availableAbove = railViewportTop - 8 - margin;
	if (availableBelow >= naturalHeight) {
		blockMenuTop = null;
		return;
	}
	if (availableAbove > availableBelow) {
		blockMenuTop = Math.max(margin - paneRect.top, blockRailTop - 8 - naturalHeight);
		return;
	}
	blockMenuTop = null;
}

function toggleBlockMenu(): void {
	if (blockIndex < 0 || draggingBlockIndex >= 0) return;
	closeBlockInsertMenu();
	if (blockMenuOpen) {
		blockMenuOpen = false;
		return;
	}
	blockMenuTop = null;
	blockMenuLeft = null;
	blockMenuOpen = true;
	folderMenuOpen = false;
	paperMenuOpen = false;
	closeWeatherMenu();
	updateBlockRailForIndex(blockIndex, activeBlockContainer());
	void tick().then(fitBlockMenu);
}

function closeWeatherMenu(returnFocus = false): void {
	if (!weatherMenuOpen) return;
	weatherMenuOpen = false;
	weatherActiveIndex = -1;
	if (returnFocus) weatherInputEl?.focus({ preventScroll: true });
}

function openWeatherMenu(focus: "none" | "selected" | "first" | "last" = "none"): void {
	const options = t.weatherSuggestions;
	weatherMenuOpen = true;
	paperMenuOpen = false;
	folderMenuOpen = false;
	blockMenuOpen = false;
	closeBlockInsertMenu();
	let index = options.findIndex((option) => option === weather);
	if (focus === "none") index = -1;
	else if (focus === "last") index = options.length - 1;
	else if (index < 0 || focus === "first") index = 0;
	weatherActiveIndex = index;
}

function toggleWeatherMenu(): void {
	if (weatherMenuOpen) {
		closeWeatherMenu();
		return;
	}
	openWeatherMenu("selected");
	weatherInputEl?.focus({ preventScroll: true });
}

function selectWeather(option: string): void {
	weather = option;
	closeWeatherMenu(true);
}

function handleWeatherInputClick(): void {
	if (!weatherMenuOpen) openWeatherMenu("none");
}

function handleWeatherInput(): void {
	if (!weatherMenuOpen) {
		openWeatherMenu("none");
		return;
	}
	weatherActiveIndex = -1;
}

function moveWeatherActive(delta: number): void {
	const options = t.weatherSuggestions;
	if (!options.length) return;
	weatherActiveIndex =
		weatherActiveIndex < 0
			? delta > 0
				? 0
				: options.length - 1
			: (weatherActiveIndex + delta + options.length) % options.length;
}

function handleWeatherInputKeydown(event: KeyboardEvent): void {
	if (event.isComposing) return;
	if (event.key === "ArrowDown" || event.key === "ArrowUp") {
		event.preventDefault();
		if (!weatherMenuOpen) openWeatherMenu(event.key === "ArrowDown" ? "selected" : "last");
		else moveWeatherActive(event.key === "ArrowDown" ? 1 : -1);
	} else if (event.key === "Home" && weatherMenuOpen) {
		event.preventDefault();
		weatherActiveIndex = 0;
	} else if (event.key === "End" && weatherMenuOpen) {
		event.preventDefault();
		weatherActiveIndex = t.weatherSuggestions.length - 1;
	} else if (event.key === "Enter" && weatherMenuOpen) {
		if (weatherActiveIndex >= 0) {
			event.preventDefault();
			const option = t.weatherSuggestions[weatherActiveIndex];
			if (option) selectWeather(option);
		} else {
			closeWeatherMenu();
		}
	} else if (event.key === "Escape" && weatherMenuOpen) {
		event.preventDefault();
		event.stopPropagation();
		closeWeatherMenu(true);
	} else if (event.key === "Tab") {
		closeWeatherMenu();
	}
}

function handleWeatherTriggerKeydown(event: KeyboardEvent): void {
	if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
	event.preventDefault();
	openWeatherMenu(event.key === "ArrowDown" ? "selected" : "last");
	weatherInputEl?.focus({ preventScroll: true });
}

function handleWeatherFocusOut(event: FocusEvent): void {
	const wrapper = event.currentTarget;
	const next = event.relatedTarget;
	if (wrapper instanceof Node && next instanceof Node && wrapper.contains(next)) return;
	closeWeatherMenu();
}

function moveActiveBlock(delta: number): void {
	if (!editorEl) return;
	const container = activeBlockContainer() ?? editorEl;
	const blocks = blocksForContainer(container);
	const from = blockIndex;
	const target = from + delta;
	if (from < 0 || target < 0 || target >= blocks.length) return;
	const node = blocks[from];
	const targetNode = blocks[target];
	container.insertBefore(node, delta < 0 ? targetNode : targetNode.nextSibling);
	blockMenuOpen = false;
	closeBlockInsertMenu();
	refreshFromEditor();
	updateBlockRailForIndex(blockIndexForNode(node), container);
}

function deleteActiveBlock(): void {
	if (!editorEl || blockIndex < 0) return;
	const container = activeBlockContainer() ?? editorEl;
	const blocks = blocksForContainer(container);
	const node = blocks[blockIndex];
	if (!node) return;
	blockMenuOpen = false;
	closeBlockInsertMenu();
	if (blocks.length <= 1) {
		container.innerHTML = "<p><br></p>";
		refreshFromEditor();
		const paragraph = container.firstElementChild;
		if (paragraph) placeCaretAtStart(paragraph);
		updateBlockRailForIndex(0, container);
		return;
	}
	const nextIndex = Math.min(blockIndex, blocks.length - 2);
	node.remove();
	refreshFromEditor();
	const remaining = blocksForContainer(container);
	const target = remaining[nextIndex];
	if (target) placeCaretAtStart(target);
	updateBlockRailForIndex(nextIndex, container);
}

function insertParagraphAfterActive(): void {
	if (!editorEl || blockIndex < 0 || blockRailNested) return;
	const blocks = topLevelBlocks();
	const current = blocks[blockIndex];
	if (!current) return;
	const paragraph = document.createElement("p");
	paragraph.innerHTML = "<br>";
	current.after(paragraph);
	blockMenuOpen = false;
	closeBlockInsertMenu();
	placeCaretAtEnd(paragraph);
	refreshFromEditor();
	updateBlockRailForIndex(blockIndexForNode(paragraph));
}

function handleBlockDragStart(event: DragEvent): void {
	if (blockIndex < 0 || draggingBlockIndex >= 0) {
		event.preventDefault();
		return;
	}
	const container = activeBlockContainer();
	if (!container || !blocksForContainer(container)[blockIndex]) {
		event.preventDefault();
		return;
	}
	draggingBlockContainerEl = container;
	draggingBlockIndex = blockIndex;
	blockMenuOpen = false;
	closeBlockInsertMenu();
	dropTargetIndex = -1;
	dropPosition = null;
	if (event.dataTransfer) {
		event.dataTransfer.effectAllowed = "move";
		event.dataTransfer.setData("text/plain", String(blockIndex));
	}
}

function handleEditorDragOver(event: DragEvent): void {
	if (draggingBlockIndex < 0 && event.dataTransfer?.types.includes("Files")) {
		event.preventDefault();
		event.dataTransfer.dropEffect = "copy";
		fileDragActive = true;
		return;
	}
	if (draggingBlockIndex < 0 || !editorEl) return;
	event.preventDefault();
	if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
	const dragContainer =
		draggingBlockContainerEl && editorEl.contains(draggingBlockContainerEl)
			? draggingBlockContainerEl
			: null;
	if (!dragContainer) {
		dropTargetIndex = -1;
		dropPosition = null;
		return;
	}
	const target = closestBlockInContainer(dragContainer, event.target as Node | null);
	if (!target) {
		dropTargetIndex = -1;
		dropPosition = null;
		return;
	}
	const index = blocksForContainer(dragContainer).indexOf(target);
	if (index < 0) return;
	const rect = target.getBoundingClientRect();
	const position: DropPosition = event.clientY < rect.top + rect.height / 2 ? "before" : "after";
	dropTargetIndex = index;
	dropPosition = position;
	const paneRect = paneEl?.getBoundingClientRect();
	dropIndicatorTop = Math.round(
		(position === "before" ? rect.top - 2 : rect.bottom + 2) - (paneRect?.top ?? 0),
	);
	if (paneRect && dragContainer !== editorEl) {
		const containerRect = dragContainer.getBoundingClientRect();
		const padLeft = Number.parseFloat(getComputedStyle(dragContainer).paddingLeft) || 0;
		dropIndicatorLeft = Math.round(Math.max(0, containerRect.left - paneRect.left + padLeft));
		dropIndicatorRight = Math.round(Math.max(8, paneRect.right - containerRect.right));
	} else {
		dropIndicatorLeft = 72;
		dropIndicatorRight = 22;
	}
}

function handleEditorDragLeave(event: DragEvent): void {
	if (draggingBlockIndex >= 0) return;
	const pane = event.currentTarget as HTMLElement | null;
	const related = event.relatedTarget as Node | null;
	if (pane && related && pane.contains(related)) return;
	fileDragActive = false;
}

function resetBlockDrag(): void {
	draggingBlockIndex = -1;
	draggingBlockContainerEl = null;
	dropTargetIndex = -1;
	dropPosition = null;
	dropIndicatorTop = 0;
	dropIndicatorLeft = 72;
	dropIndicatorRight = 22;
}

async function handleEditorDrop(event: DragEvent): Promise<void> {
	fileDragActive = false;
	if (draggingBlockIndex < 0) {
		const droppedFiles = Array.from(event.dataTransfer?.files ?? []);
		if (!droppedFiles.length) return;
		event.preventDefault();
		imageTargetRange = null;
		imageAnchorBlock = blockLocationForNode(event.target as Node | null)?.block ?? null;
		const imageFiles = droppedFiles.filter(isImageFile);
		const attachmentFiles = droppedFiles.filter((file) => !isImageFile(file));
		if (imageFiles.length) await uploadImages(imageFiles);
		if (attachmentFiles.length) await uploadAttachments(attachmentFiles);
		return;
	}
	if (draggingBlockIndex < 0) return;
	event.preventDefault();
	const from = draggingBlockIndex;
	const targetIndex = dropTargetIndex;
	const position = dropPosition;
	const dragContainer = draggingBlockContainerEl;
	resetBlockDrag();
	if (!editorEl || !dragContainer || !editorEl.contains(dragContainer) || targetIndex < 0 || !position) {
		updateBlockRailForIndex(from, dragContainer);
		return;
	}
	if (targetIndex === from) {
		updateBlockRailForIndex(from, dragContainer);
		return;
	}
	const blocks = blocksForContainer(dragContainer);
	const moved = blocks[from];
	const target = blocks[targetIndex];
	if (!moved || !target) {
		updateBlockRailForIndex(from, dragContainer);
		return;
	}
	dragContainer.insertBefore(moved, position === "before" ? target : target.nextSibling);
	refreshFromEditor();
	updateBlockRailForIndex(blockIndexForNode(moved), dragContainer);
}

function handleBlockDragEnd(): void {
	resetBlockDrag();
	if (blockIndex >= 0) updateBlockRailForIndex(blockIndex);
}

function updateFormatState(): void {
	let block = "P";
	try {
		block = currentBlockTag();
	} catch {
		block = "P";
	}
	try {
		const selection = window.getSelection();
		const task = Boolean(
			selection && selection.rangeCount > 0
				? closestTaskItem(selection.getRangeAt(0).startContainer)
				: false,
		);
		formatState = {
			bold: document.queryCommandState("bold"),
			italic: document.queryCommandState("italic"),
			underline: document.queryCommandState("underline"),
			strike: document.queryCommandState("strikeThrough"),
			block,
			task,
		};
	} catch {
		formatState = {
			bold: false,
			italic: false,
			underline: false,
			strike: false,
			block,
			task: false,
		};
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
		updateBlockRailFromSelection();
		updateOutlineActiveFromSelection();
	} else if (toolbarVisible) toolbarVisible = false;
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
	updateOutlineActiveFromSelection();
	updateBlockRailFromSelection();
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

function applyFont(value: FontStyleValue): void {
	const family = FONT_FAMILY_CSS[value];
	if (!family || !restoreSelection()) return;
	document.execCommand("styleWithCSS", false, true);
	document.execCommand("fontName", false, family);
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

function placeCaretAtEnd(node: Node): void {
	if (!editorEl) return;
	editorEl.focus({ preventScroll: true });
	const selection = window.getSelection();
	if (!selection) return;
	const range = document.createRange();
	range.selectNodeContents(node);
	range.collapse(false);
	selection.removeAllRanges();
	selection.addRange(range);
	savedRange = range.cloneRange();
}

function placeCaretAtStart(node: Node): void {
	if (!editorEl) return;
	editorEl.focus({ preventScroll: true });
	const selection = window.getSelection();
	if (!selection) return;
	const range = document.createRange();
	const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
	let target: Text | null = null;
	let offset = 0;
	while (walker.nextNode()) {
		const textNode = walker.currentNode as Text;
		const value = textNode.nodeValue || "";
		if (value.trim()) {
			target = textNode;
			const firstVisible = value.search(/\S/);
			offset = firstVisible >= 0 ? firstVisible : 0;
			break;
		}
	}
	if (target) range.setStart(target, offset);
	else {
		range.selectNodeContents(node);
		range.collapse(true);
	}
	range.collapse(true);
	selection.removeAllRanges();
	selection.addRange(range);
	savedRange = range.cloneRange();
}

function nodeHasVisibleContent(node: Node): boolean {
	if ((node.textContent || "").replace(/\u200b/g, "").trim()) return true;
	if (node instanceof Element || node instanceof DocumentFragment) {
		return Boolean(
			node.querySelector(
				'img, video, audio, iframe, hr, input[type="checkbox"], table, figure, svg, canvas',
			),
		);
	}
	return false;
}

function insertImportedHtml(html: string): boolean {
	if (!editorEl) return false;
	const selection = window.getSelection();
	if (!selection || selection.rangeCount === 0) return false;
	const range = selection.getRangeAt(0);
	if (!editorEl.contains(range.commonAncestorContainer)) return false;
	const template = document.createElement("template");
	template.innerHTML = html;
	const fragment = template.content;
	if (!fragment.childNodes.length) return false;
	const pastedNodes = Array.from(fragment.childNodes);
	const hasBlock = pastedNodes.some(
		(node) => node.nodeType === Node.ELEMENT_NODE && TOP_LEVEL_BLOCK_TAGS.has((node as HTMLElement).tagName),
	);

	if (!hasBlock) {
		let inserted = false;
		try {
			inserted = document.execCommand("insertHTML", false, html);
		} catch {
			inserted = false;
		}
		if (!inserted) {
			range.deleteContents();
			const last = fragment.lastChild;
			range.insertNode(fragment);
			if (last) {
				const nextRange = document.createRange();
				nextRange.setStartAfter(last);
				nextRange.collapse(true);
				selection.removeAllRanges();
				selection.addRange(nextRange);
				savedRange = nextRange.cloneRange();
			}
		} else {
			savedRange = selection.rangeCount ? selection.getRangeAt(0).cloneRange() : savedRange;
		}
		return true;
	}

	if (!range.collapsed) range.deleteContents();
	const location = blockLocationForNode(range.startContainer);
	const block = location?.block ?? null;
	const container = location?.container ?? editorEl;
	if (block && ["P", "H1", "H2", "H3", "H4", "H5", "H6"].includes(block.tagName)) {
		const tailRange = document.createRange();
		tailRange.setStart(range.startContainer, range.startOffset);
		tailRange.setEnd(block, block.childNodes.length);
		const tailFragment = tailRange.extractContents();
		const parent = container;
		const nextSibling = block.nextSibling;
		const keepTail = nodeHasVisibleContent(tailFragment);
		if (!nodeHasVisibleContent(block)) block.remove();
		for (const node of pastedNodes) parent.insertBefore(node, nextSibling);
		let caretTarget: Node | null = pastedNodes[pastedNodes.length - 1] ?? null;
		if (keepTail) {
			const tailBlock = block.cloneNode(false) as HTMLElement;
			tailBlock.replaceChildren(tailFragment);
			parent.insertBefore(tailBlock, nextSibling);
			caretTarget = tailBlock;
			placeCaretAtStart(tailBlock);
		} else if (caretTarget) {
			if (caretTarget.nodeType === Node.TEXT_NODE) {
				const nextRange = document.createRange();
				nextRange.setStartAfter(caretTarget);
				nextRange.collapse(true);
				selection.removeAllRanges();
				selection.addRange(nextRange);
				savedRange = nextRange.cloneRange();
			} else {
				placeCaretAtEnd(caretTarget);
			}
		}
		normalizeTopLevelBlocks(editorEl);
		normalizeToggleBodies(editorEl);
		return true;
	}

	if (!block) {
		const last = fragment.lastChild;
		range.insertNode(fragment);
		normalizeTopLevelBlocks(editorEl);
		normalizeToggleBodies(editorEl);
		if (last && last.parentNode && editorEl.contains(last.parentNode)) {
			const nextRange = document.createRange();
			nextRange.setStartAfter(last);
			nextRange.collapse(true);
			selection.removeAllRanges();
			selection.addRange(nextRange);
			savedRange = nextRange.cloneRange();
		}
		return true;
	}

	let inserted = false;
	try {
		inserted = document.execCommand("insertHTML", false, html);
	} catch {
		inserted = false;
	}
	return inserted;
}

function toggleTaskList(): void {
	if (!restoreSelection() || !editorEl) return;
	const selection = window.getSelection();
	if (!selection || selection.rangeCount === 0) return;
	const range = selection.getRangeAt(0);
	const existing = closestTaskItem(range.startContainer);
	if (existing) {
		const checkbox = existing.querySelector(':scope > input[type="checkbox"]');
		checkbox?.remove();
		existing.classList.remove("task-list-item");
		if (!existing.className.trim()) existing.removeAttribute("class");
		const list = existing.parentElement;
		if (list && !list.querySelector("li.task-list-item")) {
			list.classList.remove("contains-task-list");
			if (!list.className.trim()) list.removeAttribute("class");
		}
		afterFormat();
		return;
	}
	// Existing bullet/number item: turn it into a task item in place.
	let li: HTMLLIElement | null = null;
	let node: Node | null = range.startContainer;
	while (node && node !== editorEl) {
		if (node.nodeType === Node.ELEMENT_NODE && (node as HTMLElement).tagName === "LI") {
			li = node as HTMLLIElement;
			break;
		}
		node = node.parentNode;
	}
	if (li && li.parentElement) {
		li.classList.add("task-list-item");
		li.parentElement.classList.add("contains-task-list");
		const checkbox = document.createElement("input");
		checkbox.type = "checkbox";
		checkbox.removeAttribute("disabled");
		li.prepend(checkbox, " ");
		placeCaretAtEnd(li);
		afterFormat();
		return;
	}
	// Otherwise turn the current paragraph/heading into a one-item task list.
	const blocks = ["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE"];
	let top: Node | null = range.startContainer;
	while (top && top.parentNode && top.parentNode !== editorEl) top = top.parentNode;
	const block =
		top && top.nodeType === Node.ELEMENT_NODE && blocks.includes((top as HTMLElement).tagName)
			? (top as HTMLElement)
			: null;
	const bareText = top && top.nodeType === Node.TEXT_NODE ? (top as Text) : null;
	const content = block ? block.innerHTML.trim() : "";
	const list = document.createElement("ul");
	list.className = "contains-task-list";
	const item = document.createElement("li");
	item.className = "task-list-item";
	const checkbox = document.createElement("input");
	checkbox.type = "checkbox";
	checkbox.removeAttribute("disabled");
	const span = document.createElement("span");
	if (bareText) span.textContent = bareText.textContent || "";
	else span.innerHTML = content || "<br>";
	item.append(checkbox, " ", span);
	list.append(item);
	if (block && block.parentNode) block.replaceWith(list);
	else if (bareText && bareText.parentNode) bareText.replaceWith(list);
	else editorEl.append(list);
	placeCaretAtEnd(span);
	afterFormat();
}

function handleEmptyBlockBackspace(event: KeyboardEvent): boolean {
	if (event.key !== "Backspace" || event.metaKey || event.ctrlKey || event.altKey) return false;
	if (!editorEl || event.isComposing) return false;
	const selection = window.getSelection();
	if (!selection || !selection.isCollapsed || selection.rangeCount === 0) return false;
	const block = closestTopLevelBlock(selection.anchorNode);
	if (!block) return false;
	const text = (block.textContent || "").replace(/[\u200b\u00a0]/g, " ").trim();
	if (
		text ||
		block.querySelector(`img, input, pre, figure, ${EXTRA_BLOCK_CONTENT_SELECTOR}`)
	) {
		return false;
	}
	const blocks = topLevelBlocks();
	if (blocks.length <= 1) return false;
	event.preventDefault();
	const index = blocks.indexOf(block);
	const previous = blocks[index - 1];
	const next = blocks[index + 1];
	block.remove();
	refreshFromEditor();
	if (previous) {
		placeCaretAtEnd(previous);
		updateBlockRailForIndex(index - 1);
	} else if (next) {
		placeCaretAtStart(next);
		updateBlockRailForIndex(0);
	}
	return true;
}

function handleEditorKeydown(event: KeyboardEvent): void {
	if (
		event.key === "/" &&
		!event.ctrlKey &&
		!event.metaKey &&
		!event.altKey &&
		!event.isComposing
	) {
		const selection = window.getSelection();
		const location = selection?.isCollapsed
			? blockLocationForNode(selection.anchorNode)
			: null;
		const block = location?.block ?? null;
		if (
			location &&
			block &&
			["P", "H1", "H2", "H3", "H4", "H5", "H6"].includes(block.tagName) &&
			!nodeHasVisibleContent(block)
		) {
			event.preventDefault();
			updateBlockRailForIndex(location.index, location.container);
			void openBlockInsertMenu();
			return;
		}
	}
	if (handleEmptyBlockBackspace(event)) return;
	if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
	const target = event.target as HTMLElement | null;
	if (target instanceof HTMLInputElement && target.type === "checkbox") return;
	const selection = window.getSelection();
	if (!selection || !selection.isCollapsed || selection.rangeCount === 0) return;
	const taskItem = closestTaskItem(selection.anchorNode);
	if (!taskItem) return;
	event.preventDefault();
	const isEmpty = !(taskItem.textContent || "").replace(/\u200b/g, " ").trim();
	if (isEmpty) {
		// Enter on an empty task exits the checklist and starts a paragraph.
		const paragraph = document.createElement("p");
		paragraph.innerHTML = "<br>";
		const list = taskItem.parentElement;
		if (list && (list.tagName === "UL" || list.tagName === "OL")) {
			if (list.children.length > 1) {
				taskItem.remove();
				if (!list.querySelector("li.task-list-item")) {
					list.classList.remove("contains-task-list");
					if (!list.className.trim()) list.removeAttribute("class");
				}
				list.after(paragraph);
			} else {
				list.replaceWith(paragraph);
			}
		} else {
			taskItem.replaceWith(paragraph);
		}
		placeCaretAtEnd(paragraph);
	} else {
		const nextItem = document.createElement("li");
		nextItem.className = "task-list-item";
		const checkbox = document.createElement("input");
		checkbox.type = "checkbox";
		checkbox.removeAttribute("disabled");
		nextItem.append(checkbox, " ");
		taskItem.after(nextItem);
		placeCaretAtEnd(nextItem);
	}
	afterFormat();
}

function handleEditorClick(event: MouseEvent): void {
	const target = event.target as HTMLElement | null;
	const attachmentLink = target?.closest<HTMLAnchorElement>("a.diary-attachment__download");
	if (attachmentLink && editorEl?.contains(attachmentLink)) {
		void handleAttachmentDownload(event, attachmentLink);
		return;
	}
	const contentLink = target?.closest<HTMLAnchorElement>("a[href]");
	if (contentLink && editorEl?.contains(contentLink)) {
		const href = safeLinkHref(contentLink.getAttribute("href"));
		if (href) {
			event.preventDefault();
			if (href.startsWith("/")) window.location.assign(href);
			else window.open(href, "_blank", "noopener,noreferrer");
			return;
		}
	}
	if (target instanceof HTMLInputElement && target.type === "checkbox") {
		event.stopPropagation();
		if (target.checked) target.setAttribute("checked", "");
		else target.removeAttribute("checked");
		refreshFromEditor();
		scheduleToolbarUpdate();
		showBlockRailForNode(target);
		return;
	}
	if (handleEditorImageClick(event)) {
		showBlockRailForNode(target);
		return;
	}
	showBlockRailForNode(target);
}

function togglePalette(kind: Exclude<PaletteKind, "none">): void {
	activePalette = activePalette === kind ? "none" : kind;
	window.requestAnimationFrame(() => {
		void updateToolbar();
	});
}

function handleEditorInput(): void {
	refreshFromEditor();
	updateOutlineActiveFromSelection();
	updateBlockRailFromSelection();
	if (saveMessage?.kind === "error") saveMessage = null;
	if (saveFailed) saveFailed = false;
}

async function handlePaste(event: ClipboardEvent): Promise<void> {
	event.preventDefault();
	const clipboardFiles = Array.from(event.clipboardData?.items ?? [])
		.filter((item) => item.kind === "file")
		.map((item) => item.getAsFile())
		.filter((file): file is File => Boolean(file));
	const imageFiles = clipboardFiles.filter(isImageFile);
	const attachmentFiles = clipboardFiles.filter((file) => !isImageFile(file));
	if (imageFiles.length || attachmentFiles.length) {
		imageTargetRange = null;
		imageAnchorBlock = null;
		const selection = window.getSelection();
		if (selection && selection.rangeCount > 0 && editorEl) {
			const range = selection.getRangeAt(0);
			if (editorEl.contains(range.commonAncestorContainer)) {
				imageTargetRange = range.cloneRange();
				imageAnchorBlock = blockLocationForNode(range.startContainer)?.block ?? null;
			}
		}
		if (imageFiles.length) await uploadImages(imageFiles);
		if (attachmentFiles.length) await uploadAttachments(attachmentFiles);
		return;
	}
	const html = event.clipboardData?.getData("text/html") ?? "";
	const text = event.clipboardData?.getData("text/plain") ?? "";
	if (!html.trim() && !text) return;
	if (!restoreSelection()) {
		if (!editorEl) return;
		editorEl.focus();
	}
	const selection = window.getSelection();
	const anchorNode = selection?.anchorNode ?? null;
	const anchorElement = anchorNode instanceof Element ? anchorNode : anchorNode?.parentElement;
	const inCodeBlock = Boolean(anchorElement?.closest("pre") && editorEl?.contains(anchorElement));
	if (inCodeBlock) {
		document.execCommand("styleWithCSS", false, false);
		document.execCommand("insertText", false, text.replace(/\r\n?/g, "\n"));
		afterFormat();
		return;
	}

	const normalizedText = text.replace(/\r\n?/g, "\n");
	const importedHtml = html.trim() ? convertPastedHtml(html) : "";
	const insertionHtml =
		importedHtml ||
		(normalizedText.includes("\n")
			? plainTextToEditorHtml(normalizedText)
			: plainTextToInlineHtml(normalizedText));
	if (!insertionHtml) return;

	insertImportedHtml(insertionHtml);
	afterFormat();
}

function clearAutoSaveTimer(): void {
	if (autoSaveTimer !== null) {
		window.clearTimeout(autoSaveTimer);
		autoSaveTimer = null;
	}
}

function scheduleAutoSave(delay: number): void {
	clearAutoSaveTimer();
	autoSaveTimer = window.setTimeout(() => {
		autoSaveTimer = null;
		void persistEntry(true);
	}, delay);
}

async function persistEntry(auto: boolean): Promise<void> {
	if (saveInFlight) {
		await saveInFlight;
		if (auto || !dirty) return;
	}
	const html = readEditorHtml();
	const wasNew = savedId === null;
	// A brand-new entry is only created once there is some text to save. Existing
	// entries are saved even when cleared, so an empty page does not stay dirty.
	if (!html && wasNew) {
		if (!auto) {
			saveMessage = { kind: "error", text: t.saveEmpty };
			editorEl?.focus();
		}
		return;
	}
	const captured = {
		html,
		title,
		diaryDate: entryDate,
		weather,
		folderValue,
		paperColor,
		snapshot: makeSnapshot(html, title, entryDate, weather, folderValue, paperColor),
	};
	saving = true;
	saveMessage = auto ? null : { kind: "info", text: t.saveInfo };
	const task = (async () => {
		try {
			const target = savedId ? `/api/entries/${encodeURIComponent(savedId)}` : "/api/entries";
			const response = await fetch(target, {
				method: savedId ? "PUT" : "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					title: captured.title.trim(),
					content: captured.html,
					content_format: "html",
					diary_date: captured.diaryDate || "",
					weather: captured.weather.trim(),
					folder_id: captured.folderValue ? Number(captured.folderValue) : null,
					paper_color: captured.paperColor,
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
				throw new Error(data?.error ?? t.saveFailed);
			}
			const saved = data.entry as EditorEntry;
			savedId = saved.public_id;
			lastSavedAt = saved.updated_at;
			savedSnapshot = captured.snapshot;
			saveFailed = false;
			if (wasNew) {
				window.history.replaceState({}, "", `/studio/edit/${saved.public_id}`);
			}
			saveMessage = auto ? null : { kind: "success", text: t.saveSuccess };
		} catch (error) {
			saveFailed = true;
			saveMessage = {
				kind: "error",
				text: error instanceof TypeError ? t.saveFailed : error instanceof Error ? error.message : t.saveFailed,
			};
		} finally {
			saving = false;
		}
	})();
	saveInFlight = task;
	try {
		await task;
	} finally {
		if (saveInFlight === task) saveInFlight = null;
	}
}

function save(): void {
	clearAutoSaveTimer();
	void persistEntry(false);
}

function applySharePayload(data: SharePayload | null): void {
	shareEnabled = Boolean(data?.enabled);
	if (!shareEnabled) {
		shareUrl = "";
		return;
	}
	const fallbackPath = data?.token ? `/share/${data.token}` : "";
	const path = data?.path || fallbackPath;
	shareUrl = data?.url || (path ? `${window.location.origin}${path}` : "");
	if (!shareUrl) shareEnabled = false;
}

async function loadShareState(): Promise<void> {
	const id = savedId;
	shareLoading = true;
	shareError = "";
	if (!id) {
		shareEnabled = false;
		shareUrl = "";
		shareLoading = false;
		return;
	}
	try {
		const response = await fetch(`/api/entries/${encodeURIComponent(id)}/share`, {
			credentials: "same-origin",
			headers: { accept: "application/json" },
		});
		if (response.status === 401) {
			window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
			return;
		}
		const data = (await response.json().catch(() => null)) as SharePayload | null;
		if (!response.ok || !data?.ok) {
			throw new Error(data?.error ?? shareT.requestFailed);
		}
		applySharePayload(data);
	} catch (error) {
		shareError = error instanceof TypeError ? shareT.requestFailed : error instanceof Error ? error.message : shareT.requestFailed;
	} finally {
		if (id === savedId) shareLoading = false;
	}
}

function openShare(): void {
	if (shareOpen) return;
	paperMenuOpen = false;
	folderMenuOpen = false;
	weatherMenuOpen = false;
	blockMenuOpen = false;
	blockInsertOpen = false;
	toolbarVisible = false;
	shareError = "";
	shareNotice = "";
	shareCopied = false;
	shareEnabled = false;
	shareUrl = "";
	shareOpen = true;
	void loadShareState();
	void tick().then(() => shareDialogEl?.focus());
}

function closeShare(): void {
	if (shareBusy) return;
	shareOpen = false;
	shareError = "";
	shareNotice = "";
	shareCopied = false;
	if (shareCopyTimer !== null) {
		clearTimeout(shareCopyTimer);
		shareCopyTimer = null;
	}
	void tick().then(() => shareTriggerEl?.focus());
}

async function createShareLink(regenerate = false): Promise<void> {
	if (shareBusy) return;
	if (regenerate && !window.confirm(shareT.regenerateConfirm)) return;
	shareError = "";
	shareNotice = "";
	shareCopied = false;
	if (!savedId || dirty) {
		shareBusy = "save";
		clearAutoSaveTimer();
		await persistEntry(false);
		if (saveFailed || !savedId) {
			shareBusy = null;
			shareError = saveMessage?.kind === "error" ? saveMessage.text : shareT.saveFailed;
			return;
		}
	}
	const id = savedId;
	if (!id) {
		shareBusy = null;
		return;
	}
	shareBusy = regenerate ? "regenerate" : "create";
	try {
		const response = await fetch(`/api/entries/${encodeURIComponent(id)}/share`, {
			method: "POST",
			credentials: "same-origin",
			headers: { "content-type": "application/json", accept: "application/json" },
			body: JSON.stringify({ regenerate }),
		});
		if (response.status === 401) {
			window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
			return;
		}
		const data = (await response.json().catch(() => null)) as SharePayload | null;
		if (!response.ok || !data?.ok) {
			throw new Error(data?.error ?? shareT.requestFailed);
		}
		applySharePayload(data);
	} catch (error) {
		shareError = error instanceof TypeError ? shareT.requestFailed : error instanceof Error ? error.message : shareT.requestFailed;
	} finally {
		shareBusy = null;
	}
}

async function disableShare(): Promise<void> {
	if (shareBusy || !savedId) return;
	if (!window.confirm(shareT.disableConfirm)) return;
	shareError = "";
	shareNotice = "";
	shareCopied = false;
	shareBusy = "disable";
	try {
		const response = await fetch(`/api/entries/${encodeURIComponent(savedId)}/share`, {
			method: "DELETE",
			credentials: "same-origin",
			headers: { accept: "application/json" },
		});
		if (response.status === 401) {
			window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
			return;
		}
		const data = (await response.json().catch(() => null)) as SharePayload | null;
		if (!response.ok || !data?.ok) {
			throw new Error(data?.error ?? shareT.requestFailed);
		}
		applySharePayload(data);
		shareNotice = shareT.disabled;
	} catch (error) {
		shareError = error instanceof TypeError ? shareT.requestFailed : error instanceof Error ? error.message : shareT.requestFailed;
	} finally {
		shareBusy = null;
	}
}

async function copyShareLink(): Promise<void> {
	if (!shareUrl) return;
	let copied = false;
	try {
		if (navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(shareUrl);
			copied = true;
		}
	} catch {
		copied = false;
	}
	if (!copied) {
		try {
			shareInputEl?.focus();
			shareInputEl?.select();
			copied = document.execCommand("copy");
		} catch {
			copied = false;
		}
	}
	shareCopied = copied;
	shareError = copied ? "" : shareT.copyFailed;
	if (copied) {
		if (shareCopyTimer !== null) clearTimeout(shareCopyTimer);
		shareCopyTimer = window.setTimeout(() => {
			shareCopied = false;
			shareCopyTimer = null;
		}, 1800);
	}
}

function handleShareDialogKeydown(event: KeyboardEvent): void {
	if (event.key !== "Tab") return;
	const focusable = Array.from(
		shareDialogEl?.querySelectorAll<HTMLElement>(
			'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
		) ?? [],
	).filter((element) => element.offsetParent !== null);
	if (focusable.length === 0) return;
	const first = focusable[0];
	const last = focusable[focusable.length - 1];
	if (event.shiftKey && (document.activeElement === first || document.activeElement === shareDialogEl)) {
		event.preventDefault();
		last.focus();
	} else if (!event.shiftKey && document.activeElement === last) {
		event.preventDefault();
		first.focus();
	}
}

$effect(() => {
	const snapshot = currentSnapshot;
	if (!editorReady) return;
	if (snapshot === savedSnapshot) {
		clearAutoSaveTimer();
		return;
	}
	if (saving) return;
	scheduleAutoSave(saveFailed ? AUTO_SAVE_RETRY_MS : AUTO_SAVE_DELAY_MS);
	return () => clearAutoSaveTimer();
});

function selectPaperColor(value: string): void {
	const color = normalizeHexColor(value);
	if (!color) return;
	paperColor = color;
	if (saveMessage?.kind === "error") saveMessage = null;
}

async function togglePinColor(): Promise<void> {
	if (pinBusy) return;
	const next = pinnedColor === paperColor ? null : paperColor;
	pinBusy = true;
	try {
		const response = await fetch("/api/preferences/paper", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ paper_color: next }),
		});
		const data = await response.json().catch(() => null);
		if (response.status === 401) {
			window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
			return;
		}
		if (!response.ok || !data?.ok) {
			throw new Error(data?.error ?? t.paperPinFailed);
		}
		pinnedColor = normalizeHexColor(data.default_paper_color) ?? DEFAULT_PAPER_COLOR;
		if (saveMessage?.kind === "error") saveMessage = null;
	} catch (error) {
		saveMessage = {
			kind: "error",
			text: error instanceof TypeError ? t.paperPinFailed : error instanceof Error ? error.message : t.paperPinFailed,
		};
	} finally {
		pinBusy = false;
	}
}

function confirmLeave(event: MouseEvent): void {
	if (dirty && !window.confirm(t.confirmLeave)) {
		event.preventDefault();
	}
}

function handleKeydown(event: KeyboardEvent): void {
	if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
		event.preventDefault();
		save();
		return;
	}
	if (event.key === "Escape" && shareOpen) {
		closeShare();
		return;
	}
	if (event.key === "Escape" && paperMenuOpen) {
		paperMenuOpen = false;
	}
	if (event.key === "Escape" && weatherMenuOpen) {
		closeWeatherMenu();
	}
	if (event.key === "Escape" && folderMenuOpen) {
		closeFolderMenu(true);
	}
	if (event.key === "Escape" && toolbarVisible) {
		toolbarVisible = false;
	}
	if (event.key === "Escape" && blockMenuOpen) {
		blockMenuOpen = false;
	}
	if (event.key === "Escape" && blockInsertOpen) {
		closeBlockInsertMenu(true);
		return;
	}
	if (event.key === "Escape" && selectedImageId) {
		resetSelectedImage();
	}
	if (
		event.key === "Escape" &&
		outlineOpen &&
		(!outlineWide || outlineEl?.contains(document.activeElement))
	) {
		closeOutline();
	}
}

function handleBeforeUnload(event: BeforeUnloadEvent): void {
	if (dirty) {
		event.preventDefault();
		event.returnValue = "";
	}
}

function handleVisibilityChange(): void {
	if (document.visibilityState === "hidden" && dirty && !saving) {
		clearAutoSaveTimer();
		void persistEntry(true);
	}
}

function handleOnline(): void {
	if (dirty && !saving) {
		clearAutoSaveTimer();
		void persistEntry(true);
	}
}

function handleViewportChange(): void {
	const wideNow = window.matchMedia(OUTLINE_WIDE_QUERY).matches;
	if (wideNow !== outlineWide) {
		outlineWide = wideNow;
		outlineOpen = wideNow;
	}
	scheduleOutlineScrollUpdate();
	if (selectedImageId) updateImageSelectionLayout();
	if (toolbarVisible) scheduleToolbarUpdate();
	if (blockRailVisible && blockIndex >= 0) updateBlockRailForIndex(blockIndex);
	if (blockInsertOpen) fitBlockInsertMenu();
	if (blockMenuOpen) fitBlockMenu();
	updateImageFabVisibility();
}

function updateImageFabVisibility(): void {
	if (!paneEl || !headerImageBtnEl) {
		showImageFab = false;
		return;
	}
	const paneRect = paneEl.getBoundingClientRect();
	const btnRect = headerImageBtnEl.getBoundingClientRect();
	const siteHeader = document.querySelector<HTMLElement>(".site-header");
	const siteHeaderBottom = siteHeader ? Math.max(0, siteHeader.getBoundingClientRect().bottom) : 0;
	const paneVisible = paneRect.top < window.innerHeight - 80 && paneRect.bottom > 120;
	const btnVisible =
		btnRect.bottom > siteHeaderBottom + 8 && btnRect.top < window.innerHeight - 8;
	showImageFab = paneVisible && !btnVisible;
}

onMount(() => {
	try {
		document.execCommand("defaultParagraphSeparator", false, "p");
	} catch {}
	if (editorEl) {
		editorEl.innerHTML = initial.html;
		ensureEditorHasBlock(editorEl);
		prepareEditorInputs(editorEl);
		refreshFromEditor();
		if (savedId) {
			savedSnapshot = makeSnapshot(
				contentHtml,
				title,
				entryDate,
				weather,
				folderValue,
				paperColor,
			);
		}
	}
	editorReady = true;
	outlineWide = window.matchMedia(OUTLINE_WIDE_QUERY).matches;
	outlineOpen = outlineWide;
	refreshOutline();
	scheduleOutlineScrollUpdate();
	document.addEventListener("selectionchange", handleSelectionChange);
	document.addEventListener("pointerdown", handleDocumentPointerDown);
	document.addEventListener("visibilitychange", handleVisibilityChange);
	window.addEventListener("scroll", handleViewportChange, true);
	window.addEventListener("resize", handleViewportChange);
	window.addEventListener("online", handleOnline);
	requestAnimationFrame(() => {
		updateImageFabVisibility();
		scheduleOutlineScrollUpdate();
	});
	return () => {
		document.removeEventListener("selectionchange", handleSelectionChange);
		document.removeEventListener("pointerdown", handleDocumentPointerDown);
		document.removeEventListener("visibilitychange", handleVisibilityChange);
		window.removeEventListener("scroll", handleViewportChange, true);
		window.removeEventListener("resize", handleViewportChange);
		window.removeEventListener("online", handleOnline);
		clearAutoSaveTimer();
		if (shareCopyTimer !== null) clearTimeout(shareCopyTimer);
		if (updateFrame !== null) cancelAnimationFrame(updateFrame);
		if (outlineFrame !== null) cancelAnimationFrame(outlineFrame);
	};
});
</script>

<svelte:window onkeydown={handleKeydown} onbeforeunload={handleBeforeUnload} />

<div class="editor-shell" class:editor-shell--outline={outlineOpen && outlineWide}>
	<header class="editor-topbar">
		<div class="editor-topbar__left">
			<a class="btn btn--small btn--ghost" href="/studio" onclick={confirmLeave}>
				<span aria-hidden="true">←</span> {t.backPrivate}
			</a>
			<div class="editor-topbar__title">
				<span class="editor-topbar__kicker">{savedId ? t.editKicker : t.newKicker}</span>
				<span class="editor-topbar__author">{t.ownerPattern.replace("{name}", displayUserName)}</span>
			</div>
		</div>
		<div class="editor-topbar__right">
			<button
				type="button"
				class="share-trigger"
				class:share-trigger--active={shareOpen || shareEnabled}
				bind:this={shareTriggerEl}
				title={shareT.triggerTitle}
				aria-label={shareT.triggerTitle}
				aria-haspopup="dialog"
				aria-expanded={shareOpen}
				aria-controls={shareOpen ? "share-dialog" : undefined}
				onclick={openShare}
			>
				<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
					<circle cx="15" cy="4.5" r="2.1"></circle>
					<circle cx="4.8" cy="10" r="2.1"></circle>
					<circle cx="15" cy="15.5" r="2.1"></circle>
					<path d="m6.6 9.05 6.4-3.4M6.6 10.95l6.4 3.4"></path>
				</svg>
				<span>{shareT.trigger}</span>
			</button>
			{#if lastSavedAt}
				<span class="editor-saved-time">{t.lastSaved.replace("{time}", formatDateTime(lastSavedAt, locale))}</span>
			{/if}
			<span
				class="dirty-chip"
				class:dirty-chip--dirty={dirty && !saving}
				class:dirty-chip--saving={saving}
				role="status"
				aria-live="polite"
			>
				<span class="dirty-chip__dot" aria-hidden="true"></span>
				{saving ? t.saving : dirty ? t.dirty : t.autoSaved}
			</span>
		</div>
	</header>

	<section class="editor-meta" aria-label={t.metaAria}>
		<div class="editor-meta__bottom">
			<div class="folder-picker">
				<button
					bind:this={folderTriggerEl}
					type="button"
					class="folder-trigger"
					title={t.folderPickerTitle}
					aria-label={`${t.folderSelectAria} ${currentFolderLabel}`}
					aria-haspopup="menu"
					aria-expanded={folderMenuOpen}
					aria-controls="editor-folder-menu"
					onclick={toggleFolderMenu}
					onkeydown={handleFolderTriggerKeydown}
				>
					<span class="folder-picker__icon" aria-hidden="true">
						<svg viewBox="0 0 20 16" width="16" height="13">
							<path d="M1 2.5h6l1.6 2H19v9.5H1z"></path>
						</svg>
					</span>
					<span class="folder-picker__label">{t.folderLabel}</span>
					<span class="folder-trigger__value">{currentFolderLabel}</span>
					<span class="folder-trigger__caret" aria-hidden="true">▾</span>
				</button>
				{#if folderMenuOpen}
					<div
						bind:this={folderMenuEl}
						class="folder-menu"
						id="editor-folder-menu"
						role="menu"
						aria-label={t.folderSelectAria}
						onkeydown={handleFolderMenuKeydown}
					>
						{#each folderOptions as option (option.value)}
							<button
								type="button"
								class="folder-menu__option"
								role="menuitemradio"
								aria-checked={folderValue === option.value}
								tabindex="-1"
								onclick={() => selectFolder(option.value)}
							>
								<span class="folder-menu__label">{option.label}</span>
								{#if folderValue === option.value}
									<span class="folder-menu__check" aria-hidden="true">✓</span>
								{/if}
							</button>
						{/each}
					</div>
				{/if}
			</div>
			<div class="paper-picker">
				<button
					type="button"
					class="paper-indicator"
					title={t.paperPickerTitle}
					aria-label={t.paperPickerAria}
					aria-expanded={paperMenuOpen}
					onclick={togglePaperMenu}
				>
					<span class="paper-indicator__chip" style={paperDotStyle}></span>
					<span>{t.currentPaper} <code>{paperColor.toUpperCase()}</code></span>
					<span class="paper-indicator__caret" aria-hidden="true">▾</span>
				</button>
				{#if paperMenuOpen}
					<div class="paper-popover" role="group" aria-label={t.paperPickerAria}>
						<div class="paper-popover__head">
							<span>{t.paperPresetsLabel}</span>
							<button
								type="button"
								class="paper-pin-btn"
								class:paper-pin-btn--active={pinnedColor === paperColor}
								disabled={pinBusy || (pinnedColor === paperColor && pinnedColor === DEFAULT_PAPER_COLOR)}
								onclick={togglePinColor}
							>
								{pinnedColor === paperColor
									? pinnedColor === DEFAULT_PAPER_COLOR
										? t.paperPinDefault
										: t.paperUnpin
									: t.paperPin}
							</button>
						</div>
						<div class="paper-swatches">
							{#if pinnedColor !== DEFAULT_PAPER_COLOR && !PAPER_COLORS.some((swatch) => swatch.value === pinnedColor)}
								<button
									type="button"
									class="paper-swatch"
									class:paper-swatch--active={paperColor === pinnedColor}
									class:paper-swatch--pinned={true}
									style={`background:${pinnedColor}`}
									title={t.paperPinnedSwatch}
									aria-label={t.paperPinnedSwatch}
									aria-pressed={paperColor === pinnedColor}
									onclick={() => selectPaperColor(pinnedColor)}
								></button>
							{/if}
							{#each PAPER_COLORS as swatch (swatch.value)}
								{@const label = swatchName(swatch)}
								<button
									type="button"
									class="paper-swatch"
									class:paper-swatch--active={paperColor === swatch.value}
									class:paper-swatch--pinned={pinnedColor === swatch.value}
									style={`background:${swatch.value}`}
									title={pinnedColor === swatch.value ? `${label} · ${t.paperPinnedSwatch}` : label}
									aria-label={pinnedColor === swatch.value ? `${label} · ${t.paperPinnedSwatch}` : label}
									aria-pressed={paperColor === swatch.value}
									onclick={() => selectPaperColor(swatch.value)}
								></button>
							{/each}
						</div>
						<label class="paper-custom">
							<span>{t.paperCustomLabel}</span>
							<input
								class="paper-custom-input"
								type="color"
								value={normalizeHexColor(paperColor) ?? DEFAULT_PAPER_COLOR}
								oninput={(event) => selectPaperColor(event.currentTarget.value)}
							/>
							<code>{paperColor.toUpperCase()}</code>
						</label>
						<p class="paper-popover__hint">{t.paperPinHint}</p>
					</div>
				{/if}
			</div>
			<div class="editor-counts" aria-live="polite">
				<span><strong>{wordCount}</strong> {t.wordUnit}</span>
				<span><strong>{charCount}</strong> {t.charUnit}</span>
				<span><strong>{lineCount}</strong> {t.lineUnit}</span>
			</div>
		</div>
	</section>

	<div class="editor-layout" class:editor-layout--outline={outlineOpen && outlineWide}>
		<div class="editor-single">
		<section
			bind:this={paneEl}
			class="editor-pane editor-pane--write editor-composer"
			class:editor-pane--paper-dark={isDark}
			style={editorPaperVars}
			aria-label={t.editorAria}
			onmousemove={handlePaneMouseMove}
			onmouseleave={handlePaneMouseLeave}
			onmousedown={handlePaneMouseDown}
			ondragover={handleEditorDragOver}
			ondragleave={handleEditorDragLeave}
			ondrop={handleEditorDrop}
		>
			<div class="pane-header">
				<span class="pane-label"><span class="pane-letter">{t.paneLetter}</span> {t.paneTitle}</span>
				<div class="pane-header__tools">
					<span class="pane-hint">{t.paneHint}</span>
					<button
						type="button"
						class="image-upload-btn"
						bind:this={headerImageBtnEl}
						title={t.imageAddTitle}
						aria-label={t.imageAddTitle}
						disabled={imageBusy}
						onclick={pickImage}
					>
						<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
							<rect x="3" y="4.5" width="14" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"></rect>
							<circle cx="7.2" cy="8.6" r="1.4" fill="currentColor"></circle>
							<path d="m4.5 14 3.8-3.8 2.7 2.7 1.9-1.9 2.6 2.6" fill="none" stroke="currentColor" stroke-width="2"></path>
						</svg>
						<span>{imageBusy ? t.imageUploading : t.imageAdd}</span>
					</button>
					<button
						type="button"
						class="image-upload-btn attachment-upload-btn"
						title={t.attachmentAddTitle}
						aria-label={t.attachmentAddTitle}
						disabled={attachmentBusy}
						onclick={pickAttachment}
					>
						<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
							<path d="M10 3v9m0 0 3.2-3.2M10 12 6.8 8.8M4.5 15.5h11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>
						</svg>
						<span>{attachmentBusy ? t.attachmentUploading : t.attachmentAdd}</span>
					</button>
				</div>
				<input
					bind:this={fileInputEl}
					class="image-file-input"
					type="file"
					accept="image/jpeg,image/png,image/webp,image/gif"
					multiple
					tabindex="-1"
					aria-hidden="true"
					onchange={handleImageInput}
				/>
				<input
					bind:this={attachmentInputEl}
					class="image-file-input"
					type="file"
					multiple
					tabindex="-1"
					aria-hidden="true"
					onchange={handleAttachmentInput}
				/>
			</div>
			<div class="diary-head-fields">
				<input
					id="diary-title-input"
					class="diary-title-input"
					type="text"
					name="diary-title"
					maxlength="100"
					autocomplete="off"
					placeholder={t.titlePlaceholder}
					aria-label={t.titleAria}
					bind:value={title}
				/>
				<div class="diary-submeta">
					<label class="diary-meta-field diary-meta-field--date" for="diary-date-input">
						<span class="diary-meta-field__label">{t.dateLabel}</span>
						<input
							id="diary-date-input"
							type="date"
							name="diary-date"
							aria-label={t.dateAria}
							bind:value={entryDate}
						/>
					</label>
					<div class="diary-meta-field diary-meta-field--weather">
						<label class="diary-meta-field__label" for="diary-weather-input">{t.weatherLabel}</label>
						<div class="weather-picker" onfocusout={handleWeatherFocusOut}>
							<input
								id="diary-weather-input"
								type="text"
								name="diary-weather"
								maxlength="40"
								autocomplete="off"
								placeholder={t.weatherPlaceholder}
								aria-label={t.weatherAria}
								role="combobox"
								aria-autocomplete="list"
								aria-haspopup="listbox"
								aria-expanded={weatherMenuOpen}
								aria-controls={weatherMenuOpen ? "diary-weather-menu" : undefined}
								aria-activedescendant={weatherMenuOpen && weatherActiveIndex >= 0
									? `diary-weather-option-${weatherActiveIndex}`
									: undefined}
								bind:this={weatherInputEl}
								bind:value={weather}
								onclick={handleWeatherInputClick}
								oninput={handleWeatherInput}
								onkeydown={handleWeatherInputKeydown}
							/>
							<button
								type="button"
								class="weather-toggle"
								aria-label={t.weatherToggleAria}
								aria-haspopup="listbox"
								aria-expanded={weatherMenuOpen}
								aria-controls={weatherMenuOpen ? "diary-weather-menu" : undefined}
								onclick={toggleWeatherMenu}
								onkeydown={handleWeatherTriggerKeydown}
							>
								<svg class="weather-toggle__caret" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
									<path d="M2.5 4.25 6 7.75l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
								</svg>
							</button>
							{#if weatherMenuOpen}
								<div
									id="diary-weather-menu"
									class="weather-menu"
									role="listbox"
									aria-label={t.weatherMenuLabel}
								>
									{#each t.weatherSuggestions as option, index (option)}
										<button
											id={`diary-weather-option-${index}`}
											type="button"
											class="weather-menu__option"
											class:weather-menu__option--active={index === weatherActiveIndex}
											class:weather-menu__option--selected={weather === option}
											role="option"
											aria-selected={weather === option}
											tabindex="-1"
											onmouseenter={() => {
												weatherActiveIndex = index;
											}}
											onclick={() => selectWeather(option)}
										>
											<span class="weather-menu__label">{option}</span>
											<span class="weather-menu__check" aria-hidden="true">{weather === option ? "✓" : ""}</span>
										</button>
									{/each}
								</div>
							{/if}
						</div>
					</div>
				</div>
			</div>
			<div
				bind:this={editorEl}
				class="rich-editor prose"
				style={editorPaperStyle}
				contenteditable={editorReady ? "true" : "false"}
				role="textbox"
				aria-multiline="true"
				aria-label={t.editorTextAria}
				spellcheck="true"
				data-empty="true"
				data-placeholder={t.editorPlaceholder}
				oninput={handleEditorInput}
				onpaste={handlePaste}
				onkeydown={handleEditorKeydown}
				onclick={handleEditorClick}
				onfocus={handleEditorFocus}
			></div>
			{#if fileDragActive}
				<div class="attachment-dropzone" aria-hidden="true">
					<span class="attachment-dropzone__icon">↓</span>
					<strong>{t.attachmentDropTitle}</strong>
					<span>{t.attachmentDropHint}</span>
				</div>
			{/if}
			{#if draggingBlockIndex >= 0 && dropTargetIndex >= 0 && dropPosition}
				<div
					class="block-drop-indicator"
					style={`top:${dropIndicatorTop}px; left:${dropIndicatorLeft}px; right:${dropIndicatorRight}px`}
					aria-hidden="true"
				></div>
			{/if}
			{#if blockRailVisible && blockIndex >= 0}
				<div
					class="block-rail"
					class:block-rail--active={blockMenuOpen}
					class:block-rail--nested={blockRailNested}
					class:block-rail--insert-open={blockInsertOpen}
					bind:this={blockRailEl}
					style={`top:${blockRailTop}px; left:${blockRailLeft}px`}
				>
					<button
						type="button"
						class="block-rail__btn block-rail__add"
						title={t.addBlockTitle}
						aria-label={t.addBlockAria}
						aria-haspopup="dialog"
						aria-expanded={blockInsertOpen}
						onclick={() => void openBlockInsertMenu()}>+</button
					>
					<button
						type="button"
						class="block-rail__btn block-rail__handle"
						title={t.handleTitle}
						aria-label={t.handleAria}
						aria-expanded={blockMenuOpen}
						draggable="true"
						ondragstart={handleBlockDragStart}
						ondragend={handleBlockDragEnd}
						onclick={toggleBlockMenu}
					>
						<svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true">
							<circle cx="2.5" cy="3" r="1.25"></circle>
							<circle cx="7.5" cy="3" r="1.25"></circle>
							<circle cx="2.5" cy="8" r="1.25"></circle>
							<circle cx="7.5" cy="8" r="1.25"></circle>
							<circle cx="2.5" cy="13" r="1.25"></circle>
							<circle cx="7.5" cy="13" r="1.25"></circle>
						</svg>
					</button>
				</div>
				{#if blockMenuOpen}
					<div
						class="block-rail__menu"
						role="menu"
						aria-label={t.menuAria}
						bind:this={blockMenuEl}
						style={`top:${blockMenuTop ?? blockRailTop + 34}px${blockMenuLeft !== null ? `; left:${blockMenuLeft}px` : blockRailNested ? `; left:${blockRailLeft + 34}px` : ""}`}
					>
						<button
							type="button"
							role="menuitem"
							disabled={blockIndex <= 0}
							onclick={() => moveActiveBlock(-1)}>{t.moveUp}</button
						>
						<button
							type="button"
							role="menuitem"
							disabled={blockIndex >= blockCount - 1}
							onclick={() => moveActiveBlock(1)}>{t.moveDown}</button
						>
						<button type="button" role="menuitem" onclick={duplicateActiveBlock}>{t.duplicateBlock}</button>
						<button
							type="button"
							role="menuitem"
							class="block-rail__menu-danger"
							onclick={deleteActiveBlock}>{t.deleteBlock}</button
						>
					</div>
				{/if}
				{#if blockInsertOpen}
					<div
						class="block-rail__menu block-command-menu"
						class:block-rail__menu--nested={blockRailNested}
						role="dialog"
						aria-label={t.insertMenuAria}
						bind:this={blockInsertMenuEl}
						style={`top:${blockInsertMenuTop ?? blockRailTop + 34}px${blockInsertMenuLeft !== null ? `; left:${blockInsertMenuLeft}px` : blockRailNested ? `; left:${blockRailLeft + 34}px` : ""}${blockInsertMenuMaxHeight ? `; max-height:${blockInsertMenuMaxHeight}px` : ""}`}
					>
						{#if blockInsertUrlMode}
							<form class="block-command-url" onsubmit={submitBlockInsertUrl}>
								<div class="block-command-url__head">
									<button
										type="button"
										class="block-command-url__back"
										aria-label={t.insertBack}
										title={t.insertBack}
										onclick={() => void backToInsertList()}
									>←</button>
									<strong>{insertUrlTitle(blockInsertUrlMode)}</strong>
									<button
										type="button"
										class="block-command-url__close"
										aria-label={t.insertClose}
										title={t.insertClose}
										onclick={() => closeBlockInsertMenu(true)}
									>×</button>
								</div>
								<input
									bind:this={blockInsertUrlEl}
									class="block-command-url__input"
									type="url"
									inputmode="url"
									autocomplete="off"
									spellcheck="false"
									bind:value={blockInsertUrl}
									placeholder={insertUrlPlaceholder(blockInsertUrlMode)}
									aria-label={insertUrlTitle(blockInsertUrlMode)}
									oninput={() => {
										blockInsertError = "";
									}}
								/>
								{#if blockInsertError}
									<p class="block-command-url__error" role="alert">{blockInsertError}</p>
								{/if}
								<p class="block-command-url__hint">{t.insertUrlHint}</p>
								<button type="submit" class="block-command-url__submit">{t.insertUrlConfirm}</button>
							</form>
						{:else}
							<div class="block-command-search">
								<span class="block-command-search__icon" aria-hidden="true">⌕</span>
								<input
									bind:this={blockInsertSearchEl}
									class="block-command-search__input"
									type="text"
									role="combobox"
									aria-label={t.insertSearchAria}
									aria-expanded="true"
									aria-controls="insert-command-list"
									aria-autocomplete="list"
									aria-activedescendant={filteredInsertCommands[blockInsertActive]
										? `insert-command-${filteredInsertCommands[blockInsertActive].id}`
										: undefined}
									autocomplete="off"
									spellcheck="false"
									placeholder={t.insertSearchPlaceholder}
									bind:value={blockInsertQuery}
									oninput={handleInsertSearchInput}
									onkeydown={handleInsertSearchKeydown}
								/>
							</div>
							<div
								id="insert-command-list"
								class="block-command-list"
								role="listbox"
								aria-label={t.insertSearchAria}
							>
								{#if filteredInsertCommands.length}
									{#each filteredInsertCommands as command, index (command.id)}
										{#if index === 0 || filteredInsertCommands[index - 1].group !== command.group}
											<div class="block-command-group" role="presentation">
												{insertGroupLabel(command.group)}
											</div>
										{/if}
										<button
											id={`insert-command-${command.id}`}
											type="button"
											class="block-command-item"
											class:block-command-item--active={index === blockInsertActive}
											role="option"
											aria-selected={index === blockInsertActive}
											onmouseenter={() => {
												blockInsertActive = index;
											}}
											onclick={() => void runInsertCommand(command.id)}
										>
											<span class="block-command-item__icon" aria-hidden="true">{command.icon}</span>
											<span class="block-command-item__copy">
												<span class="block-command-item__label">{command.label}</span>
												<span class="block-command-item__hint">{command.hint}</span>
											</span>
										</button>
									{/each}
								{:else}
									<div class="block-command-empty">{t.insertEmpty}</div>
								{/if}
							</div>
							<div class="block-command-foot">{t.insertFoot}</div>
						{/if}
					</div>
				{/if}
			{/if}
			<div class="write-footer">
				<span>{t.footerLeft}</span>
				<span>{t.footerRight}</span>
			</div>
		</section>
		</div>

		<aside
			bind:this={outlineEl}
			id="editor-outline-panel"
			class="editor-outline"
			class:editor-outline--open={outlineOpen}
			aria-label={t.outlineAria}
			aria-hidden={!outlineOpen}
		>
			<div class="editor-outline__head">
				<div class="editor-outline__title-wrap">
					<span class="editor-outline__kicker">{t.outlineKicker}</span>
					<span class="editor-outline__title">{t.outlineTitle}</span>
				</div>
				<span class="editor-outline__count" aria-hidden="true">{outlineItems.length}</span>
				<button
					type="button"
					class="editor-outline__close"
					title={t.outlineClose}
					aria-label={t.outlineClose}
					onclick={() => closeOutline()}
				>
					<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
						<path d="M2.5 2.5l7 7M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"></path>
					</svg>
				</button>
			</div>
			{#if outlineItems.length}
				<nav class="editor-outline__nav" aria-label={t.outlineNavAria}>
					<ol class="editor-outline__list">
						{#each outlineItems as item, index (item.id)}
							<li class="editor-outline__item" data-level={item.level}>
								<button
									type="button"
									class="editor-outline__link"
									class:editor-outline__link--active={index === outlineActiveIndex}
									title={item.text}
									aria-current={index === outlineActiveIndex ? "location" : undefined}
									onclick={() => void goToOutline(index)}
								>
									<span class="editor-outline__marker" aria-hidden="true"></span>
									<span class="editor-outline__label">{item.text}</span>
								</button>
							</li>
						{/each}
					</ol>
				</nav>
			{:else}
				<div class="editor-outline__empty">
					<span class="editor-outline__empty-icon" aria-hidden="true">H1 · H2 · H3</span>
					<p class="editor-outline__empty-title">{t.outlineEmptyTitle}</p>
					<p class="editor-outline__empty-text">{t.outlineEmptyHint}</p>
				</div>
			{/if}
			<p class="editor-outline__foot">{t.outlineFoot}</p>
		</aside>
	</div>

	{#if editorReady}
		<button
			bind:this={outlineFabEl}
			type="button"
			class="outline-fab"
			class:outline-fab--visible={!outlineOpen}
			title={t.outlineOpen}
			aria-label={t.outlineOpen}
			aria-expanded={outlineOpen}
			aria-controls="editor-outline-panel"
			onclick={toggleOutline}
		>
			<svg viewBox="0 0 18 16" width="15" height="14" aria-hidden="true">
				<path d="M2 3h4M2 8h4M2 13h4M9 3h7M9 8h7M9 13h7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path>
			</svg>
			<span>{t.outlineTitle}</span>
			{#if outlineItems.length}
				<span class="outline-fab__count" aria-hidden="true">{outlineItems.length}</span>
			{/if}
		</button>
	{/if}

	{#if selectedImageId}
		<div
			class="image-toolbar"
			role="toolbar"
			aria-label={t.imageToolbarAria}
			style={`left:${imageToolbarLeft}px;top:${imageToolbarTop}px`}
		>
			<button
				type="button"
				class="image-toolbar__btn"
				class:image-toolbar__btn--active={imageAlign === "left"}
				title={t.imageAlignLeft}
				aria-label={t.imageAlignLeft}
				aria-pressed={imageAlign === "left"}
				onclick={() => setImageAlign("left")}
			>
				<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
					<path d="M2.5 3.5h11M2.5 8h7M2.5 12.5h11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"></path>
				</svg>
			</button>
			<button
				type="button"
				class="image-toolbar__btn"
				class:image-toolbar__btn--active={imageAlign === "center"}
				title={t.imageAlignCenter}
				aria-label={t.imageAlignCenter}
				aria-pressed={imageAlign === "center"}
				onclick={() => setImageAlign("center")}
			>
				<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
					<path d="M2.5 3.5h11M4.5 8h7M2.5 12.5h11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"></path>
				</svg>
			</button>
			<button
				type="button"
				class="image-toolbar__btn"
				class:image-toolbar__btn--active={imageAlign === "right"}
				title={t.imageAlignRight}
				aria-label={t.imageAlignRight}
				aria-pressed={imageAlign === "right"}
				onclick={() => setImageAlign("right")}
			>
				<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
					<path d="M2.5 3.5h11M6.5 8h7M2.5 12.5h11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"></path>
				</svg>
			</button>
			<span class="image-toolbar__divider" aria-hidden="true"></span>
			<button
				type="button"
				class="image-toolbar__btn image-toolbar__btn--text"
				title={t.imageResetSize}
				aria-label={t.imageResetSize}
				disabled={!imageHasCustomWidth}
				onclick={resetImageSize}
			>{t.imageResetSizeShort}</button>
		</div>
		<button
			type="button"
			class="image-remove-btn"
			style={`left:${imageRemoveLeft}px;top:${imageRemoveTop}px`}
			title={t.imageRemove}
			aria-label={t.imageRemove}
			onclick={removeSelectedImage}
		>
			<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
				<path d="M5 5l10 10M15 5 5 15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"></path>
			</svg>
		</button>
		<div
			class="image-resize-handle"
			role="separator"
			aria-orientation="vertical"
			aria-label={t.imageResizeAria}
			title={t.imageResizeAria}
			style={`left:${imageHandleLeft}px;top:${imageHandleTop}px`}
			onpointerdown={startImageResize}
		>
			<span class="image-resize-handle__grip" aria-hidden="true"></span>
		</div>
		{#if imageResizing}
			<span
				class="image-resize-badge"
				style={`left:${imageHandleLeft}px;top:${imageHandleTop}px`}
			>{imageResizePercent}%</span>
		{/if}
	{/if}
	{#if toolbarVisible}
		<div
			bind:this={toolbarEl}
			class="selection-toolbar"
			role="toolbar"
			aria-label={selectedText ? t.toolbarAriaSelected.replace("{text}", selectedText) : t.toolbarAria}
			style={`left:${toolbarLeft}px; top:${toolbarTop}px`}
			use:keepSelection
		>
			<div class="selection-toolbar__row">
				<button
					type="button"
					class="tool-btn"
					class:tool-btn--active={formatState.block === "H1"}
					title={t.h1Title}
					aria-label={t.h1Title}
					onclick={() => toggleBlock("H1")}>{t.h1Short}</button
				>
				<button
					type="button"
					class="tool-btn"
					class:tool-btn--active={formatState.block === "H2"}
					title={t.h2Title}
					aria-label={t.h2Title}
					onclick={() => toggleBlock("H2")}>{t.h2Short}</button
				>
				<button
					type="button"
					class="tool-btn"
					class:tool-btn--active={formatState.block === "H3"}
					title={t.h3Title}
					aria-label={t.h3Title}
					onclick={() => toggleBlock("H3")}>{t.h3Short}</button
				>
				<span class="selection-toolbar__divider" aria-hidden="true"></span>
				<button
					type="button"
					class="tool-btn tool-btn--bold"
					class:tool-btn--active={formatState.bold}
					title={t.boldTitle}
					aria-label={t.boldTitle}
					aria-pressed={formatState.bold}
					onclick={() => runCommand("bold")}>{t.boldShort}</button
				>
				<button
					type="button"
					class="tool-btn tool-btn--italic"
					class:tool-btn--active={formatState.italic}
					title={t.italicTitle}
					aria-label={t.italicTitle}
					aria-pressed={formatState.italic}
					onclick={() => runCommand("italic")}>{t.italicShort}</button
				>
				<button
					type="button"
					class="tool-btn tool-btn--underline"
					class:tool-btn--active={formatState.underline}
					title={t.underlineTitle}
					aria-label={t.underlineTitle}
					aria-pressed={formatState.underline}
					onclick={() => runCommand("underline")}>{t.underlineShort}</button
				>
				<button
					type="button"
					class="tool-btn tool-btn--strike"
					class:tool-btn--active={formatState.strike}
					title={t.strikeTitle}
					aria-label={t.strikeTitle}
					aria-pressed={formatState.strike}
					onclick={() => runCommand("strikeThrough")}>{t.strikeShort}</button
				>
				<span class="selection-toolbar__divider" aria-hidden="true"></span>
				<button
					type="button"
					class="tool-btn tool-btn--text"
					class:tool-btn--active={activePalette === "ink"}
					title={t.inkTitle}
					aria-label={t.inkTitle}
					aria-expanded={activePalette === "ink"}
					onclick={() => togglePalette("ink")}>{t.inkShort}</button
				>
				<button
					type="button"
					class="tool-btn tool-btn--text"
					class:tool-btn--active={activePalette === "highlight"}
					title={t.highlightTitle}
					aria-label={t.highlightTitle}
					aria-expanded={activePalette === "highlight"}
					onclick={() => togglePalette("highlight")}>{t.highlightShort}</button
				>
				<button
					type="button"
					class="tool-btn tool-btn--text"
					class:tool-btn--active={activePalette === "font"}
					title={t.fontTitle}
					aria-label={t.fontTitle}
					aria-expanded={activePalette === "font"}
					onclick={() => togglePalette("font")}>{t.fontShort}</button
				>
				<span class="selection-toolbar__divider" aria-hidden="true"></span>
				<button
					type="button"
					class="tool-btn tool-btn--text"
					class:tool-btn--active={formatState.block === "BLOCKQUOTE"}
					title={t.quoteTitle}
					aria-label={t.quoteTitle}
					aria-pressed={formatState.block === "BLOCKQUOTE"}
					onclick={() => toggleBlock("BLOCKQUOTE")}>{t.quoteTitle}</button
				>
				<button
					type="button"
					class="tool-btn tool-btn--text"
					title={t.bulletsTitle}
					aria-label={t.bulletsTitle}
					onclick={() => runCommand("insertUnorderedList")}>{t.bulletsShort}</button
				>
				<button
					type="button"
					class="tool-btn tool-btn--text"
					title={t.numberedTitle}
					aria-label={t.numberedTitle}
					onclick={() => runCommand("insertOrderedList")}>{t.numberedShort}</button
				>
				<button
					type="button"
					class="tool-btn tool-btn--text"
					class:tool-btn--active={formatState.task}
					title={t.tasksTitle}
					aria-label={t.tasksTitle}
					aria-pressed={formatState.task}
					onclick={toggleTaskList}>{t.tasksShort}</button
				>
				<button
					type="button"
					class="tool-btn tool-btn--text tool-btn--muted"
					title={t.clearTitle}
					aria-label={t.clearAria}
					onclick={clearFormatting}>{t.clearShort}</button
				>
			</div>
			{#if activePalette === "ink"}
				<div class="selection-toolbar__palette">
					{#each INK_COLORS as swatch (swatch.value)}
						{@const label = swatchName(swatch)}
						<button
							type="button"
							class="tool-swatch"
							style={`background:${swatch.value}`}
							title={t.inkSwatchTitle.replace("{name}", label)}
							aria-label={t.inkSwatchTitle.replace("{name}", label)}
							onclick={() => applyColor(swatch.value, "ink")}
						></button>
					{/each}
					<input
						class="tool-color-input"
						type="color"
						aria-label={t.customInkAria}
						bind:value={customInkHex}
					/>
					<button
						type="button"
						class="tool-btn tool-btn--text"
						onclick={() => applyColor(customInkHex, "ink")}>{t.apply}</button
					>
				</div>
			{:else if activePalette === "highlight"}
				<div class="selection-toolbar__palette">
					{#each HIGHLIGHT_COLORS as swatch (swatch.value)}
						{@const label = swatchName(swatch)}
						<button
							type="button"
							class="tool-swatch"
							style={`background:${swatch.value}`}
							title={t.highlightSwatchTitle.replace("{name}", label)}
							aria-label={t.highlightSwatchTitle.replace("{name}", label)}
							onclick={() => applyColor(swatch.value, "highlight")}
						></button>
					{/each}
					<input
						class="tool-color-input"
						type="color"
						aria-label={t.customHighlightAria}
						bind:value={customHighlightHex}
					/>
					<button
						type="button"
						class="tool-btn tool-btn--text"
						onclick={() => applyColor(customHighlightHex, "highlight")}>{t.apply}</button
					>
				</div>
			{:else if activePalette === "font"}
				<div class="selection-toolbar__palette">
					{#each FONT_STYLES as style (style.value)}
						{@const label = fontName(style)}
						<button
							type="button"
							class="tool-font-btn"
							style={`font-family:${FONT_FAMILY_CSS[style.value]}`}
							title={t.fontOptionAria.replace("{name}", label)}
							aria-label={t.fontOptionAria.replace("{name}", label)}
							onclick={() => applyFont(style.value)}
						>
							<span>{fontSample(style.sample)}</span>
							<small>{label}</small>
						</button>
					{/each}
				</div>
			{/if}
		</div>
	{/if}

	{#if saveMessage}
		<p class="editor-toast" data-kind={saveMessage.kind} role="status">{saveMessage.text}</p>
	{/if}

	{#if showImageFab}
		<button
			type="button"
			class="image-upload-btn image-fab attachment-fab"
			title={t.attachmentAddTitle}
			aria-label={t.attachmentAddTitle}
			disabled={attachmentBusy}
			onclick={pickAttachment}
		>
			<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<path d="M12 3v11m0 0 4-4m-4 4-4-4M5 19h14"></path>
			</svg>
			<span>{attachmentBusy ? t.attachmentUploading : t.attachmentAdd}</span>
		</button>
		<button
			type="button"
			class="image-upload-btn image-fab"
			title={t.imageAddTitle}
			aria-label={t.imageAddTitle}
			disabled={imageBusy}
			onclick={pickImage}
		>
			<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
				<rect x="3" y="3" width="18" height="18" rx="3"></rect>
				<circle cx="8.5" cy="8.5" r="1.5"></circle>
				<path d="M21 15l-5-5L5 21"></path>
			</svg>
			<span>{imageBusy ? t.imageUploading : t.imageAdd}</span>
		</button>
	{/if}

	{#if shareOpen}
		<div
			class="share-backdrop"
			role="presentation"
			onclick={(event) => {
				if (event.target === event.currentTarget) closeShare();
			}}
		>
			<div
				class="share-dialog"
				id="share-dialog"
				bind:this={shareDialogEl}
				role="dialog"
				aria-modal="true"
				aria-labelledby="share-dialog-title"
				tabindex="-1"
				onkeydown={handleShareDialogKeydown}
			>
				<header class="share-dialog__head">
					<div class="share-dialog__heading">
						<span class="share-dialog__kicker">{shareT.publicBadge}</span>
						<h2 id="share-dialog-title">{shareT.dialogTitle}</h2>
					</div>
					<button
						type="button"
						class="share-dialog__close"
						title={shareT.close}
						aria-label={shareT.close}
						disabled={shareBusy !== null}
						onclick={closeShare}
					>×</button>
				</header>

				{#if shareLoading}
					<p class="share-dialog__loading" role="status">{shareT.loading}</p>
				{:else if shareEnabled && shareUrl}
					<p class="share-dialog__lead">{shareT.dialogLeadReadOnly}</p>
					<div class="share-status">
						<span class="share-status__dot" aria-hidden="true"></span>
						<div class="share-status__copy">
							<strong>{shareT.activeTitle}</strong>
							<p>{shareT.activeHint}</p>
						</div>
						<span class="share-status__badge">{shareT.activeBadge}</span>
					</div>
					<label class="share-link-label" for="share-link-input">{shareT.linkLabel}</label>
					<div class="share-link-row">
						<input
							id="share-link-input"
							bind:this={shareInputEl}
							class="share-link-input"
							type="text"
							readonly
							value={shareUrl}
							onfocus={(event) => event.currentTarget.select()}
						/>
						<button type="button" class="btn btn--small btn--primary share-copy-btn" onclick={copyShareLink}>
							{shareCopied ? shareT.copied : shareT.copy}
						</button>
					</div>
					<div class="share-dialog__actions">
						<a class="btn btn--small btn--ghost" href={shareUrl} target="_blank" rel="noopener noreferrer">
							{shareT.open} ↗
						</a>
						<button
							type="button"
							class="btn btn--small btn--ghost"
							disabled={shareBusy !== null}
							onclick={() => createShareLink(true)}
						>
							{shareBusy === "regenerate" ? shareT.regenerating : shareT.regenerate}
						</button>
						<button
							type="button"
							class="btn btn--small share-disable-btn"
							disabled={shareBusy !== null}
							onclick={disableShare}
						>
							{shareBusy === "disable" ? shareT.disabling : shareT.disable}
						</button>
					</div>
				{:else}
					<p class="share-dialog__lead">{shareT.dialogLead}</p>
					<div class="share-off">
						<span class="share-off__icon" aria-hidden="true">
							<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
								<path d="M10 2.8 3.5 5.4v4.4c0 3.6 2.5 6.3 6.5 7.4 4-1.1 6.5-3.8 6.5-7.4V5.4L10 2.8Z"></path>
								<path d="M7.7 10.1 9.3 11.7 12.6 8.4"></path>
							</svg>
						</span>
						<p>{shareT.disabledNote}</p>
					</div>
					{#if !savedId || dirty}
						<p class="share-dialog__hint">{shareT.needsSave}</p>
					{/if}
					<div class="share-dialog__actions">
						<button type="button" class="btn btn--small btn--ghost" disabled={shareBusy !== null} onclick={closeShare}>
							{shareT.close}
						</button>
						<button
							type="button"
							class="btn btn--small btn--primary"
							disabled={shareBusy !== null}
							onclick={() => createShareLink(false)}
						>
							{shareBusy === "save" ? t.saving : shareBusy === "create" ? shareT.creating : !savedId || dirty ? shareT.saveAndCreate : shareT.create}
						</button>
					</div>
				{/if}

				{#if shareError}
					<p class="share-dialog__error" role="alert">{shareError}</p>
				{/if}
				{#if shareNotice}
					<p class="share-dialog__notice" role="status">{shareNotice}</p>
				{/if}
			</div>
		</div>
	{/if}
</div>

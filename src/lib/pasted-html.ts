/**
 * Rich clipboard importer for the diary editor.
 *
 * Notion (and similar editors) put semantic HTML on the clipboard, mixed with
 * editor-specific wrapper elements and inline styles. The website stores a
 * much smaller, sanitized HTML subset, so pasted content is rebuilt here from
 * an allowlist instead of inserting the clipboard markup verbatim.
 */

const DROP_TAGS = new Set([
	"SCRIPT",
	"STYLE",
	"NOSCRIPT",
	"META",
	"LINK",
	"TITLE",
	"HEAD",
	"IFRAME",
	"OBJECT",
	"EMBED",
	"SVG",
	"MATH",
	"TEMPLATE",
	"CANVAS",
	"VIDEO",
	"AUDIO",
	"SOURCE",
	"TRACK",
	"MAP",
	"AREA",
	"BASE",
	"FORM",
	"BUTTON",
	"SELECT",
	"OPTION",
	"TEXTAREA",
	"DIALOG",
]);

const CONTAINER_TAGS = new Set([
	"HTML",
	"BODY",
	"ARTICLE",
	"SECTION",
	"MAIN",
	"HEADER",
	"FOOTER",
	"ASIDE",
	"NAV",
	"DETAILS",
	"SUMMARY",
	"ADDRESS",
	"DL",
	"DT",
	"DD",
	"CAPTION",
]);

const BLOCK_TAGS = new Set([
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
	"LI",
	"PRE",
	"HR",
	"TABLE",
	"THEAD",
	"TBODY",
	"TFOOT",
	"TR",
	"TH",
	"TD",
	"FIGURE",
	"FIGCAPTION",
	...CONTAINER_TAGS,
]);

const INLINE_FORMAT_TAGS: Record<string, string> = {
	STRONG: "strong",
	B: "strong",
	EM: "em",
	I: "em",
	U: "u",
	S: "s",
	STRIKE: "s",
	DEL: "s",
	MARK: "mark",
	CODE: "code",
	SPAN: "span",
	KBD: "code",
	SAMP: "code",
	VAR: "em",
	SUB: "sub",
	SUP: "sup",
	SMALL: "span",
	BIG: "span",
	FONT: "span",
	Q: "q",
	CITE: "em",
	ABBR: "span",
	TIME: "span",
	LABEL: "span",
};

const SAFE_FONT_FAMILY_RE = /^[A-Za-z0-9\s,'"-]+$/;

const NAMED_COLORS: Record<string, string> = {
	black: "#000000",
	white: "#ffffff",
	red: "#ff0000",
	green: "#008000",
	blue: "#0000ff",
	yellow: "#ffff00",
	orange: "#ffa500",
	purple: "#800080",
	pink: "#ffc0cb",
	gray: "#808080",
	grey: "#808080",
	silver: "#c0c0c0",
	navy: "#000080",
	teal: "#008080",
	maroon: "#800000",
	olive: "#808000",
	lime: "#00ff00",
	aqua: "#00ffff",
	cyan: "#00ffff",
	fuchsia: "#ff00ff",
	magenta: "#ff00ff",
};

function isElement(node: Node): node is HTMLElement {
	return node.nodeType === 1;
}

function tagNameOf(node: Node): string {
	return isElement(node) ? node.tagName.toUpperCase() : "";
}

/** Convert inline CSS/rgb(a) colors into the small palette accepted by render-time sanitization. */
export function normalizeCssColor(value: string | null | undefined): string | null {
	if (typeof value !== "string") return null;
	const trimmed = value.trim().toLowerCase();
	if (!trimmed || trimmed === "transparent" || trimmed === "inherit" || trimmed === "initial") return null;

	const named = NAMED_COLORS[trimmed];
	if (named) return named;

	const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(trimmed);
	if (hex) {
		const raw = hex[1];
		const full =
			raw.length === 3
				? raw
						.split("")
						.map((part) => part + part)
						.join("")
				: raw;
		return `#${full}`;
	}

	const rgb =
		/^rgba?\(\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)(?:\s*[,/]\s*([0-9.]+)(%?))?\s*\)$/.exec(
			trimmed,
		);
	if (!rgb) return null;
	const channels = [rgb[1], rgb[2], rgb[3]].map((part) => Math.max(0, Math.min(255, Math.round(Number(part)))));
	if (channels.some((channel) => !Number.isFinite(channel))) return null;
	const alphaText = rgb[4];
	let alpha = 1;
	if (alphaText !== undefined) {
		alpha = Number(alphaText) / (rgb[5] === "%" ? 100 : 1);
		if (!Number.isFinite(alpha)) return null;
		alpha = Math.max(0, Math.min(1, alpha));
	}
	if (alpha <= 0.001) return null;
	const toHex = (channel: number) => channel.toString(16).padStart(2, "0");
	if (alpha >= 0.999) return `#${channels.map(toHex).join("")}`;
	const alphaString = String(Math.round(alpha * 1000) / 1000);
	return `rgba(${channels.join(", ")}, ${alphaString})`;
}

function safeStyleText(element: HTMLElement): string {
	const parts: string[] = [];
	const style = element.style;

	const background = normalizeCssColor(style.backgroundColor);
	const color = normalizeCssColor(style.color || element.getAttribute("color"));
	if (color && !isThemeDefaultNeutral(color, background)) parts.push(`color:${color}`);
	if (background) parts.push(`background-color:${background}`);

	const fontFamily = style.fontFamily.trim();
	if (fontFamily && SAFE_FONT_FAMILY_RE.test(fontFamily)) parts.push(`font-family:${fontFamily}`);

	const fontWeight = style.fontWeight.trim().toLowerCase();
	if (/^(normal|bold|bolder|lighter|[1-9]00)$/.test(fontWeight)) parts.push(`font-weight:${fontWeight}`);

	const fontStyle = style.fontStyle.trim().toLowerCase();
	if (/^(normal|italic|oblique)$/.test(fontStyle)) parts.push(`font-style:${fontStyle}`);

	const decorationRaw = (style.textDecorationLine || style.textDecoration || "").toLowerCase();
	const hasUnderline = decorationRaw.includes("underline");
	const hasLineThrough = decorationRaw.includes("line-through");
	let decoration = "";
	if (hasUnderline && hasLineThrough) decoration = "underline line-through";
	else if (hasUnderline) decoration = "underline";
	else if (hasLineThrough) decoration = "line-through";
	if (decoration) parts.push(`text-decoration:${decoration}`);

	return parts.join(";");
}

function parseNormalizedColor(value: string | null): { r: number; g: number; b: number; a: number } | null {
	if (!value) return null;
	const hex = /^#([0-9a-f]{6})$/i.exec(value);
	if (hex) {
		const raw = hex[1];
		return {
			r: Number.parseInt(raw.slice(0, 2), 16),
			g: Number.parseInt(raw.slice(2, 4), 16),
			b: Number.parseInt(raw.slice(4, 6), 16),
			a: 1,
		};
	}
	const rgba = /^rgba\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)\s*\)$/i.exec(value);
	if (!rgba) return null;
	return { r: Number(rgba[1]), g: Number(rgba[2]), b: Number(rgba[3]), a: Number(rgba[4]) };
}

function perceivedLuminance(color: { r: number; g: number; b: number }): number {
	return (0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b) / 255;
}

/**
 * Notion exports its theme's default text colour inline (near-white in dark mode,
 * near-black in light mode). Keeping that colour verbatim makes pasted text
 * unreadable on the diary's light paper. Neutral extremes with no contrasting
 * background are theme defaults, not an intentional colour choice.
 */
function isThemeDefaultNeutral(color: string, background: string | null): boolean {
	const parsed = parseNormalizedColor(color);
	if (!parsed || parsed.a < 0.85) return false;
	const max = Math.max(parsed.r, parsed.g, parsed.b);
	const min = Math.min(parsed.r, parsed.g, parsed.b);
	const chroma = (max - min) / 255;
	if (chroma > 0.12) return false;
	const luma = perceivedLuminance(parsed);
	if (luma <= 0.2) return true;
	if (luma < 0.82) return false;
	const backgroundParsed = parseNormalizedColor(background);
	const hasDarkBackground =
		Boolean(backgroundParsed && backgroundParsed.a > 0.5) &&
		perceivedLuminance(backgroundParsed as { r: number; g: number; b: number }) < 0.45;
	return !hasDarkBackground;
}

function copySafeStyle(source: HTMLElement, target: HTMLElement): void {
	const style = safeStyleText(source);
	if (style) target.setAttribute("style", style);
}

/** Normalize an href and reject dangerous schemes. */
export function safeLinkHref(raw: string | null | undefined): string | null {
	if (typeof raw !== "string") return null;
	const value = raw.trim();
	if (!value) return null;
	if (/^(javascript|data|vbscript|file|blob):/i.test(value)) return null;
	if (value.startsWith("//")) return `https:${value}`;
	if (value.startsWith("#")) return null;
	if (value.startsWith("www.")) return `https://${value}`;
	if (value.startsWith("/")) return value;
	try {
		const parsed = new URL(value);
		if (!["http:", "https:", "mailto:", "tel:"].includes(parsed.protocol)) return null;
		return parsed.href;
	} catch {
		return null;
	}
}

function appendLink(rawHref: string | null | undefined, source: HTMLElement | null, target: Node): boolean {
	const href = safeLinkHref(rawHref);
	if (!href) return false;
	const a = document.createElement("a");
	a.setAttribute("href", href);
	a.setAttribute("target", "_blank");
	a.setAttribute("rel", "noopener noreferrer nofollow");
	if (source) {
		const title = source.getAttribute("title");
		if (title) a.setAttribute("title", title);
		copySafeStyle(source, a);
	}
	target.appendChild(a);
	return true;
}

function cleanImage(element: HTMLElement): HTMLImageElement | null {
	let src = (element.getAttribute("src") || "").trim();
	if (src.startsWith("//")) src = `https:${src}`;
	const isInternal = /^\/api\/media\/[a-f0-9]{24}$/.test(src);
	if (!isInternal && !/^https?:\/\//i.test(src)) return null;
	const img = document.createElement("img");
	img.setAttribute("src", src);
	const alt = element.getAttribute("alt");
	if (alt) img.setAttribute("alt", alt.slice(0, 300));
	const title = element.getAttribute("title");
	if (title) img.setAttribute("title", title.slice(0, 300));
	img.setAttribute("loading", "lazy");
	img.setAttribute("decoding", "async");
	return img;
}

function cleanInlineNode(node: Node, target: Node): void {
	if (node.nodeType === 3) {
		target.appendChild(document.createTextNode(node.nodeValue || ""));
		return;
	}
	if (!isElement(node)) return;
	const tag = node.tagName.toUpperCase();
	if (DROP_TAGS.has(tag)) return;

	if (tag === "BR") {
		target.appendChild(document.createElement("br"));
		return;
	}
	if (tag === "WBR") return;

	if (tag === "IMG") {
		const img = cleanImage(node);
		if (img) target.appendChild(img);
		return;
	}

	if (tag === "INPUT") {
		const input = node as HTMLInputElement;
		if ((input.type || "").toLowerCase() !== "checkbox") return;
		const checkbox = document.createElement("input");
		checkbox.setAttribute("type", "checkbox");
		if (input.checked || input.hasAttribute("checked")) checkbox.setAttribute("checked", "");
		target.appendChild(checkbox);
		return;
	}

	if (tag === "A") {
		const a = appendLink(node.getAttribute("href") || node.getAttribute("data-href"), node, target);
		if (a) {
			const anchor = target.lastChild as HTMLElement;
			cleanInlineChildren(node, anchor);
			// A link without visible text is useless; leave an empty anchor out.
			if (!anchor.textContent?.trim() && !anchor.querySelector("img, br")) anchor.remove();
		} else {
			cleanInlineChildren(node, target);
		}
		return;
	}

	if (INLINE_FORMAT_TAGS[tag]) {
		const mapped = INLINE_FORMAT_TAGS[tag];
		// Avoid nesting code inside code spans copied from Notion.
		const outputTag = mapped === "code" && isElement(target) && targetTag(target) === "code" ? "span" : mapped;
		const output = document.createElement(outputTag);
		if (tag === "CODE") {
			const language = /(?:^|\s)(language-[a-z0-9_+-]+)/i.exec(node.className);
			if (language && outputTag !== "span") output.className = language[1];
		}
		copySafeStyle(node, output);
		cleanInlineChildren(node, output);
		target.appendChild(output);
		return;
	}

	if (BLOCK_TAGS.has(tag)) {
		// Block content nested where only inline content is legal: flatten it with line breaks.
		if (target.childNodes.length > 0 && targetTag(target) !== "pre") target.appendChild(document.createElement("br"));
		cleanInlineChildren(node, target);
		if (targetTag(target) !== "pre") target.appendChild(document.createElement("br"));
		return;
	}

	// Unknown inline element: keep its children, drop the wrapper.
	cleanInlineChildren(node, target);
}

function targetTag(target: Node): string {
	return isElement(target) ? target.tagName.toUpperCase() : "";
}

function cleanInlineChildren(source: Node, target: Node): void {
	for (const child of Array.from(source.childNodes)) cleanInlineNode(child, target);
}

function hasBlockDescendant(element: HTMLElement): boolean {
	for (const child of Array.from(element.children)) {
		const tag = child.tagName.toUpperCase();
		if (tag !== "BR" && BLOCK_TAGS.has(tag)) return true;
		if (hasBlockDescendant(child as HTMLElement)) return true;
	}
	return false;
}

function isMeaningfulInline(nodes: Node[]): boolean {
	return nodes.some((node) => {
		if (node.nodeType === 3) return Boolean((node.nodeValue || "").trim());
		return node.nodeType === 1;
	});
}

function appendInlineAsParagraph(nodes: Node[], output: Node): void {
	// Clipboard HTML often indents tags with whitespace-only text nodes; drop those at the edges.
	let start = 0;
	let end = nodes.length;
	while (start < end && nodes[start].nodeType === 3 && !(nodes[start].nodeValue || "").trim()) start += 1;
	while (end > start && nodes[end - 1].nodeType === 3 && !(nodes[end - 1].nodeValue || "").trim()) end -= 1;
	const slice = nodes.slice(start, end);
	if (!isMeaningfulInline(slice)) return;
	const p = document.createElement("p");
	for (const node of slice) p.appendChild(node);
	output.appendChild(p);
}

function cleanListElement(listSource: HTMLElement): HTMLElement {
	const ordered = listSource.tagName.toUpperCase() === "OL";
	const list = document.createElement(ordered ? "ol" : "ul");
	copySafeStyle(listSource, list);
	if (ordered) {
		const start = Number.parseInt(listSource.getAttribute("start") || "", 10);
		if (Number.isFinite(start) && start !== 1) list.setAttribute("start", String(start));
	}

	let taskItems = 0;
	let itemCount = 0;

	const appendItem = (itemSource: HTMLElement, tag: string) => {
		if (tag === "LI") {
			const result = cleanListItem(itemSource, ordered);
			list.appendChild(result.li);
			itemCount += 1;
			if (result.isTask) taskItems += 1;
			return;
		}
		// Some clipboard serializers wrap each list item in a div/article.
		if (hasBlockDescendant(itemSource) || itemSource.querySelector("li")) {
			const nested = itemSource.querySelectorAll(":scope > li");
			if (nested.length) {
				for (const child of Array.from(nested)) appendItem(child as HTMLElement, "LI");
				return;
			}
		}
		const li = document.createElement("li");
		if (tag === "DIV" || tag === "P") cleanInlineChildren(itemSource, li);
		else cleanInlineNode(itemSource, li);
		if ((li.textContent || "").trim() || li.querySelector("img, input, br")) {
			list.appendChild(li);
			itemCount += 1;
		}
	};

	const visit = (parent: Node) => {
		for (const child of Array.from(parent.childNodes)) {
			if (!isElement(child)) {
				if ((child.nodeValue || "").trim()) {
					const li = document.createElement("li");
					cleanInlineNode(child, li);
					list.appendChild(li);
					itemCount += 1;
				}
				continue;
			}
			const tag = child.tagName.toUpperCase();
			if (tag === "UL" || tag === "OL") {
				// Stray nested list directly inside a list: attach it to the previous item when possible.
				const nestedList = cleanListElement(child);
				const previous = list.lastElementChild;
				if (previous) previous.appendChild(nestedList);
				else list.appendChild(nestedList);
				continue;
			}
			if (DROP_TAGS.has(tag)) continue;
			appendItem(child, tag);
		}
	};

	visit(listSource);
	if (taskItems > 0 && itemCount > 0) list.className = "contains-task-list";
	return list;
}

function cleanListItem(itemSource: HTMLElement, _ordered: boolean): { li: HTMLLIElement; isTask: boolean } {
	const li = document.createElement("li");
	const inlineNodes: Node[] = [];
	const nestedLists: HTMLElement[] = [];
	let isTask = false;
	let checked = false;

	const holder = document.createDocumentFragment();
	const appendBreak = () => {
		if (inlineNodes.length > 0) {
			const br = document.createElement("br");
			inlineNodes.push(br);
			holder.appendChild(br);
		}
	};

	const collect = (node: Node) => {
		if (!isElement(node)) {
			if (node.nodeType === 3 && node.nodeValue) {
				const text = document.createTextNode(node.nodeValue);
				inlineNodes.push(text);
				holder.appendChild(text);
			}
			return;
		}
		const tag = node.tagName.toUpperCase();
		if (DROP_TAGS.has(tag)) return;
		const classList = node.classList;
		if (
			classList.contains("checkbox") ||
			classList.contains("todo-checkbox") ||
			classList.contains("notion-checkbox")
		) {
			isTask = true;
			checked =
				checked ||
				classList.contains("checkbox-on") ||
				classList.contains("checked") ||
				node.getAttribute("aria-checked") === "true";
			return;
		}
		if (tag === "UL" || tag === "OL") {
			nestedLists.push(node);
			return;
		}
		if (tag === "INPUT") {
			const input = node as HTMLInputElement;
			if ((input.type || "").toLowerCase() === "checkbox") {
				isTask = true;
				checked = checked || input.checked || input.hasAttribute("checked");
			}
			return;
		}
		if (tag === "P" || tag === "DIV" || tag === "SECTION" || tag === "ARTICLE" || tag === "LABEL") {
			const containsNestedList = Boolean(node.querySelector("ul, ol"));
			if (!containsNestedList) {
				// A leaf wrapper inside a list item is just the item's text.
				for (const child of Array.from(node.childNodes)) {
					const before = inlineNodes.length;
					collect(child);
					if (inlineNodes.length > before) appendBreak();
				}
				return;
			}
			appendBreak();
			for (const child of Array.from(node.childNodes)) collect(child);
			appendBreak();
			return;
		}
		const before = inlineNodes.length;
		const fragment = document.createDocumentFragment();
		cleanInlineNode(node, fragment);
		for (const cleaned of Array.from(fragment.childNodes)) {
			inlineNodes.push(cleaned);
			holder.appendChild(cleaned);
		}
		if (inlineNodes.length > before) appendBreak();
	};

	for (const child of Array.from(itemSource.childNodes)) collect(child);

	// appendBreak() adds trailing breaks; remove them from the end.
	while (inlineNodes.length && inlineNodes[inlineNodes.length - 1].nodeType === 1 && tagNameOf(inlineNodes[inlineNodes.length - 1]) === "BR") {
		const br = inlineNodes.pop();
		br?.parentNode?.removeChild(br);
	}

	if (isTask) {
		li.className = "task-list-item";
		const checkbox = document.createElement("input");
		checkbox.setAttribute("type", "checkbox");
		if (checked) checkbox.setAttribute("checked", "");
		li.appendChild(checkbox);
		li.appendChild(document.createTextNode(" "));
	}
	li.appendChild(holder);
	for (const nested of nestedLists) li.appendChild(cleanListElement(nested));
	return { li, isTask };
}

function cleanTable(source: HTMLElement): HTMLTableElement {
	const table = document.createElement("table");
	copySafeStyle(source, table);
	const rows: HTMLTableRowElement[] = [];
	const collectRows = (node: Node) => {
		for (const child of Array.from(node.childNodes)) {
			if (!isElement(child)) continue;
			const tag = child.tagName.toUpperCase();
			if (tag === "TR") {
				rows.push(child as HTMLTableRowElement);
				continue;
			}
			if (tag === "THEAD" || tag === "TBODY" || tag === "TFOOT" || CONTAINER_TAGS.has(tag)) {
				collectRows(child);
			}
		}
	};
	for (const child of Array.from(source.children)) {
		const tag = child.tagName.toUpperCase();
		if (tag === "TR") rows.push(child as HTMLTableRowElement);
		else if (tag === "THEAD" || tag === "TBODY" || tag === "TFOOT" || CONTAINER_TAGS.has(tag)) collectRows(child);
	}
	const tbody = document.createElement("tbody");
	for (const rowSource of rows) {
		const tr = document.createElement("tr");
		for (const cellSource of Array.from(rowSource.children)) {
			const cellTag = cellSource.tagName.toUpperCase();
			if (cellTag !== "TD" && cellTag !== "TH") continue;
			const cell = document.createElement(cellTag.toLowerCase());
			copySafeStyle(cellSource as HTMLElement, cell);
			for (const attr of ["colspan", "rowspan", "align"]) {
				const value = cellSource.getAttribute(attr);
				if (attr === "align") {
					if (value && /^(left|center|right)$/i.test(value)) cell.setAttribute("align", value.toLowerCase());
				} else if (value && /^\d{1,3}$/.test(value)) cell.setAttribute(attr, value);
			}
			const hasRichBlocks = Boolean(cellSource.querySelector("ul, ol, pre, blockquote, h1, h2, h3, h4, h5, h6, table, hr"));
			if (hasRichBlocks) cleanBlocks(cellSource, cell);
			else {
				for (const child of Array.from(cellSource.childNodes)) {
					if (isElement(child) && ["DIV", "P", "SECTION"].includes(child.tagName.toUpperCase())) cleanInlineChildren(child, cell);
					else cleanInlineNode(child, cell);
				}
			}
			tr.appendChild(cell);
		}
		if (tr.children.length) tbody.appendChild(tr);
	}
	table.appendChild(tbody);
	return table;
}

function cleanMediaFigure(source: HTMLElement): HTMLElement | null {
	const mediaId = source.getAttribute("data-media-id") || "";
	const attachmentId = source.getAttribute("data-attachment-id") || "";
	if (/^[a-f0-9]{24}$/.test(mediaId)) {
		const figure = document.createElement("figure");
		figure.className = "diary-figure";
		figure.setAttribute("data-media-id", mediaId);
		const align = source.getAttribute("data-align");
		figure.setAttribute("data-align", align === "left" || align === "right" ? align : "center");
		const width = Number.parseInt(source.getAttribute("data-width") || "", 10);
		if (Number.isFinite(width) && width >= 12 && width <= 100) {
			figure.setAttribute("data-width", String(width));
			figure.setAttribute("style", `width:${width}%`);
		}
		const sourceImg = source.querySelector("img");
		const src = sourceImg?.getAttribute("src") || "";
		if (src.startsWith("/api/media/") || /^https?:\/\//i.test(src) || src.startsWith("blob:")) {
			const img = document.createElement("img");
			img.setAttribute("src", src.startsWith("//") ? `https:${src}` : src);
			img.setAttribute("data-media-id", mediaId);
			const alt = sourceImg?.getAttribute("alt");
			if (alt) img.setAttribute("alt", alt);
			figure.appendChild(img);
		}
		return figure;
	}
	if (/^[a-f0-9]{24}$/.test(attachmentId)) {
		const figure = document.createElement("figure");
		figure.className = "diary-attachment";
		figure.setAttribute("data-attachment-id", attachmentId);
		const icon = document.createElement("span");
		icon.className = "diary-attachment__icon";
		icon.setAttribute("aria-hidden", "true");
		icon.textContent = "↓";
		const meta = document.createElement("span");
		meta.className = "diary-attachment__meta";
		const nameEl = document.createElement("span");
		nameEl.className = "diary-attachment__name";
		const sourceName = source.querySelector(".diary-attachment__name")?.textContent?.trim() || "attachment";
		nameEl.textContent = sourceName.slice(0, 200);
		nameEl.title = nameEl.textContent;
		const sizeEl = document.createElement("span");
		sizeEl.className = "diary-attachment__size";
		sizeEl.textContent = source.querySelector(".diary-attachment__size")?.textContent?.trim() || "";
		meta.append(nameEl, sizeEl);
		const linkSource = source.querySelector("a");
		const download = document.createElement("a");
		download.className = "diary-attachment__download";
		const href = safeLinkHref(linkSource?.getAttribute("href") || `/api/attachments/${attachmentId}`);
		download.setAttribute("href", href || `/api/attachments/${attachmentId}`);
		download.setAttribute("download", sourceName);
		download.textContent = linkSource?.textContent?.trim() || "下载";
		figure.append(icon, meta, download);
		return figure;
	}
	return null;
}

function handleBlockElement(element: HTMLElement, output: Node): void {
	const tag = element.tagName.toUpperCase();
	if (DROP_TAGS.has(tag)) return;

	if (tag === "HR") {
		output.appendChild(document.createElement("hr"));
		return;
	}

	if (tag === "FIGURE") {
		const mediaFigure = cleanMediaFigure(element);
		if (mediaFigure) {
			output.appendChild(mediaFigure);
			return;
		}
		if (hasBlockDescendant(element)) cleanBlocks(element, output);
		else {
			const nodes: Node[] = [];
			const fragment = document.createDocumentFragment();
			cleanInlineChildren(element, fragment);
			for (const child of Array.from(fragment.childNodes)) {
				nodes.push(child);
				fragment.removeChild(child);
			}
			appendInlineAsParagraph(nodes, output);
		}
		return;
	}

	if (tag === "PRE") {
		const pre = document.createElement("pre");
		copySafeStyle(element, pre);
		const code = document.createElement("code");
		const codeSource = element.querySelector("code");
		const classSource = codeSource?.className || element.className;
		const language = /(?:^|\s)(language-[a-z0-9_+-]+)/i.exec(classSource);
		if (language) code.className = language[1];
		const raw = (element.textContent || "").replace(/\r\n?/g, "\n").replace(/\n$/, "");
		if (!raw) return;
		code.textContent = raw;
		pre.appendChild(code);
		output.appendChild(pre);
		return;
	}

	if (tag === "BLOCKQUOTE" || element.className.toLowerCase().includes("notion-callout")) {
		const quote = document.createElement(tag === "BLOCKQUOTE" ? "blockquote" : "div");
		if (tag !== "BLOCKQUOTE") quote.className = "notion-callout";
		copySafeStyle(element, quote);
		if (hasBlockDescendant(element)) cleanBlocks(element, quote);
		else {
			const p = document.createElement("p");
			cleanInlineChildren(element, p);
			if ((p.textContent || "").trim() || p.querySelector("img, a, br")) quote.appendChild(p);
		}
		if ((quote.textContent || "").trim() || quote.querySelector("img, a, ul, ol, pre, table, hr")) output.appendChild(quote);
		return;
	}

	if (tag === "TABLE") {
		const table = cleanTable(element);
		if (table.querySelector("td, th")) output.appendChild(table);
		return;
	}

	if (tag === "UL" || tag === "OL") {
		const list = cleanListElement(element);
		if (list.children.length) output.appendChild(list);
		return;
	}

	if (tag === "LI") {
		// Bare list item outside a list: keep its content as a paragraph.
		const result = cleanListItem(element, false);
		if ((result.li.textContent || "").trim() || result.li.querySelector("img, br")) {
			const p = document.createElement("p");
			for (const child of Array.from(result.li.childNodes)) {
				if (tagNameOf(child) !== "UL" && tagNameOf(child) !== "OL") p.appendChild(child);
			}
			if ((p.textContent || "").trim() || p.querySelector("img, a, br")) output.appendChild(p);
		}
		return;
	}

	if (/^H[1-6]$/.test(tag) || tag === "P") {
		const block = document.createElement(tag.toLowerCase());
		copySafeStyle(element, block);
		cleanInlineChildren(element, block);
		if ((block.textContent || "").trim() || block.querySelector("img, a, br, input")) output.appendChild(block);
		return;
	}

	if (tag === "DIV" || CONTAINER_TAGS.has(tag)) {
		if (hasBlockDescendant(element)) {
			cleanBlocks(element, output);
			return;
		}
		const p = document.createElement("p");
		copySafeStyle(element, p);
		cleanInlineChildren(element, p);
		if ((p.textContent || "").trim() || p.querySelector("img, a, br, input")) output.appendChild(p);
		return;
	}

	// Unknown block-level element: walk its children as blocks.
	if (hasBlockDescendant(element)) cleanBlocks(element, output);
	else {
		const p = document.createElement("p");
		cleanInlineChildren(element, p);
		if ((p.textContent || "").trim() || p.querySelector("img, a, br")) output.appendChild(p);
	}
}

function cleanBlocks(source: Node, output: Node): void {
	let inlineNodes: Node[] = [];
	const flushInline = () => {
		if (!inlineNodes.length) return;
		appendInlineAsParagraph(inlineNodes, output);
		inlineNodes = [];
	};

	for (const child of Array.from(source.childNodes)) {
		if (child.nodeType === 3) {
			const text = child.nodeValue || "";
			if (!text.trim() && inlineNodes.length === 0) continue;
			const node = document.createTextNode(text);
			inlineNodes.push(node);
			continue;
		}
		if (child.nodeType !== 1) continue;
		const element = child as HTMLElement;
		const tag = element.tagName.toUpperCase();
		if (DROP_TAGS.has(tag)) continue;

		if (tag === "BR") {
			const br = document.createElement("br");
			inlineNodes.push(br);
			continue;
		}

		if (BLOCK_TAGS.has(tag)) {
			flushInline();
			handleBlockElement(element, output);
			continue;
		}

		const fragment = document.createDocumentFragment();
		cleanInlineNode(element, fragment);
		for (const node of Array.from(fragment.childNodes)) {
			fragment.removeChild(node);
			inlineNodes.push(node);
		}
	}
	flushInline();
}

/** Convert rich HTML from the clipboard (Notion, browsers, other editors) into the website's safe HTML subset. */
export function convertPastedHtml(rawHtml: string): string {
	if (typeof rawHtml !== "string" || !rawHtml.trim()) return "";
	let doc: Document;
	try {
		doc = new DOMParser().parseFromString(rawHtml, "text/html");
	} catch {
		return "";
	}
	if (!doc.body) return "";
	const output = document.createElement("div");
	cleanBlocks(doc.body, output);
	return output.innerHTML.trim();
}

const URL_IN_TEXT_RE = /(https?:\/\/[^\s<>"'`]+|www\.[^\s<>"'`]+)/gi;

function linkifyText(text: string, target: Node): void {
	let lastIndex = 0;
	URL_IN_TEXT_RE.lastIndex = 0;
	for (const match of text.matchAll(URL_IN_TEXT_RE)) {
		const index = match.index ?? 0;
		if (index > lastIndex) target.appendChild(document.createTextNode(text.slice(lastIndex, index)));
		let candidate = match[0];
		let trailing = "";
		// Keep sentence punctuation outside the link.
		const trimmed = candidate.replace(/[.,;:!?，。；：！？、）)\]}>》」』】]+$/u, "");
		if (trimmed !== candidate) {
			trailing = candidate.slice(trimmed.length);
			candidate = trimmed;
		}
		const href = safeLinkHref(candidate);
		if (href) {
			const a = document.createElement("a");
			a.setAttribute("href", href);
			a.setAttribute("target", "_blank");
			a.setAttribute("rel", "noopener noreferrer nofollow");
			a.textContent = candidate;
			target.appendChild(a);
		} else {
			target.appendChild(document.createTextNode(candidate));
		}
		if (trailing) target.appendChild(document.createTextNode(trailing));
		lastIndex = index + match[0].length;
	}
	if (lastIndex < text.length) target.appendChild(document.createTextNode(text.slice(lastIndex)));
}

/** Plain-text fallback, with automatic linking for bare URLs. */
export function plainTextToInlineHtml(text: string): string {
	if (typeof text !== "string" || !text) return "";
	const output = document.createElement("div");
	linkifyText(text.replace(/\r\n?/g, "\n"), output);
	return output.innerHTML.trim();
}

/** Plain-text fallback, with automatic linking for bare URLs. */
export function plainTextToEditorHtml(text: string): string {
	if (typeof text !== "string" || !text) return "";
	const lines = text.replace(/\r\n?/g, "\n").split("\n");
	const output = document.createElement("div");
	for (const line of lines) {
		const p = document.createElement("p");
		if (!line) {
			p.appendChild(document.createElement("br"));
		} else {
			linkifyText(line, p);
		}
		output.appendChild(p);
	}
	return output.innerHTML.trim();
}

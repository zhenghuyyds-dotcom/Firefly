import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import sanitizeHtml from "sanitize-html";
import { unified } from "unified";
import { FONT_FAMILY_CSS } from "./palette";
import { type CleanStyleRules, EMPTY_STYLE_RULES, type StyledRun, styledRuns } from "./style-rules";

type MdNode = {
	type: string;
	value?: string;
	children?: MdNode[];
	position?: {
		start?: { offset?: number };
		end?: { offset?: number };
	};
	data?: {
		hName?: string;
		hProperties?: Record<string, unknown>;
	};
};

function runToMdast(run: StyledRun): MdNode {
	let node: MdNode = { type: "text", value: run.text };
	if (run.color) {
		node = {
			type: "diaryTextStyle",
			data: {
				hName: "span",
				hProperties: { className: ["diary-text"], style: `color:${run.color}` },
			},
			children: [node],
		};
	}
	if (run.font) {
		node = {
			type: "diaryFontStyle",
			data: {
				hName: "span",
				hProperties: { "data-ff": run.font, style: `font-family:${fontFamilyFor(run.font)}` },
			},
			children: [node],
		};
	}
	if (run.highlight) {
		node = {
			type: "diaryHighlight",
			data: {
				hName: "mark",
				hProperties: {
					className: ["diary-mark"],
					style: `background-color:${run.highlight}`,
				},
			},
			children: [node],
		};
	}
	return node;
}

function fontFamilyFor(font: NonNullable<StyledRun["font"]>): string {
	return FONT_FAMILY_CSS[font];
}

function transformTextNodes(node: MdNode, rules: CleanStyleRules): void {
	if (!node.children || node.type === "code" || node.type === "inlineCode") return;

	for (let index = 0; index < node.children.length; index++) {
		const child = node.children[index];
		if (child.type === "text" && typeof child.value === "string") {
			const offset = child.position?.start?.offset;
			const hasStyles =
				rules.textColors.length + rules.fontStyles.length + rules.highlights.length > 0;
			if (!hasStyles) continue;
			const runs = styledRuns(child.value, offset ?? 0, rules, {
				applyHighlights: offset !== undefined,
			});
			if (runs.some((run) => run.color || run.font || run.highlight)) {
				const replacement = runs.map(runToMdast);
				node.children.splice(index, 1, ...replacement);
				index += replacement.length - 1;
			}
			continue;
		}
		transformTextNodes(child, rules);
	}
}

const sanitizeOptions: sanitizeHtml.IOptions = {
	allowedTags: [
		"h1",
		"h2",
		"h3",
		"h4",
		"h5",
		"h6",
		"p",
		"div",
		"br",
		"hr",
		"blockquote",
		"ul",
		"ol",
		"li",
		"strong",
		"b",
		"em",
		"i",
		"del",
		"s",
		"strike",
		"u",
		"sub",
		"sup",
		"q",
		"mark",
		"code",
		"pre",
		"span",
		"a",
		"img",
		"details",
		"summary",
		"video",
		"audio",
		"figure",
		"table",
		"thead",
		"tbody",
		"tr",
		"th",
		"td",
		"input",
	],
	nonTextTags: [
		"script",
		"style",
		"textarea",
		"option",
		"noscript",
		"iframe",
		"object",
		"embed",
		"svg",
		"math",
		"template",
	],
	allowedAttributes: {
		a: ["href", "title", "target", "rel", "download", "class", "style"],
		img: ["src", "alt", "title", "loading", "decoding", "data-media-id"],
		figure: [
			"class",
			"data-media-id",
			"data-align",
			"data-width",
			"data-attachment-id",
			"style",
		],
		h1: ["style"],
		h2: ["style"],
		h3: ["style"],
		h4: ["style"],
		h5: ["style"],
		h6: ["style"],
		p: ["style"],
		div: ["class", "style"],
		blockquote: ["style"],
		pre: ["style"],
		code: ["class", "style"],
		ul: ["class", "style"],
		ol: ["start", "style"],
		li: ["class", "style"],
		strong: ["style"],
		b: ["style"],
		em: ["style"],
		i: ["style"],
		del: ["style"],
		s: ["style"],
		strike: ["style"],
		u: ["style"],
		sub: ["style"],
		sup: ["style"],
		q: ["style"],
		table: ["style"],
		span: ["class", "style", "data-ff"],
		mark: ["class", "style"],
		details: ["class", "open", "style"],
		summary: ["class", "style"],
		video: [
			"class",
			"style",
			"src",
			"controls",
			"preload",
			"playsinline",
			"poster",
			"width",
			"height",
		],
		audio: ["class", "style", "src", "controls", "preload"],
		input: ["type", "checked", "disabled"],
		th: ["align", "colspan", "rowspan", "style"],
		td: ["align", "colspan", "rowspan", "style"],
	},
	allowedStyles: {
		"*": {
			color: [
				/^(#[0-9a-f]{6}|rgba?\(\s*(?:25[0-5]|2[0-4]\d|1?\d?\d)\s*,\s*(?:25[0-5]|2[0-4]\d|1?\d?\d)\s*,\s*(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\s*,\s*(?:0(?:\.\d{1,4})?|1(?:\.0{1,4})?|\.\d{1,4}))?\s*\))$/i,
			],
			"background-color": [
				/^(#[0-9a-f]{6}|rgba?\(\s*(?:25[0-5]|2[0-4]\d|1?\d?\d)\s*,\s*(?:25[0-5]|2[0-4]\d|1?\d?\d)\s*,\s*(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\s*,\s*(?:0(?:\.\d{1,4})?|1(?:\.0{1,4})?|\.\d{1,4}))?\s*\))$/i,
			],
			width: [/^\d{1,3}%$/],
			"font-family": [/^[A-Za-z0-9\s,'"-]+$/],
			"font-weight": [/^(normal|bold|bolder|lighter|[1-9]00)$/],
			"font-style": [/^(normal|italic|oblique)$/],
			"text-decoration": [/^(none|underline|line-through|underline line-through|line-through underline)$/],
			"text-align": [/^(left|center|right|justify)$/],
		},
	},
	allowedSchemes: ["http", "https", "mailto", "tel"],
	allowedSchemesByTag: {
		img: ["http", "https"],
		video: ["http", "https"],
		audio: ["http", "https"],
		a: ["http", "https", "mailto", "tel"],
	},
	allowProtocolRelative: false,
	disallowedTagsMode: "discard",
	exclusiveFilter: (frame) => {
		if (frame.tag !== "img") return false;
		const src = frame.attribs.src ?? "";
		return !/^\/api\/media\/[a-f0-9]{24}$/.test(src) && !/^https?:\/\//i.test(src);
	},
	transformTags: {
		div: (tagName, attribs) => {
			const allowedClasses = new Set([
				"diary-callout",
				"notion-callout",
				"diary-bookmark",
				"diary-equation",
				"diary-media-embed",
				"diary-media-embed--audio",
			]);
			const classes = (attribs.class ?? "")
				.split(/\s+/)
				.filter((name) => allowedClasses.has(name));
			const next: Record<string, string> = { ...attribs };
			if (classes.length) next.class = classes.join(" ");
			else delete next.class;
			return { tagName, attribs: next };
		},
		a: (tagName, attribs) => {
			const href = attribs.href ?? "";
			if (/^https?:\/\//i.test(href)) {
				return {
					tagName,
					attribs: {
						...attribs,
						target: "_blank",
						rel: "noopener noreferrer nofollow",
					},
				};
			}
			return { tagName, attribs };
		},
		img: (tagName, attribs) => ({
			tagName,
			attribs: { ...attribs, loading: "lazy", decoding: "async" },
		}),
		figure: (tagName, attribs) => {
			const attachmentId = attribs["data-attachment-id"] ?? "";
			if (/^[a-f0-9]{24}$/.test(attachmentId)) {
				return {
					tagName,
					attribs: { class: "diary-attachment", "data-attachment-id": attachmentId },
				};
			}
			const id = attribs["data-media-id"] ?? "";
			if (!/^[a-f0-9]{24}$/.test(id)) return { tagName, attribs: {} };
			const next: Record<string, string> = { class: "diary-figure", "data-media-id": id };
			const align = attribs["data-align"] ?? "";
			next["data-align"] = align === "left" || align === "right" ? align : "center";
			const widthMatch = /(?:^|;)\s*width\s*:\s*(\d{1,3})%/i.exec(attribs.style ?? "");
			if (widthMatch) {
				const width = Math.max(12, Math.min(100, Number(widthMatch[1])));
				next.style = `width:${width}%`;
				next["data-width"] = String(width);
			}
			return { tagName, attribs: next };
		},
		ul: (tagName, attribs) => {
			const isTaskList = (attribs.class ?? "").split(/\s+/).includes("contains-task-list");
			const next: Record<string, string> = isTaskList ? { class: "contains-task-list" } : {};
			return { tagName, attribs: next };
		},
		li: (tagName, attribs) => {
			const isTaskItem = (attribs.class ?? "").split(/\s+/).includes("task-list-item");
			const next: Record<string, string> = isTaskItem ? { class: "task-list-item" } : {};
			return { tagName, attribs: next };
		},
		input: (tagName, attribs) => {
			if ((attribs.type ?? "").toLowerCase() !== "checkbox")
				return { tagName: "span", attribs: {} };
			const next: Record<string, string> = { type: "checkbox", disabled: "disabled" };
			if (attribs.checked !== undefined) next.checked = "checked";
			return { tagName, attribs: next };
		},
	},
};

/**
 * Render Markdown to safe HTML, then apply diary styling rules to text nodes.
 * Highlight positions are raw Markdown offsets, resolved on mdast text nodes
 * so fenced code, inline code, and Markdown syntax stay intact.
 */
export function renderMarkdown(
	content: string,
	rules: CleanStyleRules = EMPTY_STYLE_RULES,
): string {
	const source = typeof content === "string" ? content : "";
	if (!source.trim()) return "";

	const file = unified()
		.use(remarkParse)
		.use(remarkGfm)
		.use(() => (tree: unknown) => {
			transformTextNodes(tree as MdNode, rules);
		})
		.use(remarkRehype)
		.use(rehypeStringify)
		.processSync(source);

	return sanitizeHtml(String(file), sanitizeOptions);
}

/** Sanitize HTML coming from the single-box rich text editor. */
export function sanitizeRichHtml(html: string): string {
	const source = typeof html === "string" ? html : "";
	if (!source.trim()) return "";
	return sanitizeHtml(source, sanitizeOptions);
}

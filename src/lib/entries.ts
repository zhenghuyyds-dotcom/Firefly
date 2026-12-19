import {
	countPlainText,
	countWords,
	excerptFromText,
	makeExcerpt,
	makePublicId,
	normalizeDiaryDate,
	plainTextFromHtml,
	plainTextFromMarkdown,
} from "./format";
import { getOwnedFolder, normalizeFolderId } from "./folders";
import { AppError } from "./http";
import type { Locale } from "./i18n";
import { normalizePaperColor } from "./palette";
import { ENGLISH_SAMPLE_ENTRIES, SAMPLE_ENTRIES } from "./sample";
import { type CleanStyleRules, normalizeStyleRules } from "./style-rules";

export type EntryStatus = "published" | "private";
export type EntryContentFormat = "markdown" | "html";

export type Entry = {
	id: number;
	user_id: number | null;
	author_name: string | null;
	public_id: string;
	title: string;
	content: string;
	content_format: EntryContentFormat;
	diary_date: string;
	weather: string;
	folder_id: number | null;
	excerpt: string;
	word_count: number;
	paper_color: string;
	style: CleanStyleRules;
	status: EntryStatus;
	created_at: string;
	updated_at: string;
	published_at: string;
};

type EntryRow = {
	id: number | string;
	user_id: number | string | null;
	author_name?: string | null;
	public_id: string;
	title: string;
	content: string;
	content_format?: string | null;
	diary_date?: string | null;
	weather?: string | null;
	folder_id?: number | string | null;
	excerpt: string;
	word_count: number | string;
	paper_color: string;
	style_json: string;
	status: string;
	created_at: string;
	updated_at: string;
	published_at: string;
};

const PUBLIC_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/;
const MAX_TITLE_LENGTH = 100;
const MAX_CONTENT_LENGTH = 100_000;

function parseStyleJson(raw: string): CleanStyleRules {
	try {
		return normalizeStyleRules(JSON.parse(raw) as Record<string, unknown>);
	} catch {
		return { textColors: [], highlights: [], fontStyles: [] };
	}
}

function rowToEntry(row: EntryRow): Entry {
	return {
		id: Number(row.id),
		user_id: row.user_id === null || row.user_id === undefined ? null : Number(row.user_id),
		author_name: typeof row.author_name === "string" ? row.author_name : null,
		public_id: row.public_id,
		title: row.title,
		content: row.content,
		content_format: row.content_format === "html" ? "html" : "markdown",
		diary_date: typeof row.diary_date === "string" ? row.diary_date : "",
		weather: typeof row.weather === "string" ? row.weather : "",
		folder_id: row.folder_id === null || row.folder_id === undefined ? null : Number(row.folder_id),
		excerpt: row.excerpt,
		word_count: Number(row.word_count),
		paper_color: normalizePaperColor(row.paper_color),
		style: parseStyleJson(row.style_json),
		status: row.status === "private" ? "private" : "published",
		created_at: row.created_at,
		updated_at: row.updated_at,
		published_at: row.published_at,
	};
}

/**
 * Built-in sample entries exist in the database in Chinese for new installs.
 * Show their English editions on English pages, but only while the stored
 * sample is still the untouched original. Anything the owner edits is treated
 * as normal user content and is never replaced.
 */
export function localizeEntry(entry: Entry, locale: Locale): Entry {
	if (locale !== "en") return entry;
	const original = SAMPLE_ENTRIES.find((sample) => sample.public_id === entry.public_id);
	const translated = ENGLISH_SAMPLE_ENTRIES[entry.public_id];
	if (
		!original ||
		!translated ||
		entry.content_format !== "markdown" ||
		entry.title !== original.title ||
		entry.content !== original.content
	) {
		return entry;
	}
	const plainText = plainTextFromMarkdown(translated.content);
	return {
		...entry,
		title: translated.title,
		content: translated.content,
		excerpt: excerptFromText(plainText),
		word_count: countPlainText(plainText),
		style: normalizeStyleRules(translated.style),
	};
}

export function isValidPublicId(value: string): boolean {
	return PUBLIC_ID_PATTERN.test(value);
}

export async function listPublicEntries(
	db: D1Database,
	limit = 100,
	locale: Locale = "zh",
): Promise<Entry[]> {
	const safeLimit = Math.min(Math.max(1, Math.trunc(limit)), 100);
	const result = await db
		.prepare(
			`SELECT e.*, u.username AS author_name
       FROM entries e
       LEFT JOIN users u ON u.id = e.user_id
       WHERE e.status = 'published'
       ORDER BY e.published_at DESC, e.id DESC
       LIMIT ?`,
		)
		.bind(safeLimit)
		.all<EntryRow>();
	return (result.results ?? []).map(rowToEntry).map((entry) => localizeEntry(entry, locale));
}

export async function listUserEntries(db: D1Database, userId: number): Promise<Entry[]> {
	const result = await db
		.prepare(
			`SELECT e.*, u.username AS author_name
       FROM entries e
       LEFT JOIN users u ON u.id = e.user_id
       WHERE e.user_id = ?
       ORDER BY e.updated_at DESC, e.id DESC`,
		)
		.bind(userId)
		.all<EntryRow>();
	return (result.results ?? []).map(rowToEntry);
}

export async function countPublicEntries(db: D1Database): Promise<number> {
	const row = await db
		.prepare("SELECT COUNT(*) AS count FROM entries WHERE status = 'published'")
		.first<{ count: number | string }>();
	return Number(row?.count ?? 0);
}

export async function getEntryByPublicId(
	db: D1Database,
	publicId: string,
	locale: Locale = "zh",
): Promise<Entry | null> {
	if (!isValidPublicId(publicId)) return null;
	const row = await db
		.prepare(
			`SELECT e.*, u.username AS author_name
       FROM entries e
       LEFT JOIN users u ON u.id = e.user_id
       WHERE e.public_id = ? AND e.status = 'published'`,
		)
		.bind(publicId)
		.first<EntryRow>();
	return row ? localizeEntry(rowToEntry(row), locale) : null;
}

/** Returns an entry only when it belongs to the given user, including private drafts. */
export async function getOwnedEntry(
	db: D1Database,
	publicId: string,
	userId: number,
): Promise<Entry | null> {
	if (!isValidPublicId(publicId)) return null;
	const row = await db
		.prepare(
			`SELECT e.*, u.username AS author_name
       FROM entries e
       LEFT JOIN users u ON u.id = e.user_id
       WHERE e.public_id = ? AND e.user_id = ?`,
		)
		.bind(publicId, userId)
		.first<EntryRow>();
	return row ? rowToEntry(row) : null;
}

type EntryFields = {
	title: string;
	content: string;
	content_format: EntryContentFormat;
	diary_date: string;
	weather: string;
	folder_id: number | null;
	paper_color: string;
	status: EntryStatus;
	style: CleanStyleRules;
};

export function validateEntryFields(input: Record<string, unknown>, fallback?: Entry): EntryFields {
	const rawTitle = input.title === undefined && fallback ? fallback.title : input.title;
	if (rawTitle !== undefined && rawTitle !== null && typeof rawTitle !== "string") {
		throw new AppError(400, "日记标题格式不正确。");
	}
	const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
	if (title.length > MAX_TITLE_LENGTH)
		throw new AppError(400, `标题最多 ${MAX_TITLE_LENGTH} 个字。`);

	const rawContent = input.content === undefined && fallback ? fallback.content : input.content;
	if (typeof rawContent !== "string") throw new AppError(400, "日记内容格式不正确。");
	if (rawContent.length > MAX_CONTENT_LENGTH) {
		throw new AppError(413, `日记内容太长了，最多 ${MAX_CONTENT_LENGTH} 个字。`);
	}

	const rawFormat =
		input.content_format === undefined && fallback ? fallback.content_format : input.content_format;
	let content_format: EntryContentFormat = "markdown";
	if (rawFormat === "html" || rawFormat === "markdown") {
		content_format = rawFormat;
	} else if (rawFormat !== undefined) {
		throw new AppError(400, "日记格式不正确。");
	}

	const rawDiaryDate =
		input.diary_date === undefined && fallback ? fallback.diary_date : input.diary_date;
	const diary_date = normalizeDiaryDate(rawDiaryDate);
	if (diary_date === null) throw new AppError(400, "日记日期格式不正确。");

	const rawWeather = input.weather === undefined && fallback ? fallback.weather : input.weather;
	if (rawWeather !== undefined && rawWeather !== null && typeof rawWeather !== "string") {
		throw new AppError(400, "天气格式不正确。");
	}
	const weather = typeof rawWeather === "string" ? rawWeather.trim() : "";
	if (weather.length > 40) throw new AppError(400, "天气最多 40 个字。");

	const rawFolder =
		input.folder_id === undefined && fallback ? fallback.folder_id : input.folder_id;
	const folder_id = normalizeFolderId(rawFolder);

	const rawStatus = input.status === undefined && fallback ? fallback.status : input.status;
	let status: EntryStatus = "published";
	if (rawStatus === "private" || rawStatus === "published") {
		status = rawStatus;
	} else if (rawStatus !== undefined) {
		throw new AppError(400, "日记状态不正确。");
	}

	const rawPaper =
		input.paper_color === undefined && fallback ? fallback.paper_color : input.paper_color;
	const paper_color = normalizePaperColor(rawPaper);

	const rawStyleInput: unknown = input.style;
	let style: CleanStyleRules;
	if (rawStyleInput && typeof rawStyleInput === "object" && !Array.isArray(rawStyleInput)) {
		style = normalizeStyleRules(rawStyleInput as Record<string, unknown>);
	} else if (fallback) {
		style =
			rawStyleInput === undefined
				? fallback.style
				: { textColors: [], highlights: [], fontStyles: [] };
	} else {
		style = { textColors: [], highlights: [], fontStyles: [] };
	}

	return {
		title,
		content: rawContent,
		content_format,
		diary_date,
		weather,
		folder_id,
		paper_color,
		status,
		style,
	};
}

export async function createEntry(
	db: D1Database,
	userId: number,
	input: Record<string, unknown>,
): Promise<Entry> {
	const fields = validateEntryFields(input);
	if (fields.folder_id !== null && !(await getOwnedFolder(db, userId, fields.folder_id))) {
		throw new AppError(400, "文件夹不存在，可能已被删除。");
	}
	const now = new Date().toISOString();
	const publicId = makePublicId();
	const plainText =
		fields.content_format === "html"
			? plainTextFromHtml(fields.content)
			: plainTextFromMarkdown(fields.content);
	const excerpt = excerptFromText(plainText);
	const wordCount = countPlainText(plainText);

	await db
		.prepare(
			`INSERT INTO entries
       (user_id, public_id, title, content, content_format, diary_date, weather, folder_id, excerpt, word_count, paper_color, style_json, status, created_at, updated_at, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			userId,
			publicId,
			fields.title,
			fields.content,
			fields.content_format,
			fields.diary_date,
			fields.weather,
			fields.folder_id,
			excerpt,
			wordCount,
			fields.paper_color,
			JSON.stringify(fields.style),
			fields.status,
			now,
			now,
			now,
		)
		.run();

	const created = await getOwnedEntry(db, publicId, userId);
	if (!created) throw new AppError(500, "日记保存后未能读取，请重试。");
	return created;
}

export async function updateEntry(
	db: D1Database,
	userId: number,
	publicId: string,
	input: Record<string, unknown>,
): Promise<Entry> {
	const existing = await getOwnedEntry(db, publicId, userId);
	if (!existing) throw new AppError(404, "没有找到这篇日记。");
	const fields = validateEntryFields(input, existing);
	if (fields.folder_id !== null && !(await getOwnedFolder(db, userId, fields.folder_id))) {
		throw new AppError(400, "文件夹不存在，可能已被删除。");
	}
	const now = new Date().toISOString();
	const plainText =
		fields.content_format === "html"
			? plainTextFromHtml(fields.content)
			: plainTextFromMarkdown(fields.content);
	const excerpt = excerptFromText(plainText);
	const wordCount = countPlainText(plainText);

	await db
		.prepare(
			`UPDATE entries
       SET title = ?, content = ?, content_format = ?, diary_date = ?, weather = ?, folder_id = ?, excerpt = ?, word_count = ?, paper_color = ?, style_json = ?, status = ?, updated_at = ?
       WHERE public_id = ? AND user_id = ?`,
		)
		.bind(
			fields.title,
			fields.content,
			fields.content_format,
			fields.diary_date,
			fields.weather,
			fields.folder_id,
			excerpt,
			wordCount,
			fields.paper_color,
			JSON.stringify(fields.style),
			fields.status,
			now,
			publicId,
			userId,
		)
		.run();

	const updated = await getOwnedEntry(db, publicId, userId);
	if (!updated) throw new AppError(500, "日记保存后未能读取，请重试。");
	return updated;
}

export async function deleteEntry(
	db: D1Database,
	userId: number,
	publicId: string,
): Promise<boolean> {
	if (!isValidPublicId(publicId)) return false;
	const result = await db
		.prepare("DELETE FROM entries WHERE public_id = ? AND user_id = ?")
		.bind(publicId, userId)
		.run();
	return Number(result.meta.changes ?? 0) > 0;
}

/** Claims the seeding flag before inserting, so clearing all entries never resurrects samples. */
export async function ensureSampleContent(db: D1Database, now = new Date()): Promise<void> {
	const claim = await db
		.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('sample_seeded', '1')")
		.run();
	if (Number(claim.meta.changes ?? 0) === 0) return;

	const countRow = await db
		.prepare("SELECT COUNT(*) AS count FROM entries")
		.first<{ count: number | string }>();
	if (Number(countRow?.count ?? 0) > 0) return;

	for (const sample of SAMPLE_ENTRIES) {
		const timestamp = new Date(now.getTime() - sample.ageHours * 60 * 60 * 1000).toISOString();
		const style = normalizeStyleRules(sample.style);
		await db
			.prepare(
				`INSERT INTO entries
         (user_id, public_id, title, content, excerpt, word_count, paper_color, style_json, status, created_at, updated_at, published_at)
         VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?)`,
			)
			.bind(
				sample.public_id,
				sample.title,
				sample.content,
				makeExcerpt(sample.content),
				countWords(sample.content),
				normalizePaperColor(sample.paper_color),
				JSON.stringify(style),
				timestamp,
				timestamp,
				timestamp,
			)
			.run();
	}
}

import { countWords, makeExcerpt, makePublicId } from "./format";
import { AppError } from "./http";
import { normalizePaperColor } from "./palette";
import { SAMPLE_ENTRIES } from "./sample";
import { type CleanStyleRules, normalizeStyleRules } from "./style-rules";

export type EntryStatus = "published" | "private";

export type Entry = {
	id: number;
	public_id: string;
	title: string;
	content: string;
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
	public_id: string;
	title: string;
	content: string;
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
		public_id: row.public_id,
		title: row.title,
		content: row.content,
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

export function isValidPublicId(value: string): boolean {
	return PUBLIC_ID_PATTERN.test(value);
}

export async function listPublicEntries(db: D1Database, limit = 100): Promise<Entry[]> {
	const safeLimit = Math.min(Math.max(1, Math.trunc(limit)), 100);
	const result = await db
		.prepare(
			"SELECT * FROM entries WHERE status = 'published' ORDER BY published_at DESC, id DESC LIMIT ?",
		)
		.bind(safeLimit)
		.all<EntryRow>();
	return (result.results ?? []).map(rowToEntry);
}

export async function listAllEntries(db: D1Database): Promise<Entry[]> {
	const result = await db
		.prepare("SELECT * FROM entries ORDER BY updated_at DESC, id DESC")
		.all<EntryRow>();
	return (result.results ?? []).map(rowToEntry);
}

export async function countPublicEntries(db: D1Database): Promise<number> {
	const row = await db
		.prepare("SELECT COUNT(*) AS count FROM entries WHERE status = 'published'")
		.first<{ count: number | string }>();
	return Number(row?.count ?? 0);
}

export async function countAllEntries(
	db: D1Database,
): Promise<{ total: number; published: number; private: number }> {
	const row = await db
		.prepare(
			`SELECT COUNT(*) AS total,
              SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published
       FROM entries`,
		)
		.first<{ total: number | string; published: number | string | null }>();
	const total = Number(row?.total ?? 0);
	const published = Number(row?.published ?? 0);
	return { total, published, private: Math.max(0, total - published) };
}

export async function getEntryByPublicId(
	db: D1Database,
	publicId: string,
	options: { includePrivate?: boolean } = {},
): Promise<Entry | null> {
	if (!isValidPublicId(publicId)) return null;
	const row = await db
		.prepare("SELECT * FROM entries WHERE public_id = ?")
		.bind(publicId)
		.first<EntryRow>();
	if (!row) return null;
	const entry = rowToEntry(row);
	if (entry.status === "private" && !options.includePrivate) return null;
	return entry;
}

type EntryFields = {
	title: string;
	content: string;
	paper_color: string;
	status: EntryStatus;
	style: CleanStyleRules;
};

export function validateEntryFields(input: Record<string, unknown>, fallback?: Entry): EntryFields {
	const rawTitle = input.title === undefined && fallback ? fallback.title : input.title;
	if (typeof rawTitle !== "string") throw new AppError(400, "请填写日记标题。");
	const title = rawTitle.trim();
	if (!title) throw new AppError(400, "请填写日记标题。");
	if (title.length > MAX_TITLE_LENGTH)
		throw new AppError(400, `标题最多 ${MAX_TITLE_LENGTH} 个字。`);

	const rawContent = input.content === undefined && fallback ? fallback.content : input.content;
	if (typeof rawContent !== "string") throw new AppError(400, "日记内容格式不正确。");
	if (rawContent.length > MAX_CONTENT_LENGTH) {
		throw new AppError(413, `日记内容太长了，最多 ${MAX_CONTENT_LENGTH} 个字。`);
	}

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

	return { title, content: rawContent, paper_color, status, style };
}

export async function createEntry(db: D1Database, input: Record<string, unknown>): Promise<Entry> {
	const fields = validateEntryFields(input);
	const now = new Date().toISOString();
	const publicId = makePublicId();
	const excerpt = makeExcerpt(fields.content);
	const wordCount = countWords(fields.content);

	await db
		.prepare(
			`INSERT INTO entries
       (user_id, public_id, title, content, excerpt, word_count, paper_color, style_json, status, created_at, updated_at, published_at)
       VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			publicId,
			fields.title,
			fields.content,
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

	const created = await getEntryByPublicId(db, publicId, { includePrivate: true });
	if (!created) throw new AppError(500, "日记保存后未能读取，请重试。");
	return created;
}

export async function updateEntry(
	db: D1Database,
	publicId: string,
	input: Record<string, unknown>,
): Promise<Entry> {
	const existing = await getEntryByPublicId(db, publicId, { includePrivate: true });
	if (!existing) throw new AppError(404, "没有找到这篇日记。");
	const fields = validateEntryFields(input, existing);
	const now = new Date().toISOString();
	const excerpt = makeExcerpt(fields.content);
	const wordCount = countWords(fields.content);

	await db
		.prepare(
			`UPDATE entries
       SET title = ?, content = ?, excerpt = ?, word_count = ?, paper_color = ?, style_json = ?, status = ?, updated_at = ?
       WHERE public_id = ?`,
		)
		.bind(
			fields.title,
			fields.content,
			excerpt,
			wordCount,
			fields.paper_color,
			JSON.stringify(fields.style),
			fields.status,
			now,
			publicId,
		)
		.run();

	const updated = await getEntryByPublicId(db, publicId, { includePrivate: true });
	if (!updated) throw new AppError(500, "日记保存后未能读取，请重试。");
	return updated;
}

export async function deleteEntry(db: D1Database, publicId: string): Promise<boolean> {
	if (!isValidPublicId(publicId)) return false;
	const result = await db.prepare("DELETE FROM entries WHERE public_id = ?").bind(publicId).run();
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

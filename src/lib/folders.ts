import { AppError } from "./http";

export type DiaryFolder = {
	id: number;
	name: string;
	created_at: string;
	updated_at: string;
	entry_count: number;
};

type FolderRow = {
	id: number | string;
	name: string;
	created_at: string;
	updated_at: string;
	entry_count?: number | string;
};

const MAX_FOLDER_NAME_LENGTH = 24;
const RESERVED_FOLDER_NAMES = new Set(["全部", "全部日记", "未分类"]);

function rowToFolder(row: FolderRow): DiaryFolder {
	return {
		id: Number(row.id),
		name: row.name,
		created_at: row.created_at,
		updated_at: row.updated_at,
		entry_count: Number(row.entry_count ?? 0),
	};
}

export function normalizeFolderId(value: unknown): number | null {
	if (value === undefined || value === null || value === "") return null;
	let parsed: number;
	if (typeof value === "number") parsed = value;
	else if (typeof value === "string" && /^\d+$/.test(value.trim())) parsed = Number(value.trim());
	else throw new AppError(400, "文件夹不正确。");
	if (!Number.isSafeInteger(parsed) || parsed <= 0) throw new AppError(400, "文件夹不正确。");
	return parsed;
}

export function normalizeFolderName(value: unknown): string {
	if (typeof value !== "string") throw new AppError(400, "请填写文件夹名称。");
	const name = value.replace(/\s+/g, " ").trim();
	if (!name) throw new AppError(400, "请填写文件夹名称。");
	if ([...name].length > MAX_FOLDER_NAME_LENGTH) {
		throw new AppError(400, `文件夹名称最多 ${MAX_FOLDER_NAME_LENGTH} 个字。`);
	}
	if (/[\u0000-\u001f\u007f]/.test(name)) throw new AppError(400, "文件夹名称里有不支持的字符。");
	if (RESERVED_FOLDER_NAMES.has(name)) {
		throw new AppError(400, "「未分类」是系统保留名称，请换一个名字。");
	}
	return name;
}

export async function listUserFolders(db: D1Database, userId: number): Promise<DiaryFolder[]> {
	const result = await db
		.prepare(
			`SELECT f.id, f.name, f.created_at, f.updated_at, COUNT(e.id) AS entry_count
       FROM folders f
       LEFT JOIN entries e ON e.folder_id = f.id AND e.user_id = f.user_id
       WHERE f.user_id = ?
       GROUP BY f.id
       ORDER BY f.created_at ASC, f.id ASC`,
		)
		.bind(userId)
		.all<FolderRow>();
	return (result.results ?? []).map(rowToFolder);
}

export async function getOwnedFolder(
	db: D1Database,
	userId: number,
	folderId: number,
): Promise<DiaryFolder | null> {
	const row = await db
		.prepare(
			`SELECT f.id, f.name, f.created_at, f.updated_at,
         (SELECT COUNT(*) FROM entries e WHERE e.user_id = f.user_id AND e.folder_id = f.id) AS entry_count
       FROM folders f
       WHERE f.id = ? AND f.user_id = ?`,
		)
		.bind(folderId, userId)
		.first<FolderRow>();
	return row ? rowToFolder(row) : null;
}

async function findFolderByName(
	db: D1Database,
	userId: number,
	name: string,
	excludeId: number | null = null,
): Promise<{ id: number } | null> {
	const row = excludeId
		? await db
				.prepare("SELECT id FROM folders WHERE user_id = ? AND lower(name) = lower(?) AND id <> ?")
				.bind(userId, name, excludeId)
				.first<{ id: number }>()
		: await db
				.prepare("SELECT id FROM folders WHERE user_id = ? AND lower(name) = lower(?)")
				.bind(userId, name)
				.first<{ id: number }>();
	return row ?? null;
}

export async function createFolder(
	db: D1Database,
	userId: number,
	rawName: unknown,
): Promise<DiaryFolder> {
	const name = normalizeFolderName(rawName);
	if (await findFolderByName(db, userId, name)) {
		throw new AppError(409, "已经有同名文件夹了，换一个名字试试。");
	}
	const now = new Date().toISOString();
	try {
		await db
			.prepare("INSERT INTO folders (user_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)")
			.bind(userId, name, now, now)
			.run();
	} catch (error) {
		if (/unique|constraint/i.test(String(error))) {
			throw new AppError(409, "已经有同名文件夹了，换一个名字试试。");
		}
		throw error;
	}
	const row = await db
		.prepare(
			"SELECT id, name, created_at, updated_at FROM folders WHERE user_id = ? AND lower(name) = lower(?)",
		)
		.bind(userId, name)
		.first<FolderRow>();
	if (!row) throw new AppError(500, "文件夹创建后未能读取，请重试。");
	return rowToFolder({ ...row, entry_count: 0 });
}

export async function renameFolder(
	db: D1Database,
	userId: number,
	folderId: number,
	rawName: unknown,
): Promise<DiaryFolder> {
	const name = normalizeFolderName(rawName);
	const existing = await getOwnedFolder(db, userId, folderId);
	if (!existing) throw new AppError(404, "没有找到这个文件夹，可能已被删除。");
	if (await findFolderByName(db, userId, name, folderId)) {
		throw new AppError(409, "已经有同名文件夹了，换一个名字试试。");
	}
	const now = new Date().toISOString();
	try {
		await db
			.prepare("UPDATE folders SET name = ?, updated_at = ? WHERE id = ? AND user_id = ?")
			.bind(name, now, folderId, userId)
			.run();
	} catch (error) {
		if (/unique|constraint/i.test(String(error))) {
			throw new AppError(409, "已经有同名文件夹了，换一个名字试试。");
		}
		throw error;
	}
	return { ...existing, name, updated_at: now };
}

export async function deleteFolder(
	db: D1Database,
	userId: number,
	folderId: number,
): Promise<boolean> {
	const existing = await getOwnedFolder(db, userId, folderId);
	if (!existing) return false;
	await db.batch([
		db
			.prepare("UPDATE entries SET folder_id = NULL WHERE user_id = ? AND folder_id = ?")
			.bind(userId, folderId),
		db.prepare("DELETE FROM folders WHERE id = ? AND user_id = ?").bind(folderId, userId),
	]);
	return true;
}

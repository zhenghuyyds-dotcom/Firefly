import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
	countPlainText,
	displayEntryTitle,
	excerptFromText,
	formatDate,
	formatDateTime,
	formatDiaryDate,
	plainTextFromMarkdown,
} from "../src/lib/format";
import { type Entry, localizeEntry } from "../src/lib/entries";
import { AppError, errorResponse } from "../src/lib/http";
import {
	getDictionary,
	getLocaleFromRequest,
	LOCALE_COOKIE,
	translateApiError,
	type Locale,
} from "../src/lib/i18n";
import { renderMarkdown } from "../src/lib/markdown";
import { ENGLISH_SAMPLE_ENTRIES, SAMPLE_ENTRIES } from "../src/lib/sample";
import { normalizeStyleRules } from "../src/lib/style-rules";

const zh = getDictionary("zh");
const en = getDictionary("en");

assert.equal(zh.layout.siteName, "快乐日记");
assert.equal(en.layout.siteName, "Happy Diary");
assert.equal(zh.layout.localeSwitch, "切换英文");
assert.equal(en.layout.localeSwitch, "Chinese");
assert.equal(zh.layout.registerWrite, "注册写日记");
assert.equal(en.layout.registerWrite, "Sign up");

function collectLeaves(value: unknown, prefix = ""): Map<string, string> {
	const leaves = new Map<string, string>();
	if (typeof value === "string") {
		leaves.set(prefix, value);
	} else if (Array.isArray(value)) {
		value.forEach((item, index) => {
			for (const [key, text] of collectLeaves(item, `${prefix}[${index}]`)) {
				leaves.set(key, text);
			}
		});
	} else if (value && typeof value === "object") {
		for (const [key, item] of Object.entries(value)) {
			for (const [childKey, text] of collectLeaves(item, prefix ? `${prefix}.${key}` : key)) {
				leaves.set(childKey, text);
			}
		}
	}
	return leaves;
}

const zhLeaves = collectLeaves(zh);
const enLeaves = collectLeaves(en);
for (const keyPath of zhLeaves.keys()) {
	assert.ok(enLeaves.has(keyPath), `English dictionary is missing ${keyPath}`);
}

function placeholders(text: string): string[] {
	return [...text.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((match) => match[1]).sort();
}

for (const [keyPath, enText] of enLeaves) {
	assert.doesNotMatch(
		enText,
		/[\u3400-\u9fff\uf900-\ufaff]/,
		`English value contains CJK text at ${keyPath}: ${enText}`,
	);
}

for (const [keyPath, zhText] of zhLeaves) {
	if (!keyPath.endsWith(".className")) {
		assert.doesNotMatch(
			zhText.replace(/\{[A-Za-z0-9_]+\}/g, ""),
			/[A-Za-z]{2,}/,
			`Chinese value contains Latin text at ${keyPath}: ${zhText}`,
		);
	}
	const enText = enLeaves.get(keyPath) ?? "";
	for (const placeholder of placeholders(zhText)) {
		assert.ok(
			placeholders(enText).includes(placeholder),
			`English translation is missing placeholder {${placeholder}} at ${keyPath}`,
		);
	}
}

for (const testCase of [
	{ cookie: "", expected: "zh" },
	{ cookie: `${LOCALE_COOKIE}=en`, expected: "en" },
	{ cookie: `session=abc; ${LOCALE_COOKIE}=en; diary-theme=dark`, expected: "en" },
	{ cookie: `${LOCALE_COOKIE}=zh`, expected: "zh" },
	{ cookie: `${LOCALE_COOKIE}=fr`, expected: "zh" },
]) {
	assert.equal(
		getLocaleFromRequest(new Request("https://example.test/", { headers: { cookie: testCase.cookie } })),
		testCase.expected as Locale,
	);
}

assert.equal(formatDate("2026-12-19T12:00:00Z", "long", "zh"), "12 月 19 日");
assert.equal(formatDate("2026-12-19T12:00:00Z", "long", "en"), "Dec 19");
assert.equal(formatDiaryDate("2026-12-19", "zh"), "12 月 19 日 · 星期六");
assert.equal(formatDiaryDate("2026-12-19", "en"), "Dec 19 · Saturday");
assert.equal(displayEntryTitle("", "", "zh"), "无题");
assert.equal(displayEntryTitle("", "", "en"), "Untitled");

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
function listSourceFiles(dir: string): string[] {
	const files: string[] = [];
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) files.push(...listSourceFiles(full));
		else if (entry.name.endsWith(".ts")) files.push(full);
	}
	return files;
}

const fallbackEnglish = translateApiError("__definitely_missing_message__", "en");
const apiMessages = new Set<string>();
for (const file of listSourceFiles(path.join(repoRoot, "src"))) {
	if (file.endsWith(path.join("lib", "i18n.ts"))) continue;
	const source = fs.readFileSync(file, "utf8");
	for (const match of source.matchAll(/new AppError\(\s*\d+\s*,\s*([`"])([\s\S]*?)\1\s*\)/g)) {
		let message = match[2];
		if (match[1] === "`") {
			message = message.replace(/\$\{[^}]+\}/g, "100");
		}
		apiMessages.add(message);
	}
}
assert.ok(apiMessages.size >= 40, `Expected to audit AppError messages, found ${apiMessages.size}`);
for (const message of apiMessages) {
	const translated = translateApiError(message, "en");
	assert.doesNotMatch(translated, /[\u3400-\u9fff]/, `Untranslated API error: ${message}`);
	if (!message.includes("服务器开了个小差")) {
		assert.notEqual(translated, fallbackEnglish, `Missing English API error mapping: ${message}`);
	}
}

const originalConsoleError = console.error;
console.error = () => {};
try {
	const enRequest = new Request("https://example.test/api/entries", {
		headers: { cookie: `${LOCALE_COOKIE}=en` },
	});
	const zhRequest = new Request("https://example.test/api/entries");

	const unauthorized = errorResponse(new AppError(401, "登录状态已过期，请重新登录后再保存。"), enRequest);
	assert.equal(unauthorized.status, 401);
	assert.deepEqual(await unauthorized.json(), {
		ok: false,
		error: "Your session has expired. Please log in again before saving.",
	});

	const zhUnauthorized = errorResponse(new AppError(401, "登录状态已过期，请重新登录后再保存。"), zhRequest);
	assert.deepEqual(await zhUnauthorized.json(), {
		ok: false,
		error: "登录状态已过期，请重新登录后再保存。",
	});

	const migration = errorResponse(new Error("用户表升级尚未完成，请稍后再试。"), enRequest);
	assert.equal(migration.status, 500);
	assert.deepEqual(await migration.json(), {
		ok: false,
		error: "The user table upgrade is not finished yet. Please try again later.",
	});

	const unknown = errorResponse(new Error("D1_ERROR: secret SQL detail"), zhRequest);
	assert.equal(unknown.status, 500);
	assert.deepEqual(await unknown.json(), {
		ok: false,
		error: "服务器开了个小差，请稍后再试。",
	});
} finally {
	console.error = originalConsoleError;
}

assert.equal(Object.keys(ENGLISH_SAMPLE_ENTRIES).length, SAMPLE_ENTRIES.length);
for (const sample of SAMPLE_ENTRIES) {
	const translation = ENGLISH_SAMPLE_ENTRIES[sample.public_id];
	assert.ok(translation, `Missing English built-in sample: ${sample.public_id}`);
	assert.doesNotMatch(translation.title, /[\u3400-\u9fff\uf900-\ufaff]/);
	assert.doesNotMatch(translation.content, /[\u3400-\u9fff\uf900-\ufaff]/);

	const plainText = plainTextFromMarkdown(sample.content);
	const base: Entry = {
		id: 1,
		user_id: 1,
		author_name: "sample-author",
		public_id: sample.public_id,
		title: sample.title,
		content: sample.content,
		content_format: "markdown",
		diary_date: "",
		weather: "",
		folder_id: null,
		excerpt: excerptFromText(plainText),
		word_count: countPlainText(plainText),
		paper_color: sample.paper_color,
		style: normalizeStyleRules(sample.style),
		status: "published",
		created_at: "2026-12-19T00:00:00.000Z",
		updated_at: "2026-12-19T00:00:00.000Z",
		published_at: "2026-12-19T00:00:00.000Z",
	};

	const localized = localizeEntry(base, "en");
	assert.equal(localized.title, translation.title);
	assert.equal(localized.content, translation.content);
	assert.doesNotMatch(localized.excerpt, /[\u3400-\u9fff\uf900-\ufaff]/);
	assert.ok(localized.word_count > 10, `English sample word count: ${sample.public_id}`);
	assert.ok(localized.style.textColors.length > 0 && localized.style.highlights.length > 0);
	const localizedHtml = renderMarkdown(localized.content, localized.style);
	assert.doesNotMatch(localizedHtml, /[\u3400-\u9fff\uf900-\ufaff]/);
	assert.match(localizedHtml, /data-ff=/);
	assert.match(localizedHtml, /style="[^"]*(?:color|background-color):/);

	assert.equal(localizeEntry(base, "zh").title, sample.title);
	assert.equal(localizeEntry({ ...base, title: "My own title" }, "en").title, "My own title");
	assert.equal(localizeEntry({ ...base, public_id: "user-written-entry" }, "en").title, sample.title);
}

console.log(
	`OK: ${zhLeaves.size} dictionary entries, ${apiMessages.size} API error messages, ${SAMPLE_ENTRIES.length} bilingual sample entries, cookie and date localization.`,
);

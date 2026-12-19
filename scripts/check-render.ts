import assert from "node:assert/strict";
import { validateEntryFields } from "../src/lib/entries";
import {
  displayEntryTitle,
  formatDiaryDate,
  normalizeDiaryDate,
} from "../src/lib/format";
import { renderMarkdown, sanitizeRichHtml } from "../src/lib/markdown";
import { normalizeStyleRules } from "../src/lib/style-rules";

const markdown = [
  "# 今天的标题",
  "",
  "这是一段 **加粗** 和 *斜体*，还有 `inline code`。",
  "",
  "```js",
  "const 今天是 = '彩色';",
  "```",
  "",
  "- [x] 已完成",
  "- [ ] 未完成",
  "",
  "[链接](https://example.com) 和 <script>alert(1)</script>",
  "",
  "![图](javascript:alert(1))",
  "",
].join("\n");

const boldSnippet = "**加粗**";
const rules = normalizeStyleRules({
  textColors: [
    { text: "加粗", color: "#ff6b6b" },
    { text: "斜体", color: "#0ea5e9" },
    { text: "今天是", color: "#8b5cf6" },
    { text: "已完成", color: "#10b981" },
  ],
  fontStyles: [
    { text: "加粗", style: "hand" },
    { text: "这是一段", style: "serif" },
  ],
  highlights: [
    { from: 2, to: 6, color: "#f3ff5c" },
    {
      from: markdown.indexOf(boldSnippet),
      to: markdown.indexOf(boldSnippet) + boldSnippet.length,
      color: "#ffd6e7",
    },
  ],
});

const html = renderMarkdown(markdown, rules);
console.log(html);
assert.match(html, /<h1><mark[^>]*background-color:#f3ff5c[^>]*>今天的标<\/mark>题<\/h1>/s);
assert.match(html, /color:#ff6b6b/);
assert.match(html, /data-ff="hand"/);
assert.match(html, /data-ff="serif"/);
assert.match(html, /<pre><code class="language-js">/);
assert.doesNotMatch(html, /<script/i);
assert.doesNotMatch(html, /onerror|javascript:/i);
assert.match(html, /rel="noopener noreferrer nofollow"/);
assert.match(html, /type="checkbox"/);

const richHtml = sanitizeRichHtml(
  [
    '<ul class="evil contains-task-list">',
    '<li class="task-list-item evil">',
    '<input type="checkbox" checked="" disabled="disabled" onclick="alert(1)">',
    '<span style="font-family:\'Kaiti SC\', STKaiti, KaiTi, \'LXGW WenKai\', cursive;color:#10b981">写日记</span>',
    "</li>",
    '<li class="task-list-item"><input type="checkbox" onfocus="alert(1)"> 散步</li>',
    "</ul>",
    '<p><input type="text" value="不要保留"><input type="CHECKBOX" checked="false"> 大写类型</p>',
    '<p><span style="font-family:url(javascript:alert(1));color:#ff00ff">危险样式</span></p>',
    '<script>alert(2)</script><a href="javascript:alert(3)">危险链接</a>',
  ].join(""),
);
console.log("\n" + richHtml);
assert.match(richHtml, /<ul class="contains-task-list">/);
assert.doesNotMatch(richHtml, /class="[^"]*evil/);
assert.equal((richHtml.match(/<li class="task-list-item">/g) ?? []).length, 2);
assert.match(richHtml, /<input type="checkbox" disabled="disabled" checked="checked" \/>/);
assert.match(richHtml, /<input type="checkbox" disabled="disabled" \/>/);
assert.equal((richHtml.match(/<input type="checkbox"/g) ?? []).length, 3);
assert.match(richHtml, /font-family:'Kaiti SC'[^"]*color:#10b981/);
assert.doesNotMatch(richHtml, /type="text"|value="不要保留"|javascript:|onclick|onfocus|onerror|<script|url\(/i);
assert.doesNotMatch(richHtml, /style="[^"]*font-family:url/);

assert.equal(normalizeDiaryDate(""), "");
assert.equal(normalizeDiaryDate("2026-12-19"), "2026-12-19");
assert.equal(normalizeDiaryDate("2026-02-30"), null);
assert.equal(normalizeDiaryDate("2026-13-01"), null);
assert.equal(normalizeDiaryDate("2024-02-29"), "2024-02-29");
assert.equal(normalizeDiaryDate("明天"), null);
assert.match(formatDiaryDate("2026-12-19"), /^12 月 19 日 · 星期[一二三四五六日]$/);
assert.equal(displayEntryTitle(" 我的标题 ", "正文"), "我的标题");
assert.equal(displayEntryTitle("", "  今天  写了一点东西 "), "今天 写了一点东西");
assert.equal(displayEntryTitle("", ""), "无题");

const noteOnly = validateEntryFields({
  title: "",
  diary_date: "",
  weather: "",
  content: "只写正文也可以保存",
  content_format: "html",
});
assert.equal(noteOnly.title, "");
assert.equal(noteOnly.diary_date, "");
assert.equal(noteOnly.weather, "");

const noMetadata = validateEntryFields({ content: "不传标题日期天气" });
assert.equal(noMetadata.title, "");
assert.equal(noMetadata.diary_date, "");
assert.equal(noMetadata.weather, "");

const withMetadata = validateEntryFields({
  title: "  周末散步  ",
  diary_date: "2026-12-19",
  weather: "  晴  ",
  content: "正文",
});
assert.equal(withMetadata.title, "周末散步");
assert.equal(withMetadata.diary_date, "2026-12-19");
assert.equal(withMetadata.weather, "晴");

assert.throws(() => validateEntryFields({ content: "x", diary_date: "2026-02-30" }), /日期/);
assert.throws(() => validateEntryFields({ content: "x", weather: "晴".repeat(41) }), /天气/);
console.log("\nOK");

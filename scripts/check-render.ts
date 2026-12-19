import assert from "node:assert/strict";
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
console.log("\nOK");

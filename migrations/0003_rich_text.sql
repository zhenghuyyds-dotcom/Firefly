-- 新版单框富文本编辑器保存经过清洗的 HTML；历史 Markdown 日记保持原样并可继续渲染。
ALTER TABLE entries ADD COLUMN content_format TEXT NOT NULL DEFAULT 'markdown';

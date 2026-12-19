-- 可选的日记标题、日期和天气；标题允许为空，由正文摘录作为展示标题回退。
ALTER TABLE entries ADD COLUMN diary_date TEXT NOT NULL DEFAULT '';
ALTER TABLE entries ADD COLUMN weather TEXT NOT NULL DEFAULT '';

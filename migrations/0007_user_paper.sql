-- 用户默认纸张颜色：新日记沿用固定下来的纸张颜色。
ALTER TABLE users ADD COLUMN default_paper_color TEXT NOT NULL DEFAULT '#fffdf5';

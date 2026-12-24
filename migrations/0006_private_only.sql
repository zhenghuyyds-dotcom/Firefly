-- 取消公开日记：历史数据全部归一为仅自己可见，并移除旧的公开列表索引。
UPDATE entries SET status = 'private' WHERE status <> 'private';
DROP INDEX IF EXISTS idx_entries_public;

-- Удаление индексов, созданных в database/indexes.sql.
-- Нужно для демонстрации разницы во времени запроса без индексов.
-- Удаление: npm run indexes:drop
-- Восстановление: npm run indexes:create

DROP INDEX IF EXISTS idx_biochemical_indicators_status_id;
DROP INDEX IF EXISTS idx_biochemical_indicators_lower_ref;
DROP INDEX IF EXISTS idx_biochemical_indicators_upper_ref;
DROP INDEX IF EXISTS idx_biochemical_indicators_status_creator;
DROP INDEX IF EXISTS idx_likes_indicator;

-- Индексы из первых версий (на случай, если они уже созданы в БД)
DROP INDEX IF EXISTS idx_biochemical_indicators_created_at;
DROP INDEX IF EXISTS idx_biochemical_indicators_creator;

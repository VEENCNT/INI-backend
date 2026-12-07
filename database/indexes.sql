-- Индексы для дополнительного задания "Индексы в БД".
-- Создание: npm run indexes:create  (или psql -f database/indexes.sql)
--
-- Поля выбраны по реальным запросам приложения:
--   * status + indicator_id — список опубликованных карточек с сортировкой
--     (используется Index Only Scan Backward);
--   * lower_reference_limit / upper_reference_limit — фильтр по концентрации;
--   * status + creator_id — поиск черновика пользователя;
--   * likes.indicator_id — join лайков при выдаче карточки.

CREATE INDEX IF NOT EXISTS idx_biochemical_indicators_status_id
    ON biochemical_indicators (status, indicator_id);

CREATE INDEX IF NOT EXISTS idx_biochemical_indicators_lower_ref
    ON biochemical_indicators (lower_reference_limit)
    WHERE status = 'FORMED';

CREATE INDEX IF NOT EXISTS idx_biochemical_indicators_upper_ref
    ON biochemical_indicators (upper_reference_limit)
    WHERE status = 'FORMED';

CREATE INDEX IF NOT EXISTS idx_biochemical_indicators_status_creator
    ON biochemical_indicators (status, creator_id);

CREATE INDEX IF NOT EXISTS idx_likes_indicator
    ON likes (indicator_id);

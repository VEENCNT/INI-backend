# Лабораторная работа №4

### 1. Таблица `users` (Пользователи)

| Поле | Тип | Ограничения | Описание |
| --- | --- | --- | --- |
| `user_id` | `INT` | `PK`, `AUTO_INCREMENT` | Уникальный идентификатор пользователя |
| `login` | `VARCHAR(50)` | `UNIQUE`, `NOT NULL` | Уникальный логин |
| `password_hash` | `VARCHAR(255)` | `NOT NULL` | Хэш пароля |

### 2. Таблица `biochemical_indicators` (Услуги / Биохимические показатели)

| Поле | Тип | Ограничения | Описание |
| --- | --- | --- | --- |
| `indicator_id` | `INT` | `PK`, `AUTO_INCREMENT` | Уникальный идентификатор показателя |
| `title` | `VARCHAR(100)` |  `NOT NULL` | Название показателя |
| `description` | `TEXT` | `NULLABLE` | Полное описание |
| `lower_reference_limit` | `NUMERIC(10,2)` | `NOT NULL` | Нижняя граница нормы |
| `upper_reference_limit` | `NUMERIC(10,2)` | `NOT NULL` | Верхняя граница нормы |
| `image_url` | `VARCHAR(255)` | `NOT NULL` | Ссылка на изображение в MinIO |
| `video_url` | `VARCHAR(255)` | `NOT NULL` | Ссылка на короткое видео в MinIO |
| `status` | `VARCHAR(20)` | `NOT NULL` | Статус записи (`CREATED`, `FORMED`, `DELETED`) |
| `creator_id` | `INT` | `FK -> users.user_id` | Идентификатор создателя |
| `created_at` | `TIMESTAMP` | `DEFAULT NOW()` | Дата и время создания черновика |
| `formed_at` | `TIMESTAMP` | `NULLABLE` | Дата и время публикации |

### 3. Таблица `likes` (Лайки)

| Поле | Тип | Ограничения | Описание |
| --- | --- | --- | --- |
| `like_id` | `INT` | `PK`, `AUTO_INCREMENT` | Идентификатор лайка |
| `user_id` | `INT` | `FK -> users.user_id` | Пользователь, поставивший лайк |
| `indicator_id` | `INT` | `FK -> biochemical_indicators.indicator_id` | Услуга, которой поставлен лайк |

> **Уникальный индекс:** `UNIQUE(user_id, indicator_id)` предотвращает повторные лайки от одного пользователя.

---

## Таблица HTTP API Эндпоинтов

| № | Метод | URL Эндпоинт | Параметры / Тело | HTTP Код | Описание |
| --- | --- | --- | --- | --- | --- |
| **1** | `GET` | `/api/biochemical-indicators` | Query: `indicatorConcentration`, `page`, `limit` | `200 OK` | Список опубликованных услуг с фильтрацией, пагинацией и признаком `isOwner`. Возвращает `{ data, total, page, limit, totalPages }`. |
| **2** | `POST` | `/api/biochemical-indicators/draft` | `multipart/form-data`: `title`, `description`, `lowerReferenceLimit`, `upperReferenceLimit`, `image`, `video` | `201 Created` | Создание или обновление черновика. Загружает файлы в MinIO и генерирует ссылки.|
| **3** | `GET` | `/api/biochemical-indicators/draft` | — | `200 OK` | Получение черновика текущего пользователя. Возвращает объект услуги или дефолтную структуру со значениями `null`/`""`.|
| **4** | `PUT` | `/api/biochemical-indicators/draft/publish` | — | `200 OK` | Публикация черновика (перевод из статуса `CREATED` в `FORMED` и фиксирование `formedAt`).|
| **5** | `GET` | `/api/biochemical-indicators/feed` | — | `200 OK` | Текущая (первая) карточка ленты. Лента из 100 карточек хранится в Redis и формируется при первом запросе.|
| **6** | `GET` | `/api/biochemical-indicators/feed` | Query: `next=true` | `200 OK` | Следующая карточка ленты. После просмотра 100 карточек формируется новая лента из 100 карточек.|
| **7** | `GET` | `/api/biochemical-indicators/feed/session` | — | `200 OK` | Показать 100 карточек текущей ленты из Redis с порядковыми номерами.|
| **8** | `POST` | `/api/biochemical-indicators/:id/like` | Path: `id` и Body: `{ "like": 1 }` или `{ "like": 0 }` | `201 Created` | Установка (`1`) или снятие (`0`) лайка текущим пользователем.|
| **9** | `DELETE` | `/api/biochemical-indicators/:id` | Path: `id` | `200 OK` | Мягкое удаление (Soft Delete). Доступно только создателю услуги.|
| **10** | `POST` | `/api/auth/register` | Body: `{ "login", "passwordHash" }` | `201 Created` | Регистрация нового пользователя.|
| **11** | `POST` | `/api/auth/login` | Body: `{ "login", "passwordHash" }` | `201 Created` | Аутентификация (заглушка).|
| **12** | `POST` | `/api/auth/logout` | — | `201 Created` | Деавторизация (заглушка).|

---

# Дополнительные задания ДЗ

В рамках дополнительного задания реализованы все части, относящиеся к бэкенду:

1. **Генерация большого количества данных** — в БД добавлено **100 000+ услуг** (биохимических показателей).
2. **Пагинация на бэкенде** — `page`/`limit` с ограничением размера страницы, возврат `total`/`totalPages`.
3. **Индексы в БД** — индексы под фильтрацию/сортировку, скрипты включения/отключения и замер разницы во времени запроса.
4. **Лента из 100 карточек в Redis** — для гостя и авторизованного пользователя; карточки не повторяются внутри ленты, после 100 просмотров формируется новая лента.

> Часть задания «пагинация в React-приложении» относится к отдельному репозиторию фронтенда. Контракт API, который нужно использовать на фронтенде, описан в разделе «[Что обновить на фронтенде](#что-обновить-на-фронтенде-react)».

## Быстрый старт

```bash
npm install
cp .env.example .env     # Windows PowerShell: Copy-Item .env.example .env

# Postgres, Redis и MinIO (все три сервиса есть в database/docker-compose.yml)
docker compose -f database/docker-compose.yml up -d

npm run migrate          # схема + индексы из декораторов @Index
npm run seed             # +100 000 услуг
npm run start:dev        # http://localhost:4000, Swagger: http://localhost:4000/api/docs
```

Служебные скрипты:

| Команда | Назначение |
| --- | --- |
| `npm run migrate` | Синхронизация схемы и создание индексов |
| `npm run seed` | Генерация 100 000 услуг (опции: `-- --count=150000 --batch=2000`) |
| `npm run indexes:create` | Создать индексы из `database/indexes.sql` |
| `npm run indexes:drop` | Удалить индексы (для демонстрации запроса без индексов) |
| `npm run indexes:status` | Показать текущие индексы |
| `npm run benchmark:indexes` | Замер времени запросов с индексами и без, с авто-восстановлением индексов |
| `npm run feed:show` | Показать ленты из Redis: состояние и 100 карточек с порядковыми номерами |
| `npm run typecheck` | Проверка типов в `src/` и `scripts/` (включая служебные скрипты) |

---

## 1. Генерация большого количества данных

Скрипт: [`scripts/seed.ts`](scripts/seed.ts).

```bash
npm run seed
# или
npm run seed -- --count=150000 --batch=2000
```

Результат запуска в этом проекте:

```text
Вставлено 100000 из 100000 записей (10.9 с)

Готово.
  Добавлено записей: 100000
  Всего в таблице: 100007
  Опубликованных (FORMED): 100006
  Время выполнения: 11.2 с
```

Что генерируется:

- названия из 24 медицинских показателей, 8 уровней отклонения и уникального номера (уникальность по `title`);
- `lower_reference_limit` / `upper_reference_limit` — случайный интервал шириной 1–150 ед. в диапазоне 0–5000, чтобы фильтр по концентрации давал наглядную выборку (~1–3% записей);
- `created_at` — случайная дата за последние 3 года, `formed_at` — дата публикации;
- существующие пользователи выбираются случайно, `image_url`/`video_url` переиспользуются из уже загруженных в MinIO файлов;
- существующие записи не удаляются, вставка идёт батчами по 1000 строк.

Проверка:

```sql
SELECT count(*) FROM biochemical_indicators;                    -- 100007
SELECT status, count(*) FROM biochemical_indicators GROUP BY status;
```

## 2. Пагинация на бэкенде

Изменены:

- [`biochemical-indicator-query.dto.ts`](src/biochemical-indicator/dto/biochemical-indicator-query.dto.ts) — `page`, `limit` с валидацией (`page >= 1`, `1 <= limit <= 100`);
- [`biochemical-indicator.service.ts`](src/biochemical-indicator/biochemical-indicator.service.ts) — `findAndCount` + `skip`/`take`, возврат `{ data, total, page, limit, totalPages }`;
- [`biochemical-indicator-response.dto.ts`](src/biochemical-indicator/dto/biochemical-indicator-response.dto.ts) — `PaginatedBiochemicalIndicatorResponseDto`;
- [`main.ts`](src/main.ts) — глобальный `ValidationPipe({ transform: true })`, чтобы query-параметры превращались в числа и валидировались;
- [`biochemical-indicator.controller.ts`](src/biochemical-indicator/biochemical-indicator.controller.ts) — прокидывание `page`/`limit`.

Запрос:

```http
GET /api/biochemical-indicators?page=1&limit=5
```

Ответ (сокращён):

```json
{
  "data": [
    {
      "indicatorId": 100018,
      "title": "Низкий Тиреотропный гормон (100007)",
      "description": "Регулятор работы щитовидной железы. Уровень: низкий.",
      "lowerReferenceLimit": 486.04,
      "upperReferenceLimit": 543.37,
      "imageUrl": "http://localhost:9000/media/...png",
      "videoUrl": "http://localhost:9000/media/...mp4",
      "creatorId": 3,
      "createdAt": "2024-01-10T17:24:21.267Z",
      "formedAt": "2024-01-11T05:54:21.267Z",
      "isOwner": 0,
      "isLiked": 0,
      "likesCount": 0
    }
  ],
  "total": 100006,
  "page": 1,
  "limit": 5,
  "totalPages": 20002
}
```

Пример с существующим фильтром по концентрации:

```bash
curl "http://localhost:4000/api/biochemical-indicators?indicatorConcentration=120&page=76&limit=20"
```

```text
total=1508, page=76, limit=20, totalPages=76, data=8
```

Ограничения на бэкенде (проверено):

- `limit=500` → `400 Bad Request` (сообщение `limit не может быть больше 100`);
- `page=0` → `400 Bad Request`; `page=1000000000000000000` → `400` (ограничение `page <= 1 000 000`, чтобы не упасть на `OFFSET ... bigint out of range`);
- `indicatorConcentration=abc` → `400`, пустое значение трактуется как «без фильтра»;
- значения по умолчанию: `page=1`, `limit=20`;
- даже при прямом вызове сервиса `limit` дополнительно зажимается в диапазон 1–100 (`MAX_PAGE_SIZE`), а `page` — в 1..1 000 000.

Страница за пределами (`page=99999`) возвращает пустой `data` и корректные `total`/`totalPages`.

## 3. Индексы в БД

Файлы:

- [`database/indexes.sql`](database/indexes.sql) — создание индексов;
- [`database/indexes-drop.sql`](database/indexes-drop.sql) — удаление индексов (для демонстрации «без индексов»);
- декораторы `@Index` в [`biochemical-indicator.entity.ts`](src/biochemical-indicator/entities/biochemical-indicator.entity.ts) и [`like.entity.ts`](src/biochemical-indicator/entities/like.entity.ts) — индексы создаются и через `npm run migrate`;
- [`scripts/indexes.ts`](scripts/indexes.ts) — `create` / `drop` / `status`;
- [`scripts/benchmark-indexes.ts`](scripts/benchmark-indexes.ts) — замер `EXPLAIN ANALYZE` с индексами и без.

| Индекс | Поля / условие | Зачем |
| --- | --- | --- |
| `idx_biochemical_indicators_status_id` | `(status, indicator_id)` | Список опубликованных услуг, сортировка по `indicator_id` (Index Only Scan Backward) |
| `idx_biochemical_indicators_lower_ref` | `(lower_reference_limit) WHERE status = 'FORMED'` | Фильтр по концентрации: `lower_reference_limit <= X` |
| `idx_biochemical_indicators_upper_ref` | `(upper_reference_limit) WHERE status = 'FORMED'` | Фильтр по концентрации: `upper_reference_limit >= X` |
| `idx_biochemical_indicators_status_creator` | `(status, creator_id)` | Поиск черновика пользователя (`status = 'CREATED' AND creator_id = ?`) |
| `idx_likes_indicator` | `likes (indicator_id)` | Join лайков при выдаче карточки |

### Замер с индексами и без

```bash
npm run benchmark:indexes
```

Скрипт создаёт индексы, делает замеры, удаляет их, снова замеряет и **в любом случае восстанавливает индексы**. Время — медиана `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` из трёх запусков после прогрева; отдельно выводится время планирования.

Фактический результат на 100 007 записях:

| Запрос | С индексами | Без индексов | Ускорение |
| --- | --- | --- | --- |
| `count(*)` при фильтре 120 ед. | **3.40 мс** (Bitmap Index Scan) | 17.72 мс (Seq Scan) | x5.2 |
| `count(*)` при фильтре 4800 ед. | **3.75 мс** (Bitmap Index Scan) | 18.62 мс (Seq Scan) | x5.0 |
| `count(*)` при фильтре 120 ед. как в `findAndCount` (`DISTINCT` + `LEFT JOIN likes`) | **3.48 мс** | 18.89 мс | x5.4 |
| Выборка всех карточек под фильтром 120 ед. | **2.98 мс** (Bitmap Heap Scan) | 21.94 мс (Seq Scan) | x7.4 |

Замер через сам API (медиана из 7 запросов):

| Запрос | С индексами | Без индексов |
| --- | --- | --- |
| `GET /api/biochemical-indicators?page=1&limit=20` | 15.9 мс | 31.4 мс |
| `GET /api/biochemical-indicators?indicatorConcentration=120&page=1&limit=20` | 10.5 мс | 25.1 мс |
| `GET /api/biochemical-indicators?indicatorConcentration=120&page=76&limit=20` | 8.6 мс | 20.7 мс |

> Примечание: запрос первой страницы с `ORDER BY indicator_id DESC LIMIT 20` и так быстро находится по первичному ключу, поэтому главный выигрыш индексов виден на `count(*)` (который всегда выполняется при пагинации) и на полной фильтрованной выборке. Это честный результат замеров.

### Ручная демонстрация «включить/отключить индекс»

```bash
npm run indexes:drop     # индексы выключены
# ... запросы из Swagger / Postman / фронтенда, замер времени ...
npm run indexes:create   # индексы включены
npm run indexes:status   # проверить список
```

SQL вручную:

```sql
EXPLAIN ANALYZE
SELECT count(*) FROM biochemical_indicators
WHERE status = 'FORMED'
  AND lower_reference_limit <= 120
  AND upper_reference_limit >= 120;
```

## 4. Лента из 100 карточек в Redis

Реализация: [`feed.service.ts`](src/biochemical-indicator/feed.service.ts), Redis-клиент: [`redis.service.ts`](src/redis/redis.service.ts), [`redis.module.ts`](src/redis/redis.module.ts).

### Как это работает

- При первом запросе ленты для текущей сессии формируется **лента #1 из 100 случайных неповторяющихся опубликованных карточек** (`ORDER BY random() LIMIT 100`).
- Карточки получают **порядковые номера 1..100** (позиция в Redis-списке).
- Лента хранится в Redis:
  - `biochemical:feed:<owner>:state` — hash `{ batch, cursor, total, createdAt }`;
  - `biochemical:feed:<owner>:cards` — list из 100 `indicator_id`;
  - TTL — 24 часа (продлевается при просмотре).
- `owner`:
  - `guest:<sessionID>` — для гостя (сессия `connect.sid`, cookie выдаётся при первом запросе ленты);
  - `user:<user_id>` — для авторизованного пользователя.
- `GET /feed` — текущая карточка; `GET /feed?next=true` — следующая. Когда просмотрены все 100, при следующем `next=true` формируется **новая лента #2** и выдаётся её карточка с позицией 1.
- Если карточку удалили между запросами, она пропускается и выдаётся следующая.
- Изменения курсора сериализуются через Redis-блокировку `biochemical:feed:<owner>:lock`, поэтому параллельные `next=true` не выдают одну и ту же карточку (проверено 6 одновременными запросами).
- `GET /feed/session` — показывает все 100 карточек текущей ленты из Redis (удобно для демонстрации и проверки). Идентификатор сессии в ответ не попадает — только `ownerType` (`guest`/`user`).

Дополнительные поля ответа ленты: `feedPosition` (1..100), `feedTotal` (100), `feedBatch` (номер ленты).

### Показать набор 100 карточек в Redis

```bash
# 1. Запросить ленту (появится cookie сессии)
curl -c cookies.txt http://localhost:4000/api/biochemical-indicators/feed

# 2. Показать ленты из Redis: состояние + 100 карточек с номерами
npm run feed:show
```

Фрагмент вывода:

```text
Лент в Redis: 4

Владелец: guest:L7xtO9wOX...f3I
  ключ состояния: biochemical:feed:guest:L7xtO9wOX...f3I:state
  ключ карточек:  biochemical:feed:guest:L7xtO9wOX...f3I:cards
  лента #1, позиция 1 из 100
  TTL: 86394 с, карточек: 100, уникальных: 100
  карточки (порядковый номер -> indicator_id):
      1. 60360     2. 66707     3. 65783     4. 20617     5. 45383     6. 23861
      7. 91329     8. 84948     9. 34771    10. 60028    11. 60195    12. 74287
      ...
     91. 50778    92. 28499    93. 29970    94. 70578    95. 2155     96. 55639
     97. 75848    98. 4464     99. 50290   100. 56422
```

Или через API:

```bash
curl -b cookies.txt http://localhost:4000/api/biochemical-indicators/feed/session
```

```json
{
  "ownerType": "guest",
  "batch": 1,
  "cursor": 0,
  "total": 100,
  "cards": [
    { "position": 1, "indicatorId": 60360 },
    { "position": 2, "indicatorId": 66707 }
  ]
}
```

### Что проверено

- лента содержит 100 карточек, все `indicatorId` уникальны, позиции строго 1..100;
- 100 последовательных запросов с `next=true` выдали позиции 1..100, а 101-й запрос вернул `feedBatch=2, feedPosition=1` (новая лента из 100 новых случайных карточек);
- 6 параллельных `next=true` для одной ленты выдали разные позиции 2..7 (гонки нет);
- лента гостя (по cookie сессии) и лента авторизованного пользователя (после `POST /api/auth/login`) работают независимо;
- данные ленты лежат в Redis, TTL ~24 часа.

## Что обновить на фронтенде (React)

Бэкенд изменил контракт, поэтому в React-приложении нужно:

1. **Список услуг**: `GET /api/biochemical-indicators` теперь возвращает не массив, а `{ data, total, page, limit, totalPages }`. В Redux-слайсе хранить `currentPage` и `totalPages`, в thunk передавать `page` и `limit: 20`.
2. **Компонент пагинации** (`Pagination.tsx`) — как в примере из методички: `First`/`Prev`/`Next`/`Last` + номера страниц, `disabled` на границах.
3. **Фильтр по концентрации** — `indicatorConcentration` передаётся вместе с `page`/`limit`; при смене фильтра сбрасывать `currentPage` на 1.
4. **Лента**: карточка теперь содержит `feedPosition`/`feedTotal`/`feedBatch`; для перехода к следующей — `GET /feed?next=true`. Запросы ленты должны идти с cookie (например, `credentials: 'include'`), иначе у гостя каждая карточка будет из новой ленты.
5. **Индексы**: на фронтенде ничего менять не нужно — эффект виден по времени ответа API. Для скриншота «до/после» удобно использовать `npm run indexes:drop` / `npm run indexes:create`.

## Изменённые и добавленные файлы

**Бэкенд:**

- `src/biochemical-indicator/biochemical-indicator.controller.ts` — пагинация, лента, `/feed/session`;
- `src/biochemical-indicator/biochemical-indicator.service.ts` — пагинация `findAndCount`;
- `src/biochemical-indicator/feed.service.ts` — лента в Redis;
- `src/biochemical-indicator/dto/biochemical-indicator-query.dto.ts` — `page`, `limit`;
- `src/biochemical-indicator/dto/biochemical-indicator-response.dto.ts` — DTO пагинации и ленты;
- `src/biochemical-indicator/entities/*.entity.ts` — индексы;
- `src/redis/redis.module.ts`, `src/redis/redis.service.ts` — Redis-клиент;
- `src/app.module.ts`, `src/main.ts` — подключение RedisModule и `ValidationPipe`;
- `src/minio/minio.service.ts` — мелкие правки под линтер.

**Скрипты и SQL:**

- `scripts/seed.ts` — генерация 100 000+ услуг;
- `scripts/benchmark-indexes.ts` — замер индексов;
- `scripts/indexes.ts` — включение/отключение/статус индексов;
- `scripts/show-feed.ts` — вывод лент из Redis;
- `scripts/data-source.ts`, `scripts/sql-files.ts`, `scripts/migrate.ts`;
- `database/indexes.sql`, `database/indexes-drop.sql`, `database/docker-compose.yml`;
- `.env.example`, `tsconfig.scripts.json` (typecheck для `scripts/`).

## Заключение (для отчёта)

В рамках дополнительного задания в бэкенд добавлена поддержка больших объёмов данных и ленты в Redis:

- в БД сгенерировано **100 007 услуг** (100 006 в статусе `FORMED`), пагинация ограничена 100 карточками на страницу и возвращает `total`/`totalPages`;
- созданы индексы под фильтрацию по границам нормы и сортировку; замеры `EXPLAIN ANALYZE` показали ускорение запроса подсчёта `total` с 17.7 мс до 3.4 мс (в ~5 раз), полной фильтрованной выборки — с 21.9 мс до 3.0 мс (в ~7 раз); на уровне API фильтрованный запрос ускорился с 25.1 мс до 10.5 мс;
- для каждой сессии (гость — по `sessionID`, пользователь — по `user_id`) в Redis формируется лента из 100 случайных неповторяющихся карточек с порядковыми номерами; после просмотра 100 карточек формируется новая лента; TTL ленты — 24 часа; параллельные запросы не дублируют карточки;
- пагинация на фронтенде реализуется по описанному контракту API (фронтенд находится в отдельном репозитории).

## Обновление диаграмм

Диаграммы в репозитории бэкенда не хранятся, но при их обновлении нужно отразить:

- у `GET /api/biochemical-indicators` появились query-параметры `page`/`limit` и ответ `{ data, total, page, limit, totalPages }`;
- новый компонент **Redis** и эндпоинты ленты (`GET /feed`, `GET /feed?next=true`, `GET /feed/session`), хранение ленты `biochemical:feed:*`;
- индексы `idx_biochemical_indicators_*` и `idx_likes_indicator` на ER-диаграмме;
- последовательность: клиент → API → Redis (лента/сессия) → PostgreSQL (карточки, лайки).

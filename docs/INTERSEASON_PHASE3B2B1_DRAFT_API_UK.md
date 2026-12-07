# Iron League — фаза 3Б-2Б1. Захищений API чернеток (LOCAL REVIEW)

## Межі патча

**Лише шість нових файлів:** один `POST` маршрут, чистий JS-контракт і декларація типів, два набори тестів, ця документація. Старий редактор, сторінку, наявні API, SQL та Supabase **не змінюємо**. Фаза 3Б-2А вже містить таблицю та RPC, але поки **тільки в окремій локальній PostgreSQL**, НЕ в Production Supabase.

### `POST /api/admin/interseason-drafts`

API закритий (`404`, `{ "error": "Недоступно" }`), доки одночасно не виконані чотири умови `interseasonWriteEnabled`: production Node, production Vercel, `IRON_LEAGUE_INTERSEASON_WRITE_ENABLED=true`, `IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED=true`. **НЕ вмикати прапорці в Production.** Локальна розробка і Vercel Preview завжди заблоковані.

Додатково потрібні валідна Discord-сесія Supabase з ID у `IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS`, `ADMIN_PASSWORD` у JSON, `Origin` свого сайту, `Content-Type: application/json`, запит до 110 000 байтів. Жодних GET/URL параметрів із паролем. Повертаються `Cache-Control: private, no-store` і `Vary: Cookie`.

Два типи запиту (приклади **контракту**, не запускати проти Production):

```json
{"schemaVersion":1,"action":"load","slug":"winter-cup","password":"<ADMIN_PASSWORD>"}
```

```js
// Приклад структури для підготовки JSON.stringify(), не HTTP-запит.
const saveRequest = {
  schemaVersion: 1,
  action: 'save',
  slug: 'winter-cup',
  title: 'Winter Cup',
  expectedRevision: 0,
  draft: {
    schemaVersion: 1,
    format: 48,
    rosterIds: [],
    rosterLocked: false,
    pairs: Array.from({ length: 32 }, () => ({ a: null, b: null })),
  },
  password: '<ADMIN_PASSWORD>',
};
```

При першому збереженні `expectedRevision=0`, при наступних — остання успішно отримана ревізія. Сервер перевіряє каталог гравців та відновлює канонічний `DrawDraft` через `restoreDrawDraft` перед викликом `il_interseason_save_draw_draft_v1` із точними чотирма параметрами. Результат `201/200 {success:true, slug, draft_id, revision}`. Конфлікт ревізій: `409`, клієнт повинен перечитати чернетку; автоматичне перезаписування неприпустиме.

`load` виконується також через POST із паролем; повертає `200 {success:true,slug,title,revision,draft}`. `404`, якщо чернетки немає/вона опублікована. Некоректний, застарілий або невідомий для поточного каталогу документ **не віддається клієнту**.

## Ключова межа безпеки

Немає автозбереження в UI, кнопки запуску турніру, SQL-міграції в Production або підключення локального PostgreSQL до Next. Навіть якщо API з'явиться у збірці Vercel, він залишається заблокованим. **Не встановлювати локально протестовану SQL-міграцію на Production Supabase**: для реального запуску знадобиться окрема контрольована Production-міграція та повний аудит доступу.

## Контроль перед наступним підетапом

1. Інсталятор без `-Apply`: HEAD, SHA256, відсутність змін у tracked, нові файли не перезаписуються; тести в ізольованій копії.
2. `-Apply` — додає шість файлів, тестує модуль і контракт. SQL не виконує, мережу не використовує.
3. `npx.cmd --no-install tsc --noEmit`, `npm.cmd run build`, `git status -sb`.
4. Після окремого коміту й GitHub/Vercel `Ready` перевірити безпечним неавторизованим POST `404 {"error":"Недоступно"}`.
5. **Наступна фаза**: окремо підключити редактор і протестувати конфлікти / перезавантаження без використання Production Supabase як тестової бази.

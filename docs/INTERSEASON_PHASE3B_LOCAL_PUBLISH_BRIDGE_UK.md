# Iron League — міжсезонні турніри: фаза 3Б-1

**Статус: REVIEW / LOCAL ONLY. У Production НЕ активовано.**
Вхідні джерела: source ZIP 2026-12-07, main HEAD `693b0f0857d4c44b5909e9de75dba7467382e07b`.
Жоден файл існуючих сезонів, матчів, player accounts і Supabase credentials не змінюється.

## Що реалізовано

1. Два джерела гравців для локального редактора: `data/players.ts` + схвалені `player_profiles` (лише коли `IRON_LEAGUE_DYNAMIC_PLAYER_PROFILES_ENABLED=true`). Той самий `mergePlayerDirectory`, що й сторінка `/players`. На помилку читання динамічного каталогу редактор **не** переходить мовчки на неповний каталог.
2. Чиста серверна перевірка `prepareInterseasonPublication` заново перевіряє 48/64, повний склад, належність ID до актуального каталогу, 32 пари, BYE та рівність учасників у списку і сітці. Вона **не довіряє графу, переданому клієнтом**: 127 вузлів (63 upper + 62 lower + 2 grand) генеруються лише Phase 1 рушієм.
3. Окремий серверний POST `app/api/admin/interseason-publish/route.ts`. Захист: **fail-closed gate**, verified allowlisted Discord session через наявний `withPlayerAccountAdminDiscordGuard`, окремий `ADMIN_PASSWORD` із `timingSafeEqual`, однаковий Origin, JSON, ліміт 110 КБ, перечитування каталогу перед записом. Всі відповіді — приватні, без кешування. Відсутній публічний GET.
4. Один SQL RPC `il_interseason_publish_draw_v1` (**SQL-файл має запобіжник, що дозволяє виконання тільки в локальній базі `il_interseason_phase3a_test_20261207` на `127.0.0.1:55432`**): у **одній транзакції** записує турнір (відразу `active`), 48/64 учасників, 127 вузлів сітки, 32/64 окремих запланованих стартових ігор (16/32 реальних протистоянь по 2 гри) та audit event. Унікальність `slug` запобігає дублюванню однієї публікації. Немає ігор для BYE. `SECURITY INVOKER`, EXECUTE вилучено з `PUBLIC/anon/authenticated`, надається лише `service_role`.
5. Набір Node-контрактних тестів та генератор SQL-smoke 48/64 із `ROLLBACK`.

## СВІДОМО ще НЕ реалізовано

- Відправлення з редактора: UI зараз **лише локальний перегляд** із кнопками JSON export/import. Не просить пароль, не публікує. Підключимо UI після реального тесту SQL RPC.
- Читання вже опублікованого турніру, автоматичне відновлення після перезавантаження, запис результатів/прогресії, загальний календар, нагороди, історія, реальні Discord заявки, антибрутфорс: наступні контрольовані підфази.
- Вкладений заголовок `actor_user_id` для аудиту: початкове `draw_published` фіксується без UUID; потрібна окрема перевірена передача Auth user ID після рев'ю.
- SQL-схема 3А і цей RPC **не встановлені у Production Supabase**. Встановлення в локальній PostgreSQL не робить їх доступними для сайту. Цей SQL-файл НЕ призначений для Production і навмисно відхиляє Production; для майбутнього Production потрібна окрема перевірена міграція.

## Критична умова відсутності випадкових записів у Production

Маршрут повертає **404** завжди, окрім одночасно чотирьох умов:

`NODE_ENV=production`, `VERCEL_ENV=production`, `IRON_LEAGUE_INTERSEASON_WRITE_ENABLED=true`, `IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED=true`.

Не встановлювати ці змінні і не активувати маршрут зараз. Навіть випадковий `.env.local`, спрямований на Production Supabase, не зможе активувати POST через локальний `next dev`. Якщо згодом активувати, потрібний чинний allowlist `IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS`, верифікована сесія та пароль. Функція без bypass самого `service_role` нічого не публікує.

## Послідовність безпечних перевірок

1. Інсталятор із ZIP, спочатку **без** `-Apply`; перевірка HEAD, точного списку, початкових хешів змінюваних файлів, SHA256 ZIP і Node-тестів.
2. Тоді окреме `-Apply`: копіювання та резервна копія **лише двох** оновлюваних файлів у `.iron-league-backups/`. Ніякого виконання SQL чи змін Supabase.
3. `node --test` по 3 попередніх наборах + 3 нових наборах; `npx.cmd --no-install tsc --noEmit`; `npm.cmd run build`.
4. **Лише локально**: `sql/READ_ONLY-interseason-phase3b-preflight.sql`, потім `sql/REVIEW-ONLY-interseason-phase3b-publish-rpc.sql` у новій тестовій базі `il_interseason_phase3a_test_20261207` на `127.0.0.1:55432`. Не запускати вдруге без окремого огляду — скрипт fail-closed.
5. Лише локально: `sql/READ_ONLY-interseason-phase3b-postflight.sql`; SQL-smoke із генератора `node tests/interseason-phase3b-local-sql-fixture.mjs`, який перевіряє 48,64, 127 вузлів, 32/64 ігор, duplicate-slug, negative 32 та `ROLLBACK`.
6. Окремо перевірити збереження нуля тестових турнірів. Тоді вирішувати наступний підетап, **не** застосовувати SQL у Production автоматично.

## Важливі межі довіри

- `data/players.ts` та `player_profiles` — окремі каталоги, нікнейми не ідентифікатори. Зберігати лише канонічні `player_id`, а `display_name_snapshot` — для архівного відображення.
- SQL RPC не може достовірно перевірити JS-статичний каталог, тому перевірка членства відбувається на сервері перед привілейованим RPC. Ключ `SUPABASE_SECRET_KEY` ніколи не передавати браузеру.
- SQL обмежує базові розміри й форми, сервер генерує топологію. Результати та автоматичні переходи залишаються окремою фазою.
- Усі історичні `matches` і сезони 1–3 незмінні.

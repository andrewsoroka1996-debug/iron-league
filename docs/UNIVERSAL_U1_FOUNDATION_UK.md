# Iron League U1 — неактивний універсальний фундамент (R1)

База 2026-12-17. HEAD 25e7eb398e4b0b4655026cdfbc77aff1f89765bd, TREE d6f31dd64417428497298b94476fe99121c19489.
Погодження користувача U0 4.1–4.5: так. U1 підготовка погоджена. SQL виконання, COMMIT, GRANT, активація, надання ролей — НЕ погоджені.

## U0: факти
- ZIP 7 199 814 bytes, SHA256 7F211442779ECC9072FAC13B0CDA3E2BE22F83B57C5B0E6C15B211B6881EDC1D, 716 tracked файлів, source tree підтверджено з урахуванням CRLF.
- Production Vercel Ready за наданим скриншотом; PostgreSQL 17.11, 37 таблиць public з RLS (17 FORCE), 1 view, 95 функцій public. У 17 перевірених таблицях anon/authenticated не мають INSERT/UPDATE/DELETE table grants; 3 RPC для authenticated, пов'язані з erasure. Це inventory, НЕ доказ всіх негативних сценаріїв або колонкових дозволів.
- 79 цільових тестів U0 пройшли; 2 test files не завантажились через відсутність TypeScript. Повний TS/Next build не запущено.
- Чинні season matches, interseason, auth, profile, erasure, private evidence та коефіцієнти не змінюються.

## U1 R1
1. Чисті типізовані контракти формату, рахунку, provenance, identity reference, scoped actor. Не підключені до route/UI/job/writer. Не є RPC/API.
2. Приватна схема il_universal (16 таблиць) — SQL REVIEW ONLY. Організації, ролі, реєстр exact player ID, локальні бази, сезони, турніри, версії, entries, stages, versioned sources, групи, stage entries, ties, games, audit events. Усі tenant-owned FK містять organization_id; джерело етапу може бути з іншого змагання тієї самої організації.
3. RLS+FORCE, нуль політик/прав anon/authenticated/service_role, жодних RPC назовні. Функції SECURITY INVOKER, явне REVOKE ALL. Немає рядків, initial Iron League org, Agassi, backfill або вигаданих турнірів. Схема не додається до exposed schemas.
4. Реєстр — lazy, точний ID, XOR FK на чинні il_legacy_players / player_profiles. Не дублює нік, емблему чи приватні дані. Registry row створюється лише майбутньою контрольованою транзакцією при першому використанні. Нова звичайна профільна картка від U1 не залежить. FK RESTRICT застосовується лише після реального використання; помилкова картка без залежностей видаляється тільки глобальним процесом. Звірка джерел та відсутність колізій — перед ввімкненням.
5. Роль на auth UUID + exact Discord provider ID; FK CASCADE при erasure, actor в audit ON DELETE SET NULL. Discord ID не дублюється в audit. Перед майбутнім writer: справжній getUser, self-access, актуальна роль в БД, active org, no in-progress erasure та target. Predicate U1 не є блокуванням race: потрібна атомарна команда з узгодженням чинного erasure fence і ревокації. Глобальний admin/password залишається без змін.
6. Legacy provenance adapter використовує чинний parser — тільки namespace та відсутність дублів, не переносить результати та не додає universal ключ до legacy submit/approval. Повні read models U3.
7. SQL review: транзакція, hard stop ПЕРЕД DDL, lock_timeout 2s, statement_timeout 30s, no IF NOT EXISTS, ROLLBACK. Не запускати й не розблоковувати вручну. READ_ONLY preflight — лише агрегати/метадані.

## U2 / U3: вимоги, не вже реалізовані функції
- SE 4–64 всі цілі, BYE без phantom game, manual/random draw, bronze toggle, single / 2-leg aggregate / BO3 / BO5, окремий фінал. U1 перевіряє конфігурацію; алгоритм і симуляції U2.
- Ліги 2–64, групи сумарно до 64, 2+ гравців у групі, нерівні групи, 1–4 кола, W/D/L (початковий технічний діапазон цілих 0–100), GD/GF/W/H2H, ручне вирішення повної рівності. H2H mini-table/цикли, правила окремих раундів, дедлайни, ручний календар кваліфікації — відповідні модулі; не обіцяти реалізацію до тестів.
- Ручні переходи, stage_sources лише same org. Цикли, source eligibility, version freeze, roster limits, group memberships та порядок етапів — transaction publish U2. У U1 немає writer і схема не претендує на всі спортивні business constraints.
- Рахунок відокремлений від проходу: played — actual game; technical_score — таблиця, не actual game; closed_unplayed/cancelled без статистики; technical pass в tie, не game; BYE в майбутньому bracket slot, не tie з вигаданим гравцем. Tie winner може бути null для ліги; knockout completion вимагає winner, aggregate/BO guards U2. Рахунок 0–99, decider окремо від голів.
- U2 додасть topology slots, round configurations, publish, dependencies, revision CAS та idempotency, повну rules JSON validation, version selection та freeze після публікації. Generic table writes заборонені.
- U3: ownership, approval, evidence, atomic correction, event log details, awards, history and ranking; optional rating points/weight/period. Рейтинг вимкнено за замовчуванням, U1 лише org toggle. Командні entries/roster snapshots пізніше, individual-only зараз.
- U4: guest/player/A/B/owner/revoked negative cases, real DB/Storage/erasure race, branding. Ніякої партнерської ролі чи доступу раніше.

## Перевірка та gates
- R1 — тільки додавання файлів. Інсталятор не виконує SQL, не змінює .env, flags, Git index, DB або Vercel.
- Локальна перевірка: pure Node tests + static SQL guards, не PostgreSQL. У поточному середовищі відсутні PostgreSQL і PowerShell; TypeScript/Next build має виконати власник на ПК.
- Після dry-run/apply запустити всі legacy + new tests, TypeScript, Next build. До commit узгодити фактичний log, explicit staging only, verify new tree, non-force push.
- BEFORE actual SQL: повторний read-only preflight, точні auth.identities columns, колізії, порожній schema namespace, baseline legacy fingerprints, реальна резервна копія та restore plan. SQL rehearsal в rollback transaction — окреме погодження. Якщо потрібні real authorization/race fixtures — лише окремо погоджена мінімальна тимчасова ізоляція, без постійної тестової БД/Docker/WSL. COMMIT лише після review result та явного дозволу. No grants or activation у R1.
- Після SQL rehearsal rollback жодних постійних об'єктів. Для майбутнього окремо погодженого empty schema commit: reverse тільки після точного підтвердження відсутності всіх rows/dependencies, під locks та explicit drops у зворотній FK order. Ніякого DROP CASCADE на Production без нової перевірки.
- Code recovery: backup archive exact HEAD; файли лише нові. При apply помилці installer видаляє лише власноруч створені файли, якщо hash не змінено. Якщо test/build fail — stop, не видаляти untracked файли масово, не commit/push.

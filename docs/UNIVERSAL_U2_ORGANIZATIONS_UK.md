# U2 R3 — організації, каталог, багатоетапний конструктор

Baseline ffe63757cdd4bad58233c65aa140c18cc8eebebc / TREE 1149a498f1a150d860cd7ac2058523144a929db3.

## Що додається
- Окремий закритий маршрут /organization-admin, незалежний від старої /admin. Спільний Discord OAuth; перевірений getUser, одна Discord identity, same-origin, bounded JSON, no-store. Усі команди повторно авторизуються в SQL.
- Власник платформи — окрема прив'язка UUID + Discord у приватній platform_owners; не успадковує власника з глобального allowlist. Для створення, стану і відновлення/відкликання власника також потрібні чинні глобальні Discord allowlist та пароль. Bootstrap тільки окремим погодженим SQL, тут порожньо.
- Прихована організація створюється з уже зареєстрованим Discord-власником. Активна/призупинена/архівна; архівування незворотне цим API. Платформа може надати та відкликати власника (для відкликання потрібен інший прив'язаний власник); власник організації призначає/відкликає лише admin своєї організації, без глобального пароля. Створення організації не дає автору автоматичних спортивних прав: тільки член організації owner/admin може публікувати та працювати зі складом.
- Глобальний каталог із чинних approved public cards; робочий список та активність локальні. Вилучення видаляє тільки organization_players. Ручне додавання перевіряє точне походження гравця. Публікація автоматично додає нових, не перезаписуючи активність наявних.
- Групи: кількість, автоматичний збалансований розподіл, ручні розміри з перевіркою суми та мінімуму 2, обмін гравців між групами. Один список вибраних гравців для обох вкладок.
- Додати етап до published tournament: незалежний етап або ручний склад з вибраних completed source stages цього турніру; зберігається стабільний entry ID, попередні матчі/сітки та immutable version rows не переписуються. Новий request UUID є stage ID. CAS турніру, незмінний receipt, same-org source check; нові версія турніру, етап, source refs, calendar і audit разом у транзакції. Максимум 64 етапи на турнір. Cross-tournament джерела для єврокубків окремо при Iron League integration.
- Залишено старий локальний preview /admin/universal-constructor і старий пілотний endpoint, без розширення їхнього доступу.

## Безпека / реліз
SQL REVIEW-ONLY містить hard stop та ROLLBACK. Після інсталяції коду нічого в БД не виконувати.
Очікувана порожня схема після майбутньої міграції: 18 таблиць, FORCE RLS 18, 40 FK, 2 внутрішні функції, 3 public RPC (publish + manage + append) без жодного API grant, 0 rows, 37 public tables. Нові audit subject refs: auth cascade SET NULL, sports player RESTRICT. Старі account-erasure та Discord guards не змінені. Shared erasure fence + per-org publication advisory fence, авторизація після org lock, revision checks, no unsafe writes. Всі майбутні result/transition writers мають використовувати той самий fence та порядок locks.
Flags усі залишити відсутніми/false: IRON_LEAGUE_UNIVERSAL_ORGS_ENABLED, IRON_LEAGUE_UNIVERSAL_ORGS_SCHEMA_VERIFIED, IRON_LEAGUE_UNIVERSAL_ORG_PUBLISH_ENABLED. Лише production host, session + account/public-auth flags, no pilot/E2E. Не давати grant service_role до окремих negative ACL/rollback/actual-server tests. Публікація поки тільки hidden org, як у U2 R2.
Не змінювати чинні admin password, старі таблиці, аккаунти, Vercel flags або Storage. Партнера не створювати і не призначати зараз.

## Ще не готово до запуску партнера
- PostgreSQL rehearsal, DB apply, grants, platform owner bootstrap, real API/role and concurrency tests, load checks. TS/build та full suite виконуються в репозиторії користувача.
- U3: офіційні результати, завершення етапу, докази, підтвердження, відновлення, історія/статистика/нагороди, рейтинг (зараз зберігається тільки toggle), готові шаблони, shared creation of new player cards (партнер поки використовує наявні картки). Без результатів неможливо реально завершити джерельний етап через нову адмінку; independent append може бути відрепетирований без результатів. Немає зміни статусу існуючого спортивного профілю.
- U4: публічна landing, брендинг, новини, видимість, launch readiness і контрольований реальний партнер. Не копіювати UI іншого сервісу.
- Повтор публікації зберігає точну конфігурацію в поточній вкладці; після reload перевірити список турнірів/етапів перед новою публікацією. У наступному блоці потрібен durable retry recovery. Масові списки й UI історії з пагінацією — коли потрібні; не вважати велике навантаження вже доведеним.

## Приймання
1. Pure / static / route harness tests, full regression, TypeScript/build.
2. Local constructor: 8 гравців 2 групи, 3+5 manual, зміна членів, перевірка 26 ігор за два кола. 6/8 playoff and mobile regression.
3. Separate rollback rehearsal: verified actors, two isolated hidden orgs, platform-only create/status, owner-only role command, no owner escalation, disable/restore, roster add/status/remove and history, cross-org/invalid identity/stale/duplicate denied; 6-player SE + append independent league, repeated request, manually completed source fixture inside rollback only, source selection/rejection; neither old rows nor auth identity write; final assert no tables/functions/rows leaked on rollback.
4. After explicit approval only: dormant DDL commit and independent postflight. Access/flags/grants not included.

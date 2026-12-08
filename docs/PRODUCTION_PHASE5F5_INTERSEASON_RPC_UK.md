# Phase 5F5 — міжсезонні RPC (лише підготовка)

Базовий коміт 0743ac5b989fccc25d4a810cbc2b74069d79cba7. Виконання заборонене: безумовний STOP перед DDL, фінальний ROLLBACK. Під час Phase 9 підготувати окремо погоджений виконуваний SQL. Файл 5F4+5F5 замінює майбутнє окреме виконання 5F4 та старих 3A/3B/4B2/4D1/4D2; жоден review-файл не запускати. Послідовність: preflight, шість таблиць 5F4, проміжний postflight 5F4, п'ять RPC, явні ACL, кінцевий postflight 5F5. Revision вже у CREATE TABLE. Застосування разом з 5F1 і 5F2+5F3 узгоджується у 5F7; до активації всі прапорці запису закриті.

## Контракти

| RPC (префікс il_interseason_) | Повертає |
|---|---|
| publish_draw_v1(jsonb) | uuid |
| snapshot_v1(text) | jsonb |
| approve_result_v1(text,integer,jsonb,jsonb,uuid,text) | integer |
| revert_result_v1(text,integer,jsonb,jsonb,text,uuid,text) | integer |
| replace_player_v1(text,integer,jsonb,jsonb,text,uuid,text) | integer |

Сигнатури й snapshot-проєкція незмінні, UTC збережено, усі SECURITY INVOKER, search_path pg_catalog, pg_temp; EXECUTE лише postgres (власник) і service_role, без grant option для service_role. Немає додаткових грантів на каталоги: preflight перевіряє чинний SELECT(id) для service_role. Перед публікацією і перед заміною RPC перевіряють, що ID зустрічається рівно в одному з public.il_legacy_players і public.player_profiles; не вимагається Discord-прив'язка від кожного учасника. Імена залишаються snapshot із перевіреного серверного каталогу, не замінюються даними БД. Це перевірка на момент SQL-запиту, не постійний FK; не захищає від подальшого ручного видалення профілю привілейованим адміністратором. Не змінено дозволів на жодну стару таблицю.

Публікація додатково перевіряє позиції seed та відсутність seed/empty поза U1, а затвердження не дозволяє створення залежних матчів чи завершення при неповній серії, перевіряє leg <= legs_required. Золотий гол не створює третій матч: офіційний сумарний рахунок має бути вирішальним. Решта алгоритмів збережені: revision + точний snapshot під блокуванням турніру, atomic awards/audit, скасування лише затвердженого результату й залежних scheduled rows, заміна лише до першої затвердженої гри (враховується і скасована історія). Публікація має унікальний slug. Існуючий publish RPC не отримує actor UUID; журнал публікації залишено як був. Адміністративна ідентичність перевіряється серверним API; RPC не повторює Discord allowlist і не є межею захисту від компрометації service-role ключа. Повний граф і залежності під час revert/approve перевіряє канонічний JS рушій, SQL не є другим рушієм. Нові перевірки не змінюють TypeScript або публічний UI.

## Контроль

Preflight 5F5: 5F4 preflight + фактичний доступ на читання ID. Postflight: повний 5F4 table postflight із точною кількістю п'яти RPC замість їх відсутності; точні сигнатури, аргументи, повернення, мова, volatility, search_path/timezone, MD5 тіл, власник, ACL, відсутність extension membership; таблиці ще порожні. Ці перевірки не доводять runtime семантику, ізоляцію транзакцій або повну тотожність усіх FK/CHECK/index definitions. Не запускати postflight після першого турніру. Відновлення після COMMIT потребує перевірки порожнечі та залежностей, без DROP CASCADE; окремий план 5F6. Немає тестових записів, тестових баз, чернеток, змін історичних даних чи feature flags. Статичні Node-тести не виконують PostgreSQL, PowerShell та Next build перевіряються на ПК.

# Phase 5F6 — резервування та підготовка відкату (REVIEW ONLY)

## Статус і межі

База коду: `3152d95e646c97ae72b8a606ecbbba8c1e9ad326`. Станом на 08.12.2026: 365 Node-тестів, 456 перевірених файлів. 5F1–5F5 — лише підготовка, жодна пряма міграція не виконана. Загальна реєстрація закрита. Цей пакет додає лише документацію, SQL для огляду і статичні тести. Не запускати SQL, не видаляти блокери, не створювати тестові бази зараз.

Контрольні знімки 5F6A: ACL 421, структура 728, дані 36, разом 1185 записів. Джерела — експортовані JSON аудиту та перевірений snapshot коду. Дати UTC: ACL 08:12:24, структура 08:18:33, дані 08:29:11. Файли з необробленими аудитами й резервні копії залишаються поза репозиторієм. Власник підтвердив резервування через журнали PowerShell. Резервний комплект `Iron-League-Production-Backup-20261208-104415-c8ddec63` — 62/62 файли, 8 779 688 байтів, 49 фізичних об'єктів Storage (8 053 796 байтів), 627 записів TOC, 15 визначень ролей і 22 GRANT. Фінальний маніфест SHA-256 `6526a09212a96647938bdaaceddaeca64e069b97fc154b40dc037dfb7550f850`.

| Артефакт | SHA-256 |
|---|---|
| production.dump | 31d6eae3ae85d4a60298b7fe7534c64c723c0dad417c70303731f2b003fe9ec0 |
| roles.sql | 5187fed3e8be2a24ba8d18717544822d664b1bbee87afb4b524bd71911b5c6c3 |
| storage-inventory.json | a5b29587d9909d3ed46b9b73a4566f29e0719dc7a43f019743cf4f958469481b |
| storage/manifest.json | ac6fcf8cdf138b2cccbf74742aed14a853b1e9cab99bae985bde67ec7a4aff05 |
| storage-postcheck.json | 587462f3e613f5efcaf9e0a282ad457240b2858e2eb9ce82bb1be239b1aa83d0 |

Дамп охоплює public/auth/storage, не всю керовану інфраструктуру. Паролі ролей виключено. Архів прочитано офлайн, але реальне відновлення не перевірене. Копії не є атомарним міжсервісним знімком. ACL Windows не шифрує дані; рекомендується окремий зашифрований носій. Автоматичний backup Supabase наявний, PITR не увімкнено. Storage postcheck 09:02:23 UTC: 49/49 MD5/ETag/SHA-256, незмінні контрольовані метадані та конфігурація buckets.

## Порядок відкату

Якщо пряма міграція ще не виконана, нічого не відкочувати. Якщо транзакція прямої міграції не зафіксована, звичайний ROLLBACK достатній. Якщо вже зафіксована, оцінити forward fix як пріоритет. За окремим погодженням відкат лише фактично застосованих блоків у зворотному порядку: 5F4+5F5 → 5F2+5F3 → 5F1. Не виконувати окремі старі підготовчі 5F2 або 5F4.

1. **5F4+5F5:** повторно використано повний forward 5F5 postflight (тіла RPC, права, структура, порожність), блокування шести таблиць і signup control, додатковий явний guard на порожність. Видалення лише п'яти точних RPC та шести нових порожніх таблиць однією командою RESTRICT для внутрішніх циклічних FK. Без CASCADE і без видалення рядків. Залежність іншого об'єкта зупиняє RESTRICT. Якщо нові турніри/ігри/аудит є або колись були опубліковані, відкат не застосовувати. Порожність не доводить відсутність колишньої активності: підтвердити окремо за журналами. Forward preflight після відкату перевіряє відсутність namespace.
2. **5F2+5F3:** оригінальне тіло тригера з ACL-аудиту відновлюється CREATE OR REPLACE (без видалення існуючих тригерів). Три старі CHECK — дослівно з аудиту; видаляються два нові індекси, два нові CHECK на пробіли, два нові CHECK Discord, дві додані колонки і три нові RPC; повертається EXECUTE старих двох RPC лише service_role. Повторно використані обидва forward pre/postflight. Десять SHA-256 проєкцій акаунтів перевіряються до і після, включно з верифікованим історичним backfill через 5F2 postflight. Будь-яка нова або змінена заявка, прив'язка, профіль чи ідентичність блокує відкат. Якщо керовані auth-таблиці неможливо заблокувати — STOP, не змінювати права. Не відкочувати після реальної експлуатації навіть при збігу проєкцій, бо вони не охоплюють усі Auth поля і не доводять відсутність проміжних змін. Старі RPC і слабші CHECK — окреме рішення власника, додатковий безумовний блокер.
3. **5F1:** історична ACL-еквівалентність лише за окремим рішенням про регресію безпеки. Повертає 48 прямих зайвих прав (6×2×4), 8 default grants і PUBLIC EXECUTE чотирьох функцій; скасовує explicit service_role/supabase_auth_admin grants, повертає попередні search_path п'яти функцій і RESET для sync_division_cup_winner. ACL перевіряються як набори grantor/grantee/privilege/grantable до/після. NULL ACL чотирьох функцій може не відтворитися буквально через GRANT; еквівалентність прав не означає побайтову ідентичність каталогу. Не редагувати pg_catalog напряму. Якщо лише проблема search_path — окремий точковий forward fix, не повертати зайві права. Додатковий безумовний блокер безпеки.

Кожен review-файл має BEGIN, два безумовних блокери, ROLLBACK і не має COMMIT. Для 5F1/акаунтів є третій блокер регресії безпеки. Навіть успішні статичні тести не доводять SQL runtime коректність. Forward pre/postflight перевіряють відомі поля, не є повним відбитком усіх нових залежностей. RESTRICT не бачить усіх логічних PL/pgSQL або зовнішніх залежностей, а DROP COLUMN автоматично може видалити власні залежні об'єкти таблиці. Тому у Phase 9 потрібен **свіжий точний повний каталог post-migration** (columns, constraints, indexes, policies, triggers, ACL, pg_depend, routine definitions) та порівняння з фактичним очікуваним станом. Не знімати блокери з цих файлів: формувати окремий дозволений execution candidate лише після перевірок.

## Gate Phase 9 (не виконувати зараз)

- Явне погодження власника, maintenance window, актуальний backup PostgreSQL/roles/Storage, перевірка його цілісності; практичне відновлення/репетиція ізольовано лише за окремою згодою. До цього статус actual restore tested = NO.
- Закрити всі application write gates, перевірити старі deployment URL, hook allowlist v1, signup false, неактивні нові прапорці, відсутність активних записів/транзакцій; SQL не може самостійно підтвердити Vercel/Auth конфігурацію.
- Підтвердити сумісність активного коду з відкотом (нові RPC не викликаються). Зберегти фактичний стан до/після кожного блоку; якщо будь-яка розбіжність — STOP, без CASCADE, без масового відновлення Production. Порівнювати дані за ідентичним алгоритмом і UTC/ISO MDY/postgres/extra_float_digits=0. Не підміняти старий baseline, якщо є drift; спочатку пояснити його. Окремо перевірити backfill та Auth, не покладатися лише на контрольні суми.
- Реальне відновлення керованих схем/ролей потребує окремого плану; не запускати roles.sql або повний pg_restore в Production поверх живої бази. Storage відновлювати через підтримуваний API з оригінальними ключами з маніфесту, не вставкою metadata без bytes.
- Перевірити результати: 105 legacy IDs, каталог MD5 1878d40a25fa21a10055cb7fb4ac0aea, 4301 записи матчів у 3 сезонах, акаунти без нових записів, signup false, сторінки/адмін/API працездатні. Нові legitimate зміни поза міграцією потребують окремого погодження, не стирати.

## Контрольні суми даних 5F6A.3

SHA-256 JSONB масиву, C order, UTF8; дві request-проєкції виключають новий discord_user_id; Auth лише ID/binding; Storage — metadata, не фізичні файли. `READ_ONLY-production-phase5f6-data-baseline.sql` зберігає алгоритм. Знімок — еталон для наступних порівнянь, не підтвердження історії до знімка. Sequences окремо: 48, 10, 38, is_called=true.

| Набір | Записів | SHA-256 |
|---|---:|---|
| `auth.identities:binding` | 1 | `3ba4d1bbfcf699567a97c10a46e005df981ab3c18462191adb24294d364e5c29` |
| `auth.users:ids` | 1 | `981a0eb001c277c8a6e216b9d498406fe6b33f047cbc21920a22a5101c895c72` |
| `public.association_league_finalizations` | 1 | `8fdd04400213a82757c6f3051b3319db9038f3747fe7fe9014f5b9fb59c03fef` |
| `public.association_seed_ranks` | 48 | `2a239a58740a3e16479658a0c17e537c984c95c2badf95ddb03235ba94a11290` |
| `public.coefficient_adjustment_events` | 10 | `60e411b70b26395b9e68de182a9fac908b2c8c57ee144c1bebf55b12f826c21e` |
| `public.coefficient_adjustments_current` | 9 | `4640a661ad6c79036d603440151b13ebd79a96e80cfea78e183174bdca7afc09` |
| `public.coop_teams` | 16 | `d0408a7c95fbbd689db7237d5195a8a2efa12a5f26a56289e722dd740e8a7240` |
| `public.featured_matches` | 0 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` |
| `public.il_legacy_players` | 105 | `330efb18747b0cb60ae98fe513ad17d6d6b5e3b9bc441beae501cd39ec6cfe90` |
| `public.il_pending_player_request_slots` | 0 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` |
| `public.il_prod_discord_allowlist_v1` | 1 | `d3263122ac6ae7008de1fe08c1405a98980157e33f661941bbd3f5e05d94763d` |
| `public.il_prod_discord_signup_control_v2` | 1 | `9b933ce168b2aced5b75ccee6e6caee4647aee6aad73c923a3e6f1fa69114bb9` |
| `public.match_result_revert_log` | 17 | `3318271e14b67041b15373f9e6b6cd77bfce04a3a8b225985e4281857738011e` |
| `public.match_unplayed_close_log` | 34 | `47b4ce83e64ab0ab24e750d3323b1bf74c363baba2f2a50d1df83ad887dccd37` |
| `public.matches` | 4301 | `4337f914d27535b4e4770bb3b5af734b8e0a1fa70193d927a66e28aac51ffbcb` |
| `public.news` | 3 | `765085d92dcc484b91090e2d3a65b19ed4bc38c6cfc3f16708c2f7a78813a3ca` |
| `public.player_discord_link_requests` | 1 | `e9e50965fc252c9c95335487f47ff0b89552d699f50f037a312c1e7eb4c5ef2d` |
| `public.player_discord_links` | 1 | `66f552659c9a58eddbdd8dc387658dfea901fe853de8e68d56f2cddadea70836` |
| `public.player_emblems` | 43 | `3d4110c7b18c067e4789a75ac7e9da946a4fcd570c7db8f165088914d5b2f77c` |
| `public.player_profile_creation_requests` | 0 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` |
| `public.player_profiles` | 0 | `4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945` |
| `public.player_replacements` | 3 | `60ff99fa833e4da44e9aadae975d266913ae1fce62dd44464eeb9aae9090cde9` |
| `public.weekly_featured_matches` | 5 | `b42005992afe50371830279f53712ed4c0b25105210830c0049fa1059ad8afd4` |
| `storage.buckets:config` | 2 | `f48b47eed1925aa3bc954f3263153b68a11981a7f419ca8d0ef20611c5ff0231` |
| `storage.objects:stable_metadata` | 49 | `36ce6810b867fb6f6e88d9c23a093e99ab992c77485c46f0e4df863e0d2fca94` |
| `matches season 1` | 1220 | `794d4d17c85082bb9279dfc346f5c98910e660080207c69a3eec0e3e8ac3e62e` |
| `matches season 2` | 1618 | `35fc6952a4ce062267e9c58f6c1455ea9d6a0249b6c6ff3b39f1e8ea50a92243` |
| `matches season 3` | 1463 | `8bc69aae2cf707f653962620b23cc138d71f2671b96e8c36d648bdf49b009508` |

## Наступні етапи

5F6 — закривається після локального Dry-run, Apply, TypeScript, build, точного staging, окремого commit/push і Vercel Ready. 5F7 — сумісність і порядок прямих міграцій. 6 — кабінет, 7 — результати/докази, 8 — статистика/історія, 9 — окремо погоджені міграції та практична перевірка, 10 — окрема згода на загальну реєстрацію.

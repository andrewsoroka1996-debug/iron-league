# Phase 6F4C3A — ізольований серверний протокол v4

База `c089cab7d032db3d481cfb20b0c2d97c6a708c78` (559 tracked paths, 550 tests). Підетап C3A: чистий протокол та точний адаптер C2C RPC, без живих імпортів, HTTP, UI, SQL або зміни прапорців. Чинні маршрути і старий writer залишаються у поточному заблокованому режимі. Пряме внесення матчевих результатів адміністрацією зберігається.

## Контракт

- `snapshot`: одночасний pointer/version із SQL v4, тільки canonical public URL, pending => version null, bigint як decimal string (не JS Number). Не з'єднувати зі старим inventory для права запису.
- `issue`: UUID генерує сервер після explicit confirmation (player/slot/action/version), лише точний issued receipt дозволяє перейти до consume; втрата reply => uncertain ID, жодного consume/upload. Строк невикористаного ticket 15 хвилин визначає SQL, не браузер. Не зберігати пароль, файл або session token.
- `inspect`: точна immutable binding із SELECT за PK перед RPC; той самий verified actor/player/slot/action. Повертає лише status/intentId/expiry, без внутрішніх path/actor. Missing, malformed, transport failure => uncertain. Explicit cancel лише unused через v4; pending не скасовує.
- `consume`: перевіряє input і копіює bytes до async; перед RPC читає exact immutable binding, щоб чужий target/slot/action того самого actor не запустив небажану reservation. DB повторно перевіряє actor і CAS. Тільки created:true + exact valid pending operation дають одну спробу immutable upload; replay/terminal/stale/expired не дають path. Empty delete noop приймається лише для delete зі старим pointer null. Не викликає старий auto cleanup.
- `resolve`: після підтвердженого upload або delete — commit; auto abort лише якщо upload ще не почався. Unknown consume/upload => uncertain, без повторів або abort. Unknown resolve => один логічний v4 status read, terminal only. Повертає мінімальну проєкцію, не сирий DB row. Без remove, legacy RPC fallback або DML.
- Адаптер передбачає вже авторизованого owner/admin; не є самостійною межею доступу. Майбутній server-only handler мусить перевірити canonical origin, current Discord/owner або admin allowlist/password, target, admission, bounded HTTP і source fences перед створенням live client. Всі v4 RPC ще revoked навіть service_role. C3A ніде не викликається з app/lib/components, окрім ізольованих offline tests. Попередній C2C static test має лише точний виняток для нового адаптера і забороняє його імпорт у runtime.

## Межі та наступні кроки

C3B — server-only boundary, owner/admin API, versioned snapshot, закриття старого shared writer і auto cleanup; C3C — клієнтський протокол receipt/status після reload, безпечне explicit confirmation і незалежні admission/flags; C3D — maintenance-only recovery, actual resolver audit і durable cleanup attempts; C3E — інтеграційний аудит усіх шляхів та cutover plan. Остаточну деталізацію уточнити за аудитом. Усе залишається gated до окремої Phase 9. Немає нових квот зміни зображень.

Offline fakes підтверджують JavaScript orchestration та точні RPC args, але не доводять PostgreSQL locks, RLS, PostgREST/Storage або реальний browser reload. Supabase-js PostgREST за замовчуванням повторює GET/HEAD/OPTIONS, не POST; перед activation перевірити фактичний pinned SDK, custom fetch/Storage і retry/timeout/drain. Один логічний status read може включати повтор GET binding на транспортному рівні; mutation RPC тільки POST. Документація: https://supabase.com/docs/guides/api/automatic-retries-in-supabase-js та https://supabase.com/docs/reference/javascript/file-buckets-upload .

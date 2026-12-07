# Phase 5D1 — інвентаризація та єдиний пароль адміністрації

База: 36cbbcc (Phase 5C). 43 маршрути, 66 методів: 21 GET, 36 POST, 3 PUT, 1 PATCH, 5 DELETE.
Уніфіковано порівняння ADMIN_PASSWORD через server-only обгортку та SHA-256 / timingSafeEqual.
Збережено поточні параметри, статуси, порядок перевірок і незалежні Discord/feature gates.
Ліміти нових маршрутів залишено 512 або 1024 символи; для старих парольних маршрутів запроваджено максимум 4096 символів.
Жодних змін SQL, OAuth, cookies, UI, proxy, Vercel flags чи турнірної логіки.
Немає автоматичного переходу старої адмінки на Discord.

## Інвентаризація

| Маршрут /api/admin/ | Методи | Поточний контроль |
|---|---|---|
| association-advance | POST | Пароль |
| association-draw-freeze | POST | Пароль |
| association-draw-preview | POST | Пароль |
| association-league-finalization | POST | Пароль |
| association-playoff | GET | Відкритий GET |
| association-ranks-freeze | POST | Пароль |
| association-ranks-preview | POST | Пароль |
| association-series | GET,POST,PUT | GET без пароля; запис з паролем |
| association-squads | GET | Відкритий GET |
| calendar | GET,POST | GET без пароля; запис з паролем |
| coefficient-adjustments | POST | Пароль |
| coop-playoff | GET | Відкритий GET |
| coop-series | GET,POST | GET без пароля; запис з паролем |
| coop-teams | GET,POST,PATCH,DELETE | GET без пароля; запис з паролем |
| european-super-cup | GET | Пароль |
| featured-matches | GET,POST,DELETE | Пароль |
| group-qualifiers | GET | Відкритий GET |
| interseason-publish | POST | Discord + чинні окремі перевірки |
| interseason-replace | POST,GET | Discord + чинні окремі перевірки |
| interseason-results | POST | Discord + чинні окремі перевірки |
| interseason-results-view | GET | Discord + чинні окремі перевірки |
| interseason-revert | POST | Discord + чинні окремі перевірки |
| match | GET,POST,PUT | GET без пароля; запис з паролем |
| match-close-unplayed | POST | Пароль |
| match-result-restore | POST | Пароль |
| match-result-revert | POST | Пароль |
| match-result-revert-preview | POST | Пароль |
| news | GET,POST,PUT,DELETE | Пароль |
| news-image | POST | Пароль |
| player-account-links | POST | Discord + чинні окремі перевірки |
| player-emblems | GET,POST,DELETE | Пароль |
| player-profile-requests | POST | Discord + чинні окремі перевірки |
| player-replacement | GET,POST | Пароль |
| player-replacement-preview | POST | Пароль |
| player-replacement-revert | POST | Пароль |
| player-result-submissions | POST | Discord + чинні окремі перевірки |
| playoff-qualifiers | GET | Відкритий GET |
| result | GET,POST | GET без пароля; запис з паролем |
| seed-season3-association-quarterfinals | POST | Пароль |
| seed-season3-association-ranks | POST | Пароль |
| single-leg-playoff | GET,POST | GET без пароля; запис з паролем |
| two-leg-series | GET,POST | GET без пароля; запис з паролем |
| weekly-featured-matches | GET,POST,DELETE | Пароль |

## Межі та наступний крок

13 GET без пароля. Публічні компоненти AssociationCupCalendar та AssociationCupPlayoffBracket використовують association-playoff, а календар також association-series. Не закривати їх без перенесення публічних читань. Інші GET потребують окремої класифікації полів, викликів і дозволів.
Зі старого result route прибрано приклад пароля в коментарі (не підтверджено, що він дійсний). Якщо колись використовувався, замінити через узгоджену процедуру; історія Git залишається.
Потрібні контрольована міграція адміністративних сторінок/API на Discord, перевірка фактичних налаштувань, обмеження запитів, no-store для приватних відповідей та перевірки реального входу.
Цей крок не є повною перевіркою авторизації кожної гілки або живим тестом доступу. Усі тести виконуються офлайн.

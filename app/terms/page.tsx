import type { Metadata } from "next";
import Link from "next/link";
import SiteHeader from "../../components/public/SiteHeader";
import SiteFooter from "../../components/public/SiteFooter";

export const metadata: Metadata = {
  title: "Умови користування Iron League",
  description: "Правила користування сайтом Iron League, особистим кабінетом та участі у змаганнях.",
  alternates: { canonical: "/terms" },
};

const sections = [
  {
    "id": "general",
    "title": "Загальні положення",
    "paragraphs": [
      "Iron League (ironleague.com.ua) — незалежна українська кіберспортивна платформа для організації аматорських турнірів з eFootball, ведення спортивної статистики та взаємодії учасників змагань.",
      "Iron League не є офіційним представником KONAMI, Discord, PlayStation, Xbox або Steam."
    ]
  },
  {
    "id": "use",
    "title": "Користування платформою",
    "paragraphs": [
      "Перегляд публічних сторінок, турнірних таблиць, результатів, статистики та новин доступний без авторизації.",
      "Для використання функцій особистого кабінету необхідно авторизуватися через Discord та прив’язати ігровий профіль відповідно до встановленого порядку.",
      "Реєстрація дозволяється особам від 13 років, які відповідають віковим вимогам Discord та застосовного законодавства. Особи віком до 18 років можуть користуватися платформою за згодою батьків або законних представників."
    ]
  },
  {
    "id": "account",
    "title": "Обліковий запис",
    "paragraphs": [
      "Користувач зобов’язаний використовувати власний обліковий запис Discord та надавати достовірну інформацію під час прив’язки або створення ігрового профілю.",
      "Заборонено видавати себе за іншого учасника, використовувати чужі облікові записи без дозволу або отримувати несанкціонований доступ до функцій платформи.",
      "Користувач повинен дбати про безпеку свого облікового запису Discord.",
      "Для оновлення дозволів Discord може знадобитися повторний вхід. Така процедура не потребує повторної прив’язки ігрового профілю та не передбачає видалення спортивної історії."
    ]
  },
  {
    "id": "competitions",
    "title": "Участь у змаганнях",
    "paragraphs": [
      "Порядок участі, формат проведення, правила визначення переможців та інші спортивні положення встановлюються регламентом відповідного змагання.",
      "Наявність особистого кабінету не гарантує автоматичного допуску до турнірів.",
      "Спортивні спори розглядаються адміністрацією відповідно до регламенту змагання та наявних підтверджень."
    ]
  },
  {
    "id": "results",
    "title": "Подання результатів",
    "paragraphs": [
      "Користувачі повинні подавати достовірні результати матчів та справжні матеріали, що їх підтверджують.",
      "Подані результати підлягають перевірці адміністрацією. Офіційними вважаються результати, внесені або затверджені уповноваженим адміністратором.",
      "Заборонено фальсифікувати результати, підробляти підтвердження або свідомо вводити адміністрацію в оману."
    ]
  },
  {
    "id": "materials",
    "title": "Матеріали користувачів",
    "paragraphs": [
      "Користувачі можуть завантажувати емблеми, зображення ігрових профілів, складів команд та підтвердження результатів у межах доступного функціоналу.",
      "Заборонено завантажувати матеріали, які:"
    ],
    "items": [
      "порушують законодавство або права інших осіб;",
      "містять образи, погрози чи дискримінаційний зміст;",
      "містять чужі конфіденційні або персональні дані без належної правової підстави;",
      "не відповідають призначенню відповідної функції сайту."
    ],
    "after": [
      "Завантажуючи матеріали, користувач дозволяє Iron League зберігати та відображати їх у межах функціоналу платформи та відповідно до політики конфіденційності."
    ]
  },
  {
    "id": "administration",
    "title": "Повноваження адміністрації",
    "paragraphs": [
      "Для забезпечення чесності змагань, безпеки та належної роботи платформи адміністрація може:"
    ],
    "items": [
      "перевіряти, затверджувати та відхиляти подані результати;",
      "виправляти помилкові результати та спортивні дані;",
      "видаляти матеріали, що порушують правила;",
      "обмежувати доступ до окремих функцій або облікового запису в разі порушень;",
      "застосовувати заходи, передбачені регламентами змагань."
    ],
    "after": [
      "Користувач може звернутися до адміністрації щодо перегляду відповідного рішення."
    ]
  },
  {
    "id": "deletion",
    "title": "Видалення облікового запису",
    "paragraphs": [
      "Користувачі можуть видалити свій обліковий запис через відповідну функцію особистого кабінету або звернутися до адміністрації.",
      "Видалення облікового запису не означає автоматичного припинення участі у змаганнях.",
      "Спортивні результати, досягнення, нагороди та інші історичні записи можуть зберігатися відповідно до політики конфіденційності та застосовного законодавства.",
      "Видалення облікового запису Iron League не призводить до видалення облікового запису Discord."
    ]
  },
  {
    "id": "availability",
    "title": "Доступність платформи",
    "paragraphs": [
      "Адміністрація докладає зусиль для забезпечення стабільної та безпечної роботи сайту.",
      "Окремі функції можуть бути тимчасово недоступними через технічні роботи, оновлення, збої мережі або сторонніх сервісів.",
      "У разі виявлення технічних помилок адміністрація може вживати необхідних заходів для відновлення коректної роботи платформи та цілісності спортивних даних.",
      "Заборонено навмисно перешкоджати роботі сайту, використовувати його вразливості для несанкціонованого доступу або пошкодження даних."
    ]
  },
  {
    "id": "final",
    "title": "Заключні положення",
    "paragraphs": [
      "Обробка персональних даних здійснюється відповідно до політики конфіденційності Iron League.",
      "Умови користування можуть оновлюватися у зв’язку з розвитком платформи, змінами законодавства або функціоналу сайту. Про суттєві зміни адміністрація повідомляє користувачів належним способом.",
      "Актуальна редакція умов доступна за адресою ironleague.com.ua/terms.",
      "З питань користування платформою можна звернутися до адміністрації через офіційний Telegram: @andrew_sm_ef."
    ],
    "links": [
      {
        "label": "Політика конфіденційності",
        "href": "/privacy"
      },
      {
        "label": "Telegram: @andrew_sm_ef",
        "href": "https://t.me/andrew_sm_ef"
      }
    ]
  }
];

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-il-background text-il-text">
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
        <Link href="/" className="inline-flex min-h-10 items-center text-sm font-semibold text-blue-300 hover:text-blue-200 focus-visible:outline-2 focus-visible:outline-offset-4">← На головну</Link>
        <header className="mt-3 rounded-2xl border border-il-border bg-il-surface p-5 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-widest text-il-gold">Iron League · Документи</p>
          <h1 className="mt-3 break-words text-2xl font-black leading-tight sm:text-4xl">Умови користування Iron League</h1>
          <p className="mt-3 text-sm leading-6 text-il-secondary">Редакція 1.1 · чинна з моменту публікації цієї редакції</p>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-200 sm:text-base">Загальні правила користування платформою, права та обов’язки учасників і повноваження адміністрації.</p>
        </header>
        <nav aria-label="Зміст умов користування" className="mt-4 rounded-2xl border border-il-border bg-il-surface p-5 sm:p-6">
          <h2 className="text-lg font-bold">Зміст</h2>
          <ol className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {sections.map((section, index) => (
              <li key={section.id}>
                <a href={`#${section.id}`} className="block rounded py-2 text-sm leading-5 text-blue-300 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">{index + 1}. {section.title}</a>
              </li>
            ))}
          </ol>
        </nav>
        <article className="mt-4 divide-y divide-white/10 rounded-2xl border border-il-border bg-il-surface px-5 sm:px-8">
          {sections.map((section, index) => (
            <section key={section.id} id={section.id} aria-labelledby={`${section.id}-heading`} className="scroll-mt-28 py-6 sm:py-8">
              <h2 id={`${section.id}-heading`} className="break-words text-lg font-black leading-snug sm:text-xl">{index + 1}. {section.title}</h2>
              <div className="mt-3 space-y-3 break-words text-sm leading-7 text-slate-200 sm:text-base">
                {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                {section.items && <ul className="list-disc space-y-2 pl-5">{section.items.map((item) => <li key={item}>{item}</li>)}</ul>}
                {section.after?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                {section.links && <ul className="space-y-2">{section.links.map((link) => <li key={link.href}><a href={link.href} className="text-blue-300 underline underline-offset-4 hover:text-blue-200 focus-visible:outline-2 focus-visible:outline-offset-2">{link.label}</a></li>)}</ul>}
              </div>
            </section>
          ))}
        </article>
      </main>
      <SiteFooter />
    </div>
  );
}

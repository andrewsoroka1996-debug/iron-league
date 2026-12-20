import PublicNavigationOverlay from "../../../components/public/PublicNavigationOverlay";
import PublicNavigationLink from "../../../components/public/PublicNavigationLink";
import PublicMatchEvidence from "../../../components/PublicMatchEvidence";
import { publicResultEvidenceEnabled, seasonalEvidenceCard } from "../../../lib/public-result-evidence.mjs";
import { players } from "../../../data/players";
import PlayerTableEmblem from "../../../components/PlayerTableEmblem";
import { getPlayerEmblemUrls } from "../../../lib/player-emblem-urls";

import { season1 } from "../../../data/seasons/season-1";
import { season2 } from "../../../data/seasons/season-2";
import { season3 } from "../../../data/seasons/season-3";
import { season4 } from "../../../data/seasons/season-4";

import { buildStandings } from "../../../lib/standings";
import { supabaseAdmin } from "../../../lib/supabase-admin";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/*
  ========================================
  TYPES
  ========================================
*/

type SeasonNumber = 1 | 2 | 3 | 4;

type PageProps = {
  searchParams: Promise<{
    season?: string;
  }>;
};

type DatabaseMatch = {
  id: string;

  round: number | null;

  home_id: string;
  away_id: string;

  home_goals: number | null;
  away_goals: number | null;

  status: string;
};

/*
  ========================================
  PLAYER NAME
  ========================================
*/

function getPlayerName(
  playerId: string
) {
  return (
    players.find(
      (player) =>
        player.id === playerId
    )?.nickname ?? playerId
  );
}

/*
  ========================================
  PLAYER ACCOUNT
  ========================================
*/

function getPlayerAccount(
  playerId: string
) {
  return (
    players.find(
      (player) =>
        player.id === playerId
    )?.account ?? null
  );
}

/*
  ========================================
  QUALIFIED PLAYERS

  Правило:

  Якщо гравець є у складі
  хоча б одного дивізіону
  відповідного сезону,
  він вважається таким,
  що пройшов кваліфікацію.

  Місце у кваліфікаційній
  таблиці на цей статус
  не впливає.
  ========================================
*/

function getQualifiedPlayerIds(
  season: SeasonNumber
): Set<string> {
  /*
    СЕЗОН 1
    Було 3 дивізіони
  */

  if (season === 1) {
    return new Set<string>([
      ...season1.division1.players,
      ...season1.division2.players,
      ...season1.division3.players,
    ]);
  }

  /*
    СЕЗОН 2
  */

  if (season === 2) {
    return new Set<string>([
      ...season2.division1.players,
      ...season2.division2.players,
      ...season2.division3.players,
      ...season2.division4.players,
    ]);
  }

  /*
    СЕЗОН 3
  */

  if (season === 3) {
    return new Set<string>([
      ...season3.division1.players,
      ...season3.division2.players,
      ...season3.division3.players,
      ...season3.division4.players,
    ]);
  }

  /*
    СЕЗОН 4
  */

  return new Set<string>([
    ...season4.division1.players,
    ...season4.division2.players,
    ...season4.division3.players,
    ...season4.division4.players,
  ]);
}

/*
  ========================================
  QUALIFICATION PAGE
  ========================================
*/

export default async function QualificationPage({
  searchParams,
}: PageProps) {
  /*
    ========================================
    SEASON
    ========================================
  */

  const params = await searchParams;
  const emblemUrls = await getPlayerEmblemUrls();

  const requestedSeason =
    Number(params.season);

  const season: SeasonNumber =
    requestedSeason >= 1 &&
    requestedSeason <= 4
      ? (requestedSeason as SeasonNumber)
      : 1;

  /*
    ========================================
    QUALIFIED PLAYER IDS
    ========================================
  */

  const qualifiedPlayerIds =
    getQualifiedPlayerIds(
      season
    );

  /*
    ========================================
    MATCHES
    ========================================
  */

  const {
    data,
    error,
  } = await supabaseAdmin
    .from("matches")
    .select(
      `
        id,
        round,
        home_id,
        away_id,
        home_goals,
        away_goals,
        status
      `
    )
    .eq(
      "season",
      season
    )
    .eq(
      "competition",
      "qualification"
    )
    .order(
      "round",
      {
        ascending: true,
        nullsFirst: false,
      }
    );

  if (error) {
    throw new Error(
      `Qualification loading error: ${error.message}`
    );
  }

  const databaseMatches =
    (data ?? []) as DatabaseMatch[];

  /*
    ========================================
    PARTICIPANTS
    ========================================

    Список учасників кваліфікації
    беремо безпосередньо з матчів.
  */

  const participantIds =
    Array.from(
      new Set(
        databaseMatches.flatMap(
          (match) => [
            match.home_id,
            match.away_id,
          ]
        )
      )
    );

  /*
    ========================================
    STANDINGS
    ========================================
  */

  const standings =
    buildStandings({
      participantIds,

      matches:
        databaseMatches.map(
          (match) => ({
            home_id:
              match.home_id,

            away_id:
              match.away_id,

            home_goals:
              match.home_goals,

            away_goals:
              match.away_goals,

            status:
              match.status,
          })
        ),

      format:
        "division-qualification",
    });

  /*
    ========================================
    PLAYER DATA
    ========================================
  */

  const table =
    standings
      .map(
        (row) => {
          const player =
            players.find(
              (player) =>
                player.id ===
                row.playerId
            );

          if (!player) {
            return null;
          }

          return {
            ...row,
            player,
          };
        }
      )
      .filter(
        (
          row
        ): row is NonNullable<
          typeof row
        > =>
          row !== null
      );

  /*
    ========================================
    MATCH SUMMARY
    ========================================
  */

  const playedMatches =
    databaseMatches.filter(
      (match) =>
        match.status ===
          "finished" &&
        match.home_goals !==
          null &&
        match.away_goals !==
          null
    ).length;

  const scheduledMatches =
    databaseMatches.filter(
      (match) =>
        match.status !==
          "finished" ||
        match.home_goals ===
          null ||
        match.away_goals ===
          null
    ).length;

  /*
    ========================================
    QUALIFIED COUNT

    Рахуємо лише учасників
    цієї кваліфікації, які
    реально потрапили у дивізіони.
    ========================================
  */

  const qualifiedCount =
    table.filter(
      (row) =>
        qualifiedPlayerIds.has(
          row.playerId
        )
    ).length;

  /*
    ========================================
    ROUNDS
    ========================================
  */

  const roundsMap =
    new Map<
      number,
      DatabaseMatch[]
    >();

  for (
    const match of databaseMatches
  ) {
    if (
      match.round === null
    ) {
      continue;
    }

    const currentMatches =
      roundsMap.get(
        match.round
      ) ?? [];

    currentMatches.push(
      match
    );

    roundsMap.set(
      match.round,
      currentMatches
    );
  }

  const rounds =
    Array.from(
      roundsMap.entries()
    ).sort(
      (
        [roundA],
        [roundB]
      ) =>
        roundA - roundB
    );

  /*
    ========================================
    PAGE
    ========================================
  */

  return (
    <main className="min-h-screen bg-[#030711] text-white">
      {/* HEADER */}

      <header className="sticky top-0 z-50 border-b border-white/10 bg-[#030711]/95 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4">
          <PublicNavigationLink prefetch={false}
            href="/"
            className="flex min-w-0 items-center gap-3 sm:gap-4"
          >
            <img
              src="/iron-league-logo.jpg"
              alt="Iron League"
              className="h-10 w-auto shrink-0 object-contain sm:h-14"
            />

            <div>
              <div className="text-sm font-black tracking-[0.14em] sm:text-base sm:tracking-[0.18em]">
                IRON LEAGUE
              </div>

              <div className="text-xs text-white/40">
                Кваліфікація
              </div>
            </div>
          </PublicNavigationLink>

          <nav className="hidden items-center gap-7 text-sm font-semibold text-white/60 lg:flex">
            <PublicNavigationLink prefetch={false}
              href="/"
              className="transition hover:text-white"
            >
              Головна
            </PublicNavigationLink>

            <PublicNavigationLink prefetch={false}
              href="/matches"
              className="transition hover:text-white"
            >
              Матчі
            </PublicNavigationLink>

            <PublicNavigationLink prefetch={false}
              href="/divisions"
              className="transition hover:text-white"
            >
              Дивізіони
            </PublicNavigationLink>

            <PublicNavigationLink prefetch={false}
              href="/#tournaments"
              className="text-white"
            >
              Турніри
            </PublicNavigationLink>

            <PublicNavigationLink prefetch={false}
              href="/players"
              className="transition hover:text-white"
            >
              Гравці
            </PublicNavigationLink>

            <PublicNavigationLink prefetch={false}
              href="/history"
              className="transition hover:text-white"
            >
              Історія
            </PublicNavigationLink>
          </nav>

          {/* Mobile navigation; no JavaScript required. */}
          <details className="relative shrink-0 lg:hidden">
            <summary
              aria-label="Відкрити меню сайту"
              className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-xl text-white/80 [&::-webkit-details-marker]:hidden"
            >
              ☰
            </summary>
            <nav className="absolute right-0 top-full z-50 mt-3 flex w-48 flex-col rounded-xl border border-white/15 bg-[#0b1220] p-2 text-sm font-semibold shadow-2xl">
              {[
                { href: "/", label: "Головна" },
                { href: "/matches", label: "Матчі" },
                { href: "/divisions", label: "Дивізіони" },
                { href: "/#tournaments", label: "Турніри" },
                { href: "/players", label: "Гравці" },
                { href: "/history", label: "Історія" },
              ].map(({ href, label }) => (
                <PublicNavigationLink prefetch={false}
                  key={href}
                  href={href}
                  className="rounded-lg px-3 py-2.5 text-white/75 transition hover:bg-white/10 hover:text-white"
                >
                  {label}
                </PublicNavigationLink>
              ))}
            </nav>
          </details>
        </div>
      </header>
      <PublicNavigationOverlay />

      {/* HERO */}

      <section className="border-b border-white/10">
        <div className="mx-auto max-w-7xl px-4 py-9 sm:px-6 sm:py-14">
          <div className="text-xs font-bold uppercase tracking-[0.3em] text-blue-400">
            Iron League
          </div>

          <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl md:text-6xl">
            Кваліфікація
          </h1>

          <p className="mt-3 max-w-3xl text-sm text-white/50 sm:mt-4 sm:text-base">
            Кваліфікаційний етап
            Iron League.
          </p>

          {/* SEASON SELECTOR */}

          <div className="mt-6 grid grid-cols-4 gap-2 sm:mt-8 sm:flex sm:flex-wrap sm:gap-3">
            {(
              [
                1,
                2,
                3,
                4,
              ] as SeasonNumber[]
            ).map(
              (
                seasonNumber
              ) => (
                <PublicNavigationLink prefetch={false}
                  key={
                    seasonNumber
                  }
                  href={`/tournaments/qualification?season=${seasonNumber}`}
                  className={`
                    flex
                    min-w-0
                    items-center
                    justify-center
                    whitespace-nowrap
                    rounded-xl
                    border
                    px-1
                    py-3
                    text-center
                    text-[11px]
                    font-bold
                    transition
                    sm:px-5
                    sm:text-sm

                    ${
                      season ===
                      seasonNumber
                        ? "border-blue-400/40 bg-blue-500/15 text-blue-300"
                        : "border-white/10 bg-white/[0.03] text-white/50 hover:border-white/20 hover:text-white"
                    }
                  `}
                >
                  Сезон{" "}
                  {
                    seasonNumber
                  }
                </PublicNavigationLink>
              )
            )}
          </div>

          {/* SUMMARY */}

          <div className="mt-6 grid grid-cols-2 gap-2 sm:mt-8 sm:gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:p-5">
              <div className="text-[10px] uppercase leading-tight tracking-wide text-white/40 sm:text-xs sm:tracking-wider">
                Учасники
              </div>

              <div className="mt-2 text-2xl font-black sm:text-3xl">
                {
                  table.length
                }
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:p-5">
              <div className="text-[10px] uppercase leading-tight tracking-wide text-white/40 sm:text-xs sm:tracking-wider">
                Зіграно матчів
              </div>

              <div className="mt-2 text-2xl font-black sm:text-3xl">
                {
                  playedMatches
                }
              </div>

              {scheduledMatches >
                0 && (
                <div className="mt-1 text-[10px] leading-tight text-white/30 sm:text-xs">
                  Ще{" "}
                  {
                    scheduledMatches
                  }{" "}
                  без результату
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:p-5">
              <div className="text-[10px] uppercase leading-tight tracking-wide text-white/40 sm:text-xs sm:tracking-wider">
                Тури
              </div>

              <div className="mt-2 text-2xl font-black sm:text-3xl">
                {
                  rounds.length
                }
              </div>
            </div>

            <div className="rounded-2xl border border-green-400/20 bg-green-400/[0.05] p-3 sm:p-5">
              <div className="text-[10px] uppercase leading-tight tracking-wide text-green-300/60 sm:text-xs sm:tracking-wider">
                Пройшли
                кваліфікацію
              </div>

              <div className="mt-2 text-2xl font-black text-green-300 sm:text-3xl">
                {
                  qualifiedCount
                }
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* EMPTY SEASON */}

      {databaseMatches.length ===
        0 && (
        <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-16">
          <div className="rounded-2xl border border-white/10 bg-white/[0.025] p-5 sm:p-8">
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-blue-400 sm:text-xs sm:tracking-[0.25em]">
              Сезон{" "}
              {season}
            </div>

            <h2 className="mt-3 text-2xl font-black">
              Дані
              кваліфікації ще
              не додані
            </h2>

            <p className="mt-3 text-white/40">
              Після імпорту
              матчів таблиця та
              календар
              з&apos;являться
              автоматично.
            </p>
          </div>
        </section>
      )}

      {/* STANDINGS */}

      {databaseMatches.length >
        0 && (
        <>
          <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="text-xs font-bold uppercase tracking-[0.25em] text-white/35">
                  Сезон{" "}
                  {season}
                </div>

                <h2 className="mt-2 text-xl font-black sm:text-2xl">
                  Турнірна
                  таблиця
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] sm:text-xs">
                <span className="flex items-center gap-2 text-white/50">
                  <span className="h-2.5 w-2.5 rounded-full bg-green-400" />

                  Пройшов
                </span>

                <span className="flex items-center gap-2 text-white/50">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-400" />

                  Не пройшов
                </span>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025]">
              {/* MOBILE: tap a row to reveal full player statistics. */}
              <div className="lg:hidden">
                <div className="grid grid-cols-[34px_minmax(0,1fr)_26px_36px_20px] items-center gap-1 border-b border-white/10 bg-white/[0.03] px-2 py-3 text-[10px] font-bold uppercase tracking-wide text-white/40">
                  <span className="text-center">#</span>
                  <span>Гравець</span>
                  <span className="text-center">І</span>
                  <span className="text-center">О</span>
                  <span className="text-center">Ст.</span>
                </div>

                {table.map((row, index) => {
                  const qualified = qualifiedPlayerIds.has(row.playerId);
                  const goalDifference = row.goalDifference;

                  const extraStats = [
                    { label: "Перемоги", value: row.wins },
                    { label: "Нічиї", value: row.draws },
                    { label: "Поразки", value: row.losses },
                    { label: "Забиті", value: row.goalsFor },
                    { label: "Пропущені", value: row.goalsAgainst },
                    {
                      label: "Різниця",
                      value: goalDifference > 0 ? `+${goalDifference}` : `${goalDifference}`,
                    },
                  ];

                  return (
                    <details
                      key={row.playerId}
                      className={`group border-b border-white/[0.06] last:border-b-0 ${
                        qualified ? "bg-green-400/[0.015]" : "bg-red-400/[0.015]"
                      }`}
                    >
                      <summary className="grid cursor-pointer list-none grid-cols-[34px_minmax(0,1fr)_26px_36px_20px] items-center gap-1 px-2 py-3 transition hover:bg-white/[0.035] [&::-webkit-details-marker]:hidden">
                        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/[0.05] text-xs font-black text-white/75">
                          {index + 1}
                        </span>
                        <span className="min-w-0">
                          <span className="flex min-w-0 items-center gap-1">
                            <PlayerTableEmblem src={emblemUrls[row.playerId]} />
                            <span className="block min-w-0 flex-1 truncate text-xs font-bold">
                              {row.player.nickname}
                            </span>
                            <span aria-hidden="true" className="shrink-0 text-[10px] text-blue-300/70 transition group-open:rotate-180">
                              ▾
                            </span>
                          </span>
                          {row.player.account && (
                            <span className="mt-1 block truncate text-[10px] text-white/30">
                              @{row.player.account}
                            </span>
                          )}
                        </span>
                        <span className="text-center text-xs text-white/60">
                          {row.played}
                        </span>
                        <span className="text-center text-sm font-black">
                          {row.points}
                        </span>
                        <span
                          role="img"
                          aria-label={qualified ? "Пройшов" : "Не пройшов"}
                          className={`mx-auto h-2.5 w-2.5 rounded-full ${
                            qualified ? "bg-green-400" : "bg-red-400"
                          }`}
                        />
                      </summary>

                      <div className="border-t border-white/[0.06] bg-black/20 px-3 py-3">
                        <div className="grid grid-cols-3 gap-2">
                          {extraStats.map((stat) => (
                            <div
                              key={stat.label}
                              className="rounded-lg border border-white/[0.07] bg-white/[0.025] px-2 py-2 text-center"
                            >
                              <div className="text-[10px] leading-tight text-white/40">
                                {stat.label}
                              </div>
                              <div className={`mt-1 text-sm font-black ${
                                stat.label === "Різниця"
                                  ? goalDifference > 0
                                    ? "text-green-400"
                                    : goalDifference < 0
                                      ? "text-red-400"
                                      : "text-white"
                                  : "text-white"
                              }`}>
                                {stat.value}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className={qualified ? "text-green-300" : "text-red-300"}>
                            {qualified ? "Пройшов кваліфікацію" : "Не пройшов кваліфікацію"}
                          </span>
                          <PublicNavigationLink prefetch={false}
                            href={`/players/${row.player.id}?season=${season}`}
                            className="font-semibold text-blue-300 transition hover:text-blue-200"
                          >
                            Профіль гравця →
                          </PublicNavigationLink>
                        </div>
                      </div>
                    </details>
                  );
                })}
              </div>

              {/* DESKTOP: keep the complete standings with all columns. */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full table-fixed border-collapse lg:min-w-[900px] lg:table-auto">
                  <thead className="border-b border-white/10 bg-white/[0.03]">
                    <tr className="text-[10px] uppercase tracking-wide text-white/40 lg:text-xs lg:tracking-wider">
                      <th className="w-10 pl-1 pr-0 py-3 text-center sm:pl-2 sm:pr-1 lg:w-auto lg:pl-2 lg:pr-1 lg:py-4">
                        #
                      </th>

                      <th className="min-w-0 pl-0 pr-1 py-3 text-left sm:pl-1 sm:pr-2 lg:pl-2 lg:pr-5 lg:py-4">
                        Гравець
                      </th>

                      <th className="w-7 px-1 py-3 text-center lg:w-auto lg:px-4 lg:py-4">
                        І
                      </th>

                      <th className="hidden px-4 py-4 text-center lg:table-cell">
                        В
                      </th>

                      <th className="hidden px-4 py-4 text-center lg:table-cell">
                        Н
                      </th>

                      <th className="hidden px-4 py-4 text-center lg:table-cell">
                        П
                      </th>

                      <th className="hidden px-4 py-4 text-center lg:table-cell">
                        ЗМ
                      </th>

                      <th className="hidden px-4 py-4 text-center lg:table-cell">
                        ПМ
                      </th>

                      <th className="hidden px-4 py-4 text-center lg:table-cell">
                        РМ
                      </th>

                      <th className="w-9 px-1 py-3 text-center lg:w-auto lg:px-5 lg:py-4">
                        О
                      </th>

                      <th className="w-10 px-1 py-3 text-center lg:w-auto lg:px-5 lg:py-4">
                        <span className="lg:hidden">Ст.</span>
                        <span className="hidden lg:inline">Статус</span>
                      </th>
                    </tr>
                  </thead>

                  <tbody>
                    {table.map(
                      (
                        row,
                        index
                      ) => {
                        const position =
                          index +
                          1;

                        /*
                          Статус НЕ залежить
                          від position.

                          Перевіряємо лише
                          фактичний склад
                          дивізіонів сезону.
                        */

                        const qualified =
                          qualifiedPlayerIds.has(
                            row.playerId
                          );

                        return (
                          <tr
                            key={
                              row.playerId
                            }
                            className={`
                              border-b
                              border-white/[0.06]
                              transition
                              hover:bg-white/[0.035]

                              ${
                                qualified
                                  ? "bg-green-400/[0.015]"
                                  : "bg-red-400/[0.015]"
                              }
                            `}
                          >
                            {/* POSITION */}

                            <td className="pl-1 pr-0 py-3 text-center sm:pl-2 sm:pr-1 lg:pl-2 lg:pr-1 lg:py-4">
                              <div className="mx-auto flex h-7 w-7 items-center justify-center rounded-lg bg-white/[0.04] text-xs font-black text-white/70 lg:h-8 lg:w-8 lg:text-sm">
                                {
                                  position
                                }
                              </div>
                            </td>

                            {/* PLAYER */}

                            <td className="min-w-0 pl-0 pr-1 py-3 sm:pl-1 sm:pr-2 lg:pl-2 lg:pr-5 lg:py-4">
                              <PublicNavigationLink prefetch={false}
                                href={`/players/${row.player.id}?season=${season}`}
                                title={row.player.nickname}
                                className="group block min-w-0"
                              >
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <PlayerTableEmblem src={emblemUrls[row.playerId]} />
                                  <span className="min-w-0 truncate text-xs font-bold transition group-hover:text-blue-300 sm:text-sm lg:text-base">
                                    {row.player.nickname}
                                  </span>
                                </div>

                                {row
                                  .player
                                  .account && (
                                  <div className="mt-1 truncate text-[10px] text-white/30 lg:text-xs">
                                    @
                                    {
                                      row
                                        .player
                                        .account
                                    }
                                  </div>
                                )}
                              </PublicNavigationLink>
                            </td>

                            {/* PLAYED */}

                            <td className="px-1 py-3 text-center text-xs text-white/60 lg:px-4 lg:py-4 lg:text-base">
                              {
                                row.played
                              }
                            </td>

                            {/* WINS */}

                            <td className="hidden px-4 py-4 text-center text-white/60 lg:table-cell">
                              {
                                row.wins
                              }
                            </td>

                            {/* DRAWS */}

                            <td className="hidden px-4 py-4 text-center text-white/60 lg:table-cell">
                              {
                                row.draws
                              }
                            </td>

                            {/* LOSSES */}

                            <td className="hidden px-4 py-4 text-center text-white/60 lg:table-cell">
                              {
                                row.losses
                              }
                            </td>

                            {/* GF */}

                            <td className="hidden px-4 py-4 text-center text-white/60 lg:table-cell">
                              {
                                row.goalsFor
                              }
                            </td>

                            {/* GA */}

                            <td className="hidden px-4 py-4 text-center text-white/60 lg:table-cell">
                              {
                                row.goalsAgainst
                              }
                            </td>

                            {/* GD */}

                            <td
                              className={`
                                hidden
                                px-4
                                py-4
                                text-center
                                font-semibold
                                lg:table-cell

                                ${
                                  row.goalDifference >
                                  0
                                    ? "text-green-400"
                                    : row.goalDifference <
                                        0
                                      ? "text-red-400"
                                      : "text-white/50"
                                }
                              `}
                            >
                              {row.goalDifference >
                              0
                                ? `+${row.goalDifference}`
                                : row.goalDifference}
                            </td>

                            {/* POINTS */}

                            <td className="px-1 py-3 text-center text-sm font-black lg:px-5 lg:py-4 lg:text-lg">
                              {
                                row.points
                              }
                            </td>

                            {/* STATUS */}

                            <td className="px-1 py-3 text-center lg:px-5 lg:py-4">
                              <span
                                title={qualified ? "Пройшов" : "Не пройшов"}
                                role="img"
                                aria-label={qualified ? "Пройшов" : "Не пройшов"}
                                className={`inline-block h-2.5 w-2.5 rounded-full lg:hidden ${
                                  qualified ? "bg-green-400" : "bg-red-400"
                                }`}
                              />
                              <span
                                className={`
                                  hidden
                                  lg:inline-flex
                                  rounded-full
                                  px-3
                                  py-1
                                  text-[10px]
                                  font-black
                                  uppercase
                                  tracking-wider

                                  ${
                                    qualified
                                      ? "bg-green-400/10 text-green-300 ring-1 ring-green-400/20"
                                      : "bg-red-400/10 text-red-300 ring-1 ring-red-400/20"
                                  }
                                `}
                              >
                                {qualified
                                  ? "Пройшов"
                                  : "Не пройшов"}
                              </span>
                            </td>
                          </tr>
                        );
                      }
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* TABLE LEGEND */}

            <div className="mt-6 hidden flex-wrap gap-x-6 gap-y-3 text-xs text-white/35 lg:flex">
              <span>
                <b className="text-white/60">
                  І
                </b>{" "}
                — ігри
              </span>

              <span>
                <b className="text-white/60">
                  В
                </b>{" "}
                — перемоги
              </span>

              <span>
                <b className="text-white/60">
                  Н
                </b>{" "}
                — нічиї
              </span>

              <span>
                <b className="text-white/60">
                  П
                </b>{" "}
                — поразки
              </span>

              <span>
                <b className="text-white/60">
                  ЗМ
                </b>{" "}
                — забиті
                м&apos;ячі
              </span>

              <span>
                <b className="text-white/60">
                  ПМ
                </b>{" "}
                — пропущені
                м&apos;ячі
              </span>

              <span>
                <b className="text-white/60">
                  РМ
                </b>{" "}
                — різниця
                м&apos;ячів
              </span>

              <span>
                <b className="text-white/60">
                  О
                </b>{" "}
                — очки
              </span>
            </div>

            <p className="mt-3 text-[11px] text-white/40 lg:hidden">
              Натисни на рядок гравця, щоб переглянути перемоги, нічиї, поразки та статистику голів.
            </p>

            {/* QUALIFICATION RULE */}

            <div className="mt-5 rounded-xl border border-blue-400/15 bg-blue-500/[0.04] px-4 py-3 text-xs leading-5 text-white/45 sm:mt-6 sm:px-5 sm:py-4 sm:text-sm sm:leading-6">
              Статус проходження
              визначається за
              фактичним складом
              дивізіонів відповідного
              сезону. Якщо гравець
              увійшов до складу хоча
              б одного дивізіону,
              він позначається як
              «Пройшов» незалежно
              від місця у
              кваліфікаційній
              таблиці.
            </div>
          </section>

          {/* MATCHES */}

          <section className="border-t border-white/10">
            <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
              <div className="mb-6 sm:mb-8">
                <div className="text-xs font-bold uppercase tracking-[0.25em] text-white/35">
                  Сезон{" "}
                  {season}
                </div>

                <h2 className="mt-2 text-2xl font-black sm:text-3xl">
                  Матчі
                  кваліфікації
                </h2>
              </div>

              <div className="space-y-3 sm:space-y-4">
                {rounds.map(
                  ([
                    round,
                    matches,
                  ]) => (
                    <details
                      key={
                        round
                      }
                      open={
                        round ===
                        1
                      }
                      className="group overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025]"
                    >
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 transition hover:bg-white/[0.035] sm:px-6 sm:py-5">
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-blue-400 sm:text-xs sm:tracking-[0.25em]">
                            Кваліфікація
                          </div>

                          <div className="mt-1 text-lg font-black sm:text-xl">
                            Тур{" "}
                            {
                              round
                            }
                          </div>
                        </div>

                        <div className="flex items-center gap-3 sm:gap-5">
                          <div className="whitespace-nowrap text-xs text-white/40 sm:text-sm">
                            {
                              matches.length
                            }{" "}
                            матчів
                          </div>

                          <div className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] text-lg text-white/50 transition group-open:rotate-180">
                            ↓
                          </div>
                        </div>
                      </summary>

                      <div className="border-t border-white/10 p-3 sm:p-4 md:p-6">
                        <div className="grid gap-2 sm:gap-3 lg:grid-cols-2">
                          {matches.map(
                            (
                              match
                            ) => {
                              const isFinished =
                                match.status ===
                                  "finished" &&
                                match.home_goals !==
                                  null &&
                                match.away_goals !==
                                  null;
                              const proofCard=publicResultEvidenceEnabled(process.env)?seasonalEvidenceCard(season,{...match,participant_type:"player",competition:"season-qualification"}):null;

                              return (
                                <div
                                  key={
                                    match.id
                                  }
                                  className="rounded-xl border border-white/[0.08] bg-black/20 px-3 py-3 transition hover:border-white/15 hover:bg-white/[0.025] sm:px-4 sm:py-4"
                                >
                                  {/* On phones, give each full player name its own line. */}
                                  <div className="space-y-2 sm:hidden">
                                    <div className="flex items-start gap-3">
                                      <div className="min-w-0 flex-1">
                                        <PublicNavigationLink prefetch={false}
                                          href={`/players/${match.home_id}?season=${season}`}
                                          className="block break-words text-sm font-bold leading-snug transition hover:text-blue-300 [overflow-wrap:anywhere]"
                                        >
                                          {getPlayerName(match.home_id)}
                                        </PublicNavigationLink>
                                        {getPlayerAccount(match.home_id) && (
                                          <div className="mt-1 truncate text-[10px] text-white/30">
                                            @{getPlayerAccount(match.home_id)}
                                          </div>
                                        )}
                                      </div>
                                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-base font-black">
                                        {isFinished ? match.home_goals : "—"}
                                      </span>
                                    </div>
                                    <div className="border-t border-white/[0.06]" />
                                    <div className="flex items-start gap-3">
                                      <div className="min-w-0 flex-1">
                                        <PublicNavigationLink prefetch={false}
                                          href={`/players/${match.away_id}?season=${season}`}
                                          className="block break-words text-sm font-bold leading-snug transition hover:text-blue-300 [overflow-wrap:anywhere]"
                                        >
                                          {getPlayerName(match.away_id)}
                                        </PublicNavigationLink>
                                        {getPlayerAccount(match.away_id) && (
                                          <div className="mt-1 truncate text-[10px] text-white/30">
                                            @{getPlayerAccount(match.away_id)}
                                          </div>
                                        )}
                                      </div>
                                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-base font-black">
                                        {isFinished ? match.away_goals : "—"}
                                      </span>
                                    </div>
                                  </div>

                                  {/* On larger screens, keep the familiar three-column view. */}
                                  <div className="hidden grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:grid">
                                    {/* HOME */}

                                    <div className="min-w-0 text-right">
                                      <PublicNavigationLink prefetch={false}
                                        href={`/players/${match.home_id}?season=${season}`}
                                        className="block min-w-0 break-words text-sm font-bold leading-snug transition hover:text-blue-300 [overflow-wrap:anywhere] lg:text-base"
                                      >
                                        {getPlayerName(
                                          match.home_id
                                        )}
                                      </PublicNavigationLink>

                                      {getPlayerAccount(
                                        match.home_id
                                      ) && (
                                        <div className="mt-1 truncate text-[10px] text-white/25">
                                          @
                                          {getPlayerAccount(
                                            match.home_id
                                          )}
                                        </div>
                                      )}
                                    </div>

                                    {/* SCORE */}

                                    <div className="min-w-[78px] text-center">
                                      {isFinished ? (
                                        <div className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-lg font-black">
                                          {
                                            match.home_goals
                                          }

                                          <span className="mx-2 text-white/25">
                                            :
                                          </span>

                                          {
                                            match.away_goals
                                          }
                                        </div>
                                      ) : (
                                        <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-bold uppercase tracking-wider text-white/30">
                                          VS
                                        </div>
                                      )}
                                    </div>

                                    {/* AWAY */}

                                    <div className="min-w-0">
                                      <PublicNavigationLink prefetch={false}
                                        href={`/players/${match.away_id}?season=${season}`}
                                        className="block min-w-0 break-words text-sm font-bold leading-snug transition hover:text-blue-300 [overflow-wrap:anywhere] lg:text-base"
                                      >
                                        {getPlayerName(
                                          match.away_id
                                        )}
                                      </PublicNavigationLink>

                                      {getPlayerAccount(
                                        match.away_id
                                      ) && (
                                        <div className="mt-1 truncate text-[10px] text-white/25">
                                          @
                                          {getPlayerAccount(
                                            match.away_id
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  {proofCard&&<PublicMatchEvidence card={proofCard} nameA={getPlayerName(match.home_id)} nameB={getPlayerName(match.away_id)}><span className="mt-2 block text-xs font-semibold text-blue-300">Деталі матчу</span></PublicMatchEvidence>}
                                </div>
                              );
                            }
                          )}
                        </div>
                      </div>
                    </details>
                  )
                )}
              </div>
            </div>
          </section>
        </>
      )}
    </main>
  );
}
"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { players } from "../../data/players";
import WeeklyMatchesAdmin from "../../components/admin/WeeklyMatchesAdmin";
import ResultRestoreButton from "./ResultRestoreButton";
import UnplayedMatchActions from "./UnplayedMatchActions";

import { season1 } from "../../data/seasons/season-1";
import { season2 } from "../../data/seasons/season-2";
import { season3 } from "../../data/seasons/season-3";
import { season4 } from "../../data/seasons/season-4";

type SeasonNumber = 1 | 2 | 3 | 4;
type DivisionNumber = 1 | 2 | 3 | 4;

type AdminTab =
  | "results"
  | "calendar"
  | "featured";

type CalendarMatch = {
  id: string;

  season: number;

  division: number | null;

  round: number | null;

  home_id: string;
  away_id: string;

  home_goals: number | null;
  away_goals: number | null;

  status: string;
};

type FeaturedAvailableMatch = {
  id: string;

  season: number;

  competition: string;

  division: number | null;

  stage: string | null;

  group_name: string | null;

  round: number | null;

  leg: number | null;

  participant_type: string;

  home_id: string;
  away_id: string;

  home_goals: number | null;
  away_goals: number | null;

  status: string;

  played_at: string | null;
};

type FeaturedAssignment = {
  id: string;

  match_id: string;

  feature_date: string;

  position: number;

  created_at: string;
};

/*
  ========================================
  ПОТОЧНА ЛОКАЛЬНА ДАТА
  ========================================
*/

function getTodayValue() {
  const now =
    new Date();

  const year =
    now.getFullYear();

  const month =
    String(
      now.getMonth() + 1
    ).padStart(
      2,
      "0"
    );

  const day =
    String(
      now.getDate()
    ).padStart(
      2,
      "0"
    );

  return `${year}-${month}-${day}`;
}


type SeasonResultPickerProps = {
  matches: CalendarMatch[];
  rounds: number[];
  round: number;
  matchId: string;
  search: string;
  disabled: boolean;
  getNickname: (id: string) => string;
  onSearch: (value: string) => void;
  onRound: (value: number) => void;
  onMatch: (match: CalendarMatch) => void;
  onClearMatch: () => void;
};

function SeasonResultPicker({ matches, rounds, round, matchId, search, disabled, getNickname, onSearch, onRound, onMatch, onClearMatch }: SeasonResultPickerProps) {
  const query = search.trim().toLowerCase();
  const options = matches.filter(match => match.round !== null && (query
    ? [getNickname(match.home_id), getNickname(match.away_id), match.home_id, match.away_id].some(value => value.toLowerCase().includes(query))
    : match.round === round));
  const selected = matches.find(match => match.id === matchId && match.round === round);
  if (selected && !options.some(match => match.id === selected.id)) options.push(selected);
  const label = (match: CalendarMatch) => match.status === "finished" ? `${match.home_goals} : ${match.away_goals}` : match.status === "closed_unplayed" ? "Без результату" : match.status === "scheduled" ? "Не зіграно" : "Інший статус";
  const field = "mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-white/10 bg-[#030711] px-3 py-2 text-sm disabled:opacity-50";
  return (
    <div className="space-y-3">
      <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="min-w-0">
          <label htmlFor="season-result-round" className="text-sm font-bold text-white/70">Тур</label>
          <select id="season-result-round" value={round} disabled={disabled} onChange={event => onRound(Number(event.target.value))} className={field}>
            {rounds.map(number => <option key={number} value={number}>Тур {number}</option>)}
          </select>
        </div>
        <div className="min-w-0">
          <label htmlFor="season-result-search" className="text-sm font-bold text-white/70">Пошук у дивізіоні (усі тури)</label>
          <input id="season-result-search" type="search" autoComplete="off" placeholder="Нік або ID гравця" value={search} disabled={disabled} onChange={event => onSearch(event.target.value)} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} className={field} />
        </div>
      </div>
      <div className="min-w-0">
        <label htmlFor="season-result-match" className="text-sm font-bold text-white/70">Матч</label>
        <select id="season-result-match" value={selected ? matchId : ""} disabled={disabled || options.length === 0} onChange={event => {
          const match = options.find(item => item.id === event.target.value);
          if (match) onMatch(match); else onClearMatch();
        }} className={field}>
          <option value="">Оберіть матч</option>
          {options.map(match => <option key={match.id} value={match.id}>{query ? `Тур ${match.round} · ` : ""}{getNickname(match.home_id)} — {getNickname(match.away_id)} · {label(match)}</option>)}
        </select>
        <p className="mt-2 text-xs text-white/50" aria-live="polite">{options.length === 0 ? "Матчів не знайдено" : `Матчів у списку: ${options.length}`}{query ? " · Пошук по всіх турах" : " · Обраний тур"}</p>
      </div>
    </div>
  );
}

export default function AdminPage() {
  /*
    ========================================
    ОСНОВНІ НАЛАШТУВАННЯ
    ========================================
  */

  const [
    tab,
    setTab,
  ] =
    useState<AdminTab>(
      "results"
    );

  const [
    password,
    setPassword,
  ] =
    useState("");

  const [
    season,
    setSeason,
  ] =
    useState<SeasonNumber>(
      3
    );

  const [
    division,
    setDivision,
  ] =
    useState<DivisionNumber>(
      1
    );

  /*
    ========================================
    КАЛЕНДАР / РЕЗУЛЬТАТИ
    ========================================
  */

  const [
    calendarMatches,
    setCalendarMatches,
  ] =
    useState<
      CalendarMatch[]
    >([]);

  const [
    calendarLoading,
    setCalendarLoading,
  ] =
    useState(true);

  const [
    round,
    setRound,
  ] =
    useState(1);

  const [
    matchId,
    setMatchId,
  ] =
    useState("");

  const [matchSearch, setMatchSearch] = useState("");
  const calendarRequest = useRef(0);
  const calendarScope = useRef({ season, division });
  const [calendarError, setCalendarError] = useState(false);

  const [
    homeGoals,
    setHomeGoals,
  ] =
    useState("");

  const [
    awayGoals,
    setAwayGoals,
  ] =
    useState("");

  /*
    ========================================
    РУЧНИЙ КАЛЕНДАР
    ========================================
  */

  const [
    manualRound,
    setManualRound,
  ] =
    useState(1);

  const [
    manualHome,
    setManualHome,
  ] =
    useState("");

  const [
    manualAway,
    setManualAway,
  ] =
    useState("");

  /*
    ========================================
    МАТЧ ДНЯ
    ========================================
  */

  const [
    featuredDate,
    setFeaturedDate,
  ] =
    useState(
      getTodayValue()
    );

  const [
    featuredMatches,
    setFeaturedMatches,
  ] =
    useState<
      FeaturedAvailableMatch[]
    >([]);

  const [
    featuredAssignments,
    setFeaturedAssignments,
  ] =
    useState<
      FeaturedAssignment[]
    >([]);

  const [
    featuredMatchId,
    setFeaturedMatchId,
  ] =
    useState("");

  const [
    featuredPosition,
    setFeaturedPosition,
  ] =
    useState(1);

  const [
    featuredLoading,
    setFeaturedLoading,
  ] =
    useState(false);

  /*
    ========================================
    UI
    ========================================
  */

  const [
    message,
    setMessage,
  ] =
    useState("");

  const [
    loading,
    setLoading,
  ] =
    useState(false);

  /*
    ========================================
    НІКНЕЙМ ГРАВЦЯ
    ========================================
  */

  function getNickname(
    playerId: string
  ) {
    return (
      players.find(
        (player) =>
          player.id ===
          playerId
      )?.nickname ??
      playerId
    );
  }

  /*
    ========================================
    НАЗВА УЧАСНИКА
    ========================================
  */

  function getParticipantName(
    match:
      FeaturedAvailableMatch,
    participantId: string
  ) {
    if (
      match.participant_type ===
      "player"
    ) {
      return getNickname(
        participantId
      );
    }

    return participantId;
  }

  /*
    ========================================
    НАЗВА ТУРНІРУ
    ========================================
  */

  function getCompetitionName(
    match:
      FeaturedAvailableMatch
  ) {
    if (
      match.competition ===
        "division" &&
      match.division
    ) {
      return `${match.division} Дивізіон`;
    }

    if (
      match.competition ===
      "champions-league"
    ) {
      return "Ліга чемпіонів";
    }

    if (
      match.competition ===
      "europa-league"
    ) {
      return "Ліга Європи";
    }

    if (
      match.competition ===
      "conference-league"
    ) {
      return "Ліга конференцій";
    }

    if (
      match.competition ===
      "european-super-cup"
    ) {
      return "Суперкубок Європи";
    }

    if (
      match.competition ===
      "associations-cup"
    ) {
      return "Кубок асоціацій";
    }

    if (
      match.competition ===
        "iron-coop-cup" ||
      match.competition ===
        "coop-cup"
    ) {
      return "Iron Co-op Cup";
    }

    const divisionCup =
      match.competition.match(
        /^division-(\d)-cup$/
      );

    if (divisionCup) {
      return `Кубок ${divisionCup[1]} Дивізіону`;
    }

    return match.competition;
  }

  /*
    ========================================
    ПІДПИС МАТЧУ
    ========================================
  */

  function getFeaturedMatchLabel(
    match:
      FeaturedAvailableMatch
  ) {
    const home =
      getParticipantName(
        match,
        match.home_id
      );

    const away =
      getParticipantName(
        match,
        match.away_id
      );

    const competition =
      getCompetitionName(
        match
      );

    const roundText =
      match.round
        ? ` • Тур ${match.round}`
        : "";

    return `${competition}${roundText} • ${home} — ${away}`;
  }

  /*
    ========================================
    СКЛАД ДИВІЗІОНУ
    ========================================
  */

  function getDivisionPlayerIds(
    selectedSeason:
      SeasonNumber,
    selectedDivision:
      DivisionNumber
  ): readonly string[] {
    /*
      СЕЗОН 1
    */

    if (
      selectedSeason === 1
    ) {
      if (
        selectedDivision ===
        1
      ) {
        return season1
          .division1
          .players;
      }

      if (
        selectedDivision ===
        2
      ) {
        return season1
          .division2
          .players;
      }

      if (
        selectedDivision ===
        3
      ) {
        return season1
          .division3
          .players;
      }

      return [];
    }

    /*
      СЕЗОН 2
    */

    if (
      selectedSeason === 2
    ) {
      if (
        selectedDivision ===
        1
      ) {
        return season2
          .division1
          .players;
      }

      if (
        selectedDivision ===
        2
      ) {
        return season2
          .division2
          .players;
      }

      if (
        selectedDivision ===
        3
      ) {
        return season2
          .division3
          .players;
      }

      return season2
        .division4
        .players;
    }

    /*
      СЕЗОН 3
    */

    if (
      selectedSeason === 3
    ) {
      if (
        selectedDivision ===
        1
      ) {
        return season3
          .division1
          .players;
      }

      if (
        selectedDivision ===
        2
      ) {
        return season3
          .division2
          .players;
      }

      if (
        selectedDivision ===
        3
      ) {
        return season3
          .division3
          .players;
      }

      return season3
        .division4
        .players;
    }

    /*
      СЕЗОН 4
    */

    if (
      selectedDivision ===
      1
    ) {
      return season4
        .division1
        .players;
    }

    if (
      selectedDivision ===
      2
    ) {
      return season4
        .division2
        .players;
    }

    if (
      selectedDivision ===
      3
    ) {
      return season4
        .division3
        .players;
    }

    return season4
      .division4
      .players;
  }

  const divisionPlayerIds =
    getDivisionPlayerIds(
      season,
      division
    );

  const divisionPlayers =
    divisionPlayerIds
      .map((id) =>
        players.find(
          (player) =>
            player.id === id
        )
      )
      .filter(
        (
          player
        ): player is (typeof players)[number] =>
          player !==
          undefined
      );

  const divisionDidNotExist =
    season === 1 &&
    division === 4;

  /*
    ========================================
    ЗАВАНТАЖЕННЯ КАЛЕНДАРЯ
    ========================================
  */

  const loadCalendar =
    useCallback(
      async (preferredRound?: number) => {
        if (calendarScope.current.season !== season || calendarScope.current.division !== division) return;
        const request = ++calendarRequest.current;
        setCalendarError(false);
        setCalendarLoading(
          true
        );

        try {
          const response =
            await fetch(
              `/api/admin/calendar?season=${season}&division=${division}`,
              {
                cache:
                  "no-store",
              }
            );

          const result =
            await response.json();

          if (request !== calendarRequest.current) return;
          if (
            !response.ok
          ) {
            setCalendarError(true);
            setCalendarMatches([]);
            setMatchId("");
            setMessage(
              result.error ??
                "Не вдалося завантажити календар"
            );

            return;
          }

          if (!Array.isArray(result.matches) || result.matches.some((match: CalendarMatch) => !match || match.season !== season || match.division !== division)) {
            throw new Error("Некоректний календар");
          }
          const matches = result.matches as CalendarMatch[];

          setCalendarMatches(
            matches
          );

          const availableRounds =
            Array.from(
              new Set(
                matches
                  .map(
                    (
                      match
                    ) =>
                      match.round
                  )
                  .filter(
                    (
                      value
                    ): value is number =>
                      value !==
                      null
                  )
              )
            ).sort(
              (a, b) =>
                a - b
            );

          setRound(
            preferredRound !== undefined && availableRounds.includes(preferredRound)
              ? preferredRound
              : availableRounds[0] ?? 1
          );

          setMatchId("");

          setHomeGoals("");

          setAwayGoals("");
        } catch {
          if (request !== calendarRequest.current) return;
          setCalendarError(true);
          setCalendarMatches([]);
          setMatchId("");
          setMessage(
            "Помилка завантаження календаря"
          );
        } finally {
          if (request === calendarRequest.current) setCalendarLoading(false);
        }
      },
      [
        season,
        division,
      ]
    );

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar]);

  /*
    ========================================
    СПИСОК ТУРІВ
    ========================================
  */

  const roundNumbers =
    useMemo(() => {
      return Array.from(
        new Set(
          calendarMatches
            .map(
              (match) =>
                match.round
            )
            .filter(
              (
                value
              ): value is number =>
                value !==
                null
            )
        )
      ).sort(
        (a, b) =>
          a - b
      );
    }, [
      calendarMatches,
    ]);

  /*
    ========================================
    МАТЧІ ОБРАНОГО ТУРУ
    ========================================
  */

  const roundMatches =
    useMemo(() => {
      return calendarMatches.filter(
        (match) =>
          match.round === round && match.season === season && match.division === division
      );
    }, [
      calendarMatches,
      round, season, division,
    ]);

  /*
    ========================================
    ОБРАНИЙ МАТЧ
    ========================================
  */

  const selectedMatch =
    useMemo(() => {
      return roundMatches.find(
        (match) =>
          match.id ===
          matchId
      );
    }, [
      roundMatches,
      matchId,
    ]);

  /*
    ========================================
    РАХУНОК ІСНУЮЧОГО МАТЧУ
    ========================================
  */

  useEffect(() => {
    if (
      !selectedMatch
    ) {
      setHomeGoals("");

      setAwayGoals("");

      return;
    }

    if (
      selectedMatch.status ===
        "finished" &&
      selectedMatch.home_goals !==
        null &&
      selectedMatch.away_goals !==
        null
    ) {
      setHomeGoals(
        String(
          selectedMatch.home_goals
        )
      );

      setAwayGoals(
        String(
          selectedMatch.away_goals
        )
      );
    } else {
      setHomeGoals("");

      setAwayGoals("");
    }
  }, [
    selectedMatch,
  ]);

  /*
    ========================================
    ЗБЕРЕЖЕННЯ РЕЗУЛЬТАТУ
    ========================================
  */

  async function saveResult(
    event:
      React.FormEvent
  ) {
    event.preventDefault();

    if (loading || calendarLoading || calendarError) return;

    if (!password) {
      setMessage(
        "Введіть пароль адміністратора"
      );

      return;
    }

    if (
      !selectedMatch
    ) {
      setMessage(
        "Оберіть матч"
      );

      return;
    }

    if (
      homeGoals === "" ||
      awayGoals === ""
    ) {
      setMessage(
        "Введіть рахунок"
      );

      return;
    }

    setLoading(true);

    setMessage("");

    try {
      const response =
        await fetch(
          "/api/admin/result",
          {
            method:
              "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify({
                password,

                season,

                division,

                round,

                home_id:
                  selectedMatch
                    .home_id,

                away_id:
                  selectedMatch
                    .away_id,

                home_goals:
                  Number(
                    homeGoals
                  ),

                away_goals:
                  Number(
                    awayGoals
                  ),
              }),
          }
        );

      const result =
        await response.json();

      if (
        !response.ok
      ) {
        setMessage(
          result.error ??
            "Не вдалося зберегти результат"
        );

        return;
      }

      setMessage(
        result.updated
          ? "✅ Результат оновлено"
          : "✅ Результат збережено"
      );

      await loadCalendar(round);
    } catch {
      setMessage(
        "Помилка з'єднання із сервером"
      );
    } finally {
      setLoading(false);
    }
  }

    /*
    ========================================
    CANCEL RESULT
    ========================================

    1. Preview перевіряє,
       чи можна безпечно
       скасувати результат.

    2. Якщо можна —
       просимо підтвердження.

    3. Реальний Revert API
       повторно виконує
       ту саму safety-перевірку.
    ========================================
  */

  async function cancelResult() {
    if (!password) {
      setMessage(
        "Enter administrator password"
      );

      return;
    }

    if (!selectedMatch) {
      setMessage(
        "Select a match"
      );

      return;
    }

    if (
      selectedMatch.status !==
        "finished" ||
      selectedMatch.home_goals ===
        null ||
      selectedMatch.away_goals ===
        null
    ) {
      setMessage(
        "This match has no result to cancel"
      );

      return;
    }

    setLoading(true);
    setMessage("");

    try {
      /*
        ========================================
        PREVIEW
        ========================================
      */

      const previewResponse =
        await fetch(
          "/api/admin/match-result-revert-preview",
          {
            method:
              "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify({
                password,

                match_id:
                  selectedMatch.id,
              }),
          }
        );

      const preview =
        await previewResponse.json();

      /*
        Preview може повернути
        blocker із поясненням.
      */

      if (
        !previewResponse.ok ||
        !preview.can_revert
      ) {
        const blockerText =
          Array.isArray(
            preview.blockers
          ) &&
          preview.blockers.length >
            0
            ? preview.blockers.join(
                " | "
              )
            : "";

        setMessage(
          blockerText ||
            preview.error ||
            "This result cannot be cancelled"
        );

        return;
      }

      /*
        ========================================
        CONFIRMATION
        ========================================
      */

      const confirmed =
        window.confirm(
          [
            "Скасувати результат цього матчу?",
            "",
            `${getNickname(
              selectedMatch.home_id
            )} ${selectedMatch.home_goals} : ${selectedMatch.away_goals} ${getNickname(
              selectedMatch.away_id
            )}`,
            "",
            "Матч повернеться до статусу «Заплановано», а рахунок буде видалено.",
          ].join("\n")
        );

      if (!confirmed) {
        return;
      }

      /*
        ========================================
        REAL REVERT
        ========================================
      */

      const response =
        await fetch(
          "/api/admin/match-result-revert",
          {
            method:
              "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify({
                password,

                match_id:
                  selectedMatch.id,
              }),
          }
        );

      const result =
        await response.json();

      /*
        Навіть після Preview
        Revert API повторно
        перевіряє blockers.

        Це захищає від зміни
        стану між двома запитами.
      */

      if (!response.ok) {
        const blockerText =
          Array.isArray(
            result.blockers
          ) &&
          result.blockers.length >
            0
            ? result.blockers.join(
                " | "
              )
            : "";

        setMessage(
          blockerText ||
            result.error ||
            "Не вдалося скасувати результат"
        );

        return;
      }

      /*
        ========================================
        SUCCESS
        ========================================
      */

      setMessage(
        "✅ Результат успішно скасовано"
      );

      const revertedMatchId =
  selectedMatch.id;

const revertedRound =
  selectedMatch.round;

setHomeGoals("");
setAwayGoals("");

await loadCalendar();

/*
  Після reload залишаємо
  скасований матч обраним,
  щоб Restore result
  з'явився одразу.
*/

if (
  revertedRound !== null
) {
  setRound(
    revertedRound
  );
}

setMatchId(
  revertedMatchId
);
    } catch {
      setMessage(
        "Connection error"
      );
    } finally {
      setLoading(false);
    }
  }

  /*
    ========================================
    РУЧНЕ ДОДАВАННЯ МАТЧУ
    СЕЗОНИ 1–3
    ========================================
  */

  async function addManualMatch(
    event:
      React.FormEvent
  ) {
    event.preventDefault();

    if (!password) {
      setMessage(
        "Введіть пароль адміністратора"
      );

      return;
    }

    if (
      season > 3
    ) {
      setMessage(
        "Ручне формування використовується для Сезонів 1–3"
      );

      return;
    }

    if (
      divisionDidNotExist
    ) {
      setMessage(
        "4 Дивізіону в Сезоні 1 не існувало"
      );

      return;
    }

    if (
      !manualHome ||
      !manualAway
    ) {
      setMessage(
        "Оберіть обох гравців"
      );

      return;
    }

    if (
      manualHome ===
      manualAway
    ) {
      setMessage(
        "Гравець не може грати сам із собою"
      );

      return;
    }

    setLoading(true);

    setMessage("");

    try {
      const response =
        await fetch(
          "/api/admin/calendar",
          {
            method:
              "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify({
                password,

                action:
                  "manual",

                season,

                division,

                round:
                  manualRound,

                home_id:
                  manualHome,

                away_id:
                  manualAway,
              }),
          }
        );

      const result =
        await response.json();

      if (
        !response.ok
      ) {
        setMessage(
          result.error ??
            "Не вдалося додати матч"
        );

        return;
      }

      setMessage(
        "✅ Матч додано до календаря"
      );

      setManualHome("");

      setManualAway("");

      await loadCalendar();
    } catch {
      setMessage(
        "Помилка з'єднання із сервером"
      );
    } finally {
      setLoading(false);
    }
  }

  /*
    ========================================
    АВТОМАТИЧНЕ ЖЕРЕБКУВАННЯ
    СЕЗОН 4
    ========================================
  */

  async function generateCalendar() {
    if (!password) {
      setMessage(
        "Введіть пароль адміністратора"
      );

      return;
    }

    if (
      season !== 4
    ) {
      setMessage(
        "Автоматичне жеребкування призначене для Сезону 4"
      );

      return;
    }

    setLoading(true);

    setMessage("");

    try {
      const response =
        await fetch(
          "/api/admin/calendar",
          {
            method:
              "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify({
                password,

                action:
                  "generate",

                season: 4,

                division,
              }),
          }
        );

      const result =
        await response.json();

      if (
        !response.ok
      ) {
        setMessage(
          result.error ??
            "Не вдалося створити календар"
        );

        return;
      }

      setMessage(
        `✅ ${result.message}. Турів: ${result.rounds}, матчів: ${result.matches}`
      );

      await loadCalendar();
    } catch {
      setMessage(
        "Помилка з'єднання із сервером"
      );
    } finally {
      setLoading(false);
    }
  }

  /*
    ========================================
    ЗАВАНТАЖЕННЯ МАТЧІВ ДНЯ
    ========================================
  */

  async function loadFeaturedMatches(
    showMessage = true
  ) {
    if (!password) {
      setMessage(
        "Введіть пароль адміністратора"
      );

      return;
    }

    if (
      !featuredDate
    ) {
      setMessage(
        "Оберіть дату"
      );

      return;
    }

    setFeaturedLoading(
      true
    );

    if (
      showMessage
    ) {
      setMessage("");
    }

    try {
      const response =
        await fetch(
          `/api/admin/featured-matches?season=${season}&feature_date=${encodeURIComponent(
            featuredDate
          )}`,
          {
            method:
              "GET",

            cache:
              "no-store",

            headers: {
              "x-admin-password":
                password,
            },
          }
        );

      const result =
        await response.json();

      if (
        !response.ok
      ) {
        setMessage(
          result.error ??
            "Не вдалося завантажити матчі дня"
        );

        return;
      }

      setFeaturedMatches(
        result.matches ??
          []
      );

      setFeaturedAssignments(
        result.featured ??
          []
      );

      if (
        showMessage
      ) {
        setMessage(
          "✅ Матчі завантажено"
        );
      }
    } catch {
      setMessage(
        "Помилка з'єднання із сервером"
      );
    } finally {
      setFeaturedLoading(
        false
      );
    }
  }

  /*
    ========================================
    ПРИЗНАЧЕННЯ МАТЧУ ДНЯ
    ========================================
  */

  async function assignFeaturedMatch() {
    if (!password) {
      setMessage(
        "Введіть пароль адміністратора"
      );

      return;
    }

    if (
      !featuredMatchId
    ) {
      setMessage(
        "Оберіть матч"
      );

      return;
    }

    if (
      !featuredDate
    ) {
      setMessage(
        "Оберіть дату"
      );

      return;
    }

    setFeaturedLoading(
      true
    );

    setMessage("");

    try {
      const response =
        await fetch(
          "/api/admin/featured-matches",
          {
            method:
              "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify({
                password,

                match_id:
                  featuredMatchId,

                feature_date:
                  featuredDate,

                position:
                  featuredPosition,
              }),
          }
        );

      const result =
        await response.json();

      if (
        !response.ok
      ) {
        setMessage(
          result.error ??
            "Не вдалося призначити матч"
        );

        return;
      }

      setFeaturedMatchId(
        ""
      );

      await loadFeaturedMatches(
        false
      );

      setMessage(
        `✅ ${
          result.message ??
          "Матч призначено"
        }`
      );
    } catch {
      setMessage(
        "Помилка з'єднання із сервером"
      );
    } finally {
      setFeaturedLoading(
        false
      );
    }
  }

  /*
    ========================================
    ВИДАЛЕННЯ МАТЧУ ДНЯ
    ========================================
  */

  async function removeFeaturedMatch(
    assignment:
      FeaturedAssignment
  ) {
    if (!password) {
      setMessage(
        "Введіть пароль адміністратора"
      );

      return;
    }

    const confirmed =
      window.confirm(
        `Прибрати матч із позиції ${assignment.position}?`
      );

    if (!confirmed) {
      return;
    }

    setFeaturedLoading(
      true
    );

    setMessage("");

    try {
      const response =
        await fetch(
          "/api/admin/featured-matches",
          {
            method:
              "DELETE",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify({
                password,

                id:
                  assignment.id,
              }),
          }
        );

      const result =
        await response.json();

      if (
        !response.ok
      ) {
        setMessage(
          result.error ??
            "Не вдалося прибрати матч"
        );

        return;
      }

      await loadFeaturedMatches(
        false
      );

      setMessage(
        "✅ Матч прибрано з головної"
      );
    } catch {
      setMessage(
        "Помилка з'єднання із сервером"
      );
    } finally {
      setFeaturedLoading(
        false
      );
    }
  }

  /*
    ========================================
    ОБРАНИЙ МАТЧ ДНЯ
    ========================================
  */

  const selectedFeaturedMatch =
    useMemo(() => {
      return featuredMatches.find(
        (match) =>
          match.id ===
          featuredMatchId
      );
    }, [
      featuredMatches,
      featuredMatchId,
    ]);

  /*
    ========================================
    ЗМІНА СЕЗОНУ
    ========================================
  */

  function changeSeason(
    value:
      SeasonNumber
  ) {
    if (value === season) return;
    calendarScope.current = { season: value, division };
    calendarRequest.current++;
    setCalendarLoading(true);
    setCalendarMatches([]);
    setMatchSearch("");
    setSeason(value);

    setRound(1);

    setMatchId("");

    setManualRound(1);

    setManualHome("");

    setManualAway("");

    setFeaturedMatches(
      []
    );

    setFeaturedAssignments(
      []
    );

    setFeaturedMatchId(
      ""
    );

    setMessage("");
  }

  /*
    ========================================
    ЗМІНА ДИВІЗІОНУ
    ========================================
  */

  function changeDivision(
    value:
      DivisionNumber
  ) {
    if (value === division) return;
    calendarScope.current = { season, division: value };
    calendarRequest.current++;
    setCalendarLoading(true);
    setCalendarMatches([]);
    setMatchSearch("");
    setDivision(value);

    setRound(1);

    setMatchId("");

    setManualRound(1);

    setManualHome("");

    setManualAway("");

    setMessage("");
  }

  return (
    <main className="min-h-screen bg-[#030711] text-white">


      <section className="mx-auto w-full min-w-0 max-w-[1600px] px-4 py-6 sm:px-6 sm:py-8">
  <h1 className="break-words text-2xl font-black sm:text-4xl">
          Керування Iron League
        </h1>

        {/* TABS */}

                <div className="mt-6 grid w-full min-w-0 grid-cols-3 gap-1 rounded-xl border border-white/10 bg-[#07101d] p-1 sm:mt-8 sm:inline-flex sm:w-auto sm:flex-wrap sm:gap-0">
          <button
            type="button"
            onClick={() => {
              setTab("results");
              setMessage("");
            }}
            className={`min-w-0 rounded-lg px-1 py-3 text-center text-[11px] font-bold leading-tight transition min-[360px]:text-xs sm:px-6 sm:text-sm ${
              tab === "results"
                ? "bg-blue-500 text-white"
                : "text-white/45 hover:text-white"
            }`}
          >
            Результати
          </button>

          <button
            type="button"
            onClick={() => {
              setTab("calendar");
              setMessage("");
            }}
            className={`min-w-0 rounded-lg px-1 py-3 text-center text-[11px] font-bold leading-tight transition min-[360px]:text-xs sm:px-6 sm:text-sm ${
              tab === "calendar"
                ? "bg-blue-500 text-white"
                : "text-white/45 hover:text-white"
            }`}
          >
            Календар
          </button>

          <button
            type="button"
            onClick={() => {
              setTab("featured");
              setMessage("");
            }}
            className={`min-w-0 rounded-lg px-1 py-3 text-center text-[11px] font-bold leading-tight transition min-[360px]:text-xs sm:px-6 sm:text-sm ${
              tab === "featured"
                ? "bg-blue-500 text-white"
                : "text-white/45 hover:text-white"
            }`}
          >
            Матчі тижня
          </button>
        </div>

        {/* COMMON SETTINGS */}

        <div
          className={`mt-6 grid min-w-0 gap-4 rounded-2xl border border-white/10 bg-[#07101d] p-4 sm:mt-8 sm:gap-4 sm:rounded-2xl sm:p-5 ${
            tab ===
            "featured"
              ? "md:grid-cols-2"
              : "md:grid-cols-3"
          }`}
        >
          {/* PASSWORD */}

          <div>
            <label htmlFor="season-admin-password" className="text-sm font-bold text-white/60">
              Пароль адміністратора
            </label>

            <input
              id="season-admin-password"
              type="password"
              value={
                password
              }
              onChange={(
                event
              ) =>
                setPassword(
                  event.target
                    .value
                )
              }
              placeholder="Пароль"
              className="mt-2 w-full rounded-xl border border-white/10 bg-[#030711] px-4 py-3"
            />
          </div>

          {/* SEASON */}

          <div>
            <label htmlFor="season-admin-season" className="text-sm font-bold text-white/60">
              Сезон
            </label>

            <select
              id="season-admin-season"
              disabled={loading}
              value={
                season
              }
              onChange={(
                event
              ) =>
                changeSeason(
                  Number(
                    event.target
                      .value
                  ) as SeasonNumber
                )
              }
              className="mt-2 w-full rounded-xl border border-white/10 bg-[#030711] px-4 py-3"
            >
              <option
                value={1}
              >
                Сезон 1
              </option>

              <option
                value={2}
              >
                Сезон 2
              </option>

              <option
                value={3}
              >
                Сезон 3
              </option>

              <option
                value={4}
              >
                Сезон 4
              </option>
            </select>
          </div>

          {/* DIVISION */}

          {tab !==
            "featured" && (
            <div>
              <label htmlFor="season-admin-division" className="text-sm font-bold text-white/60">
                Дивізіон
              </label>

              <select
                id="season-admin-division"
                disabled={loading}
                value={
                  division
                }
                onChange={(
                  event
                ) =>
                  changeDivision(
                    Number(
                      event
                        .target
                        .value
                    ) as DivisionNumber
                  )
                }
                className="mt-2 w-full rounded-xl border border-white/10 bg-[#030711] px-4 py-3"
              >
                <option
                  value={1}
                >
                  1 Дивізіон
                </option>

                <option
                  value={2}
                >
                  2 Дивізіон
                </option>

                <option
                  value={3}
                >
                  3 Дивізіон
                </option>

                <option
                  value={4}
                >
                  4 Дивізіон
                </option>
              </select>
            </div>
          )}
        </div>

        {/* RESULTS */}

        {tab ===
          "results" && (
          <form
            onSubmit={
              saveResult
            }
            className="mt-5 min-w-0 space-y-4 rounded-2xl border border-white/10 bg-[#07101d] p-3 sm:mt-6 sm:p-5"
          >
            <h2 className="text-xl font-black sm:text-2xl">Внести результат</h2>

            {calendarLoading ? (
              <div className="text-white/40">
                Завантаження календаря...
              </div>
            ) : calendarError ? (
              <div className="rounded-xl border border-amber-400/20 p-4 text-amber-200">
                Не вдалося завантажити календар.
                <button type="button" onClick={() => { setMessage(""); void loadCalendar(round); }} className="ml-3 underline">Повторити завантаження</button>
              </div>
            ) : roundNumbers.length ===
              0 ? (
              <div className="rounded-xl border border-yellow-400/20 bg-yellow-500/10 p-5 text-yellow-200">
                Для цього дивізіону
                календар ще не
                створено.
              </div>
            ) : (
              <>
                <SeasonResultPicker
                  matches={calendarMatches.filter(match => match.season === season && match.division === division)}
                  rounds={roundNumbers}
                  round={round}
                  matchId={matchId}
                  search={matchSearch}
                  disabled={loading || calendarLoading}
                  getNickname={getNickname}
                  onSearch={value => { setMatchSearch(value); setMatchId(""); }}
                  onRound={value => { setRound(value); setMatchId(""); setMatchSearch(""); }}
                  onMatch={match => { if (match.round !== null) { setRound(match.round); setMatchId(match.id); } }}
                  onClearMatch={() => setMatchId("")}
                />

                {selectedMatch && (
                  <div className="rounded-2xl border border-white/10 bg-[#0d1928] p-3 sm:p-5">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xl font-black">
                        Рахунок
                      </h3>

                      {selectedMatch.status === "finished" ? (
  <span className="rounded-full bg-green-500/10 px-3 py-1 text-xs font-bold text-green-400">
    Результат внесено
  </span>
) : selectedMatch.status === "closed_unplayed" ? (
  <span className="rounded-full bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-300">
    Завершено без результату
  </span>
) : (
  <span className="rounded-full bg-blue-500/10 px-3 py-1 text-xs font-bold text-blue-300">
    Матч не зіграно
  </span>
)}
                    </div>

                    <div className="mx-auto grid max-w-xl grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2 sm:gap-4">
                      <div>
                        <div className="mb-2 min-w-0 text-center text-sm font-bold [overflow-wrap:anywhere] sm:text-base">
                          {getNickname(
                            selectedMatch.home_id
                          )}
                        </div>

                        <input
                          type="number"
                          inputMode="numeric"
                          aria-label={`Голи: ${getNickname(selectedMatch.home_id)}`}
                          min="0"
                          value={
                            homeGoals
                          }
                          onChange={(
                            event
                          ) =>
                            setHomeGoals(
                              event
                                .target
                                .value
                            )
                          }
                          className="mx-auto block h-14 w-full max-w-[96px] rounded-xl border border-white/10 bg-[#030711] px-2 text-center text-2xl font-black tabular-nums disabled:opacity-50"
                          disabled={loading}
                        />
                      </div>

                      <div className="mb-3 text-2xl font-black text-white/40">
                        :
                      </div>

                      <div>
                        <div className="mb-2 min-w-0 text-center text-sm font-bold [overflow-wrap:anywhere] sm:text-base">
                          {getNickname(
                            selectedMatch.away_id
                          )}
                        </div>

                        <input
                          type="number"
                          inputMode="numeric"
                          aria-label={`Голи: ${getNickname(selectedMatch.away_id)}`}
                          min="0"
                          value={
                            awayGoals
                          }
                          onChange={(
                            event
                          ) =>
                            setAwayGoals(
                              event
                                .target
                                .value
                            )
                          }
                          className="mx-auto block h-14 w-full max-w-[96px] rounded-xl border border-white/10 bg-[#030711] px-2 text-center text-2xl font-black tabular-nums disabled:opacity-50"
                          disabled={loading}
                        />
                      </div>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    loading ||
                    !selectedMatch
                  }
                  className="w-full rounded-xl bg-blue-600 px-4 py-3 font-bold transition hover:bg-blue-500 disabled:opacity-40"
                >
                  {loading
                    ? "Збереження..."
                    : selectedMatch?.status ===
                        "finished"
                      ? "Оновити результат"
                      : "Зберегти результат"}
                </button>
                                {selectedMatch?.status ===
                  "finished" &&
                  selectedMatch.home_goals !==
                    null &&
                  selectedMatch.away_goals !==
                    null && (
                    <button
                      type="button"
                      onClick={
                        cancelResult
                      }
                      disabled={
                        loading
                      }
                      className="w-full rounded-xl border border-red-500/30 bg-red-500/10 px-6 py-4 font-black text-red-300 transition hover:bg-red-500/20 disabled:opacity-40"
                    >
                      {loading
                        ? "Processing..."
                        : "Скасувати результат"}
                    </button>
                  )}
<UnplayedMatchActions
  password={password}
  match={selectedMatch ?? null}
  disabled={loading}
  onMessage={setMessage}
  onUpdated={async () => {
    if (!selectedMatch) {
      await loadCalendar();
      return;
    }

    const closedMatchId = selectedMatch.id;
    const closedRound = selectedMatch.round;

    await loadCalendar();

    if (closedRound !== null) {
      setRound(closedRound);
    }

    setMatchId(closedMatchId);
  }}
/>
                  <ResultRestoreButton
  password={
    password
  }
  match={
    selectedMatch
  }
  disabled={
    loading
  }
  onMessage={
    setMessage
  }
  onRestored={
    async () => {
      if (
        !selectedMatch
      ) {
        await loadCalendar();

        return;
      }

      const restoredMatchId =
        selectedMatch.id;

      const restoredRound =
        selectedMatch.round;

      await loadCalendar();

      if (
        restoredRound !==
        null
      ) {
        setRound(
          restoredRound
        );
      }

      setMatchId(
        restoredMatchId
      );
    }
  }
/>
              </>
            )}
          </form>
        )}

        {/* CALENDAR */}

        {tab ===
          "calendar" && (
          <div className="mt-8 space-y-8">
            {season <=
              3 && (
              <form
                onSubmit={
                  addManualMatch
                }
                className="space-y-6 rounded-3xl border border-white/10 bg-[#07101d] p-7"
              >
                <div>
                  <div className="text-xs font-bold uppercase tracking-[0.25em] text-blue-400">
                    Історичний
                    календар
                  </div>

                  <h2 className="mt-2 text-3xl font-black">
                    Додати матч
                    вручну
                  </h2>

                  <p className="mt-3 text-white/40">
                    Для Сезонів 1–3
                    ми відтворюємо
                    реальні
                    історичні тури.
                  </p>
                </div>

                {divisionDidNotExist ? (
                  <div className="rounded-xl border border-yellow-400/20 bg-yellow-500/10 p-5 text-yellow-200">
                    4 Дивізіону в
                    Сезоні 1 ще не
                    існувало.
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="text-sm font-bold">
                        Номер туру
                      </label>

                      <input
                        type="number"
                        min="1"
                        value={
                          manualRound
                        }
                        onChange={(
                          event
                        ) =>
                          setManualRound(
                            Number(
                              event
                                .target
                                .value
                            )
                          )
                        }
                        className="mt-2 w-full rounded-xl border border-white/10 bg-[#030711] px-4 py-3"
                      />
                    </div>

                    <div>
                      <label className="text-sm font-bold">
                        Господар
                      </label>

                      <select
                        value={
                          manualHome
                        }
                        onChange={(
                          event
                        ) =>
                          setManualHome(
                            event
                              .target
                              .value
                          )
                        }
                        className="mt-2 w-full rounded-xl border border-white/10 bg-[#030711] px-4 py-3"
                      >
                        <option value="">
                          Оберіть
                          гравця
                        </option>

                        {divisionPlayers.map(
                          (
                            player
                          ) => (
                            <option
                              key={
                                player.id
                              }
                              value={
                                player.id
                              }
                            >
                              {
                                player.nickname
                              }
                            </option>
                          )
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="text-sm font-bold">
                        Гість
                      </label>

                      <select
                        value={
                          manualAway
                        }
                        onChange={(
                          event
                        ) =>
                          setManualAway(
                            event
                              .target
                              .value
                          )
                        }
                        className="mt-2 w-full rounded-xl border border-white/10 bg-[#030711] px-4 py-3"
                      >
                        <option value="">
                          Оберіть
                          гравця
                        </option>

                        {divisionPlayers.map(
                          (
                            player
                          ) => (
                            <option
                              key={
                                player.id
                              }
                              value={
                                player.id
                              }
                            >
                              {
                                player.nickname
                              }
                            </option>
                          )
                        )}
                      </select>
                    </div>

                    <button
                      type="submit"
                      disabled={
                        loading || calendarLoading || calendarError ||
                        divisionPlayers.length ===
                          0
                      }
                      className="w-full rounded-xl bg-blue-500 px-6 py-4 font-black transition hover:bg-blue-400 disabled:opacity-40"
                    >
                      Додати матч до
                      календаря
                    </button>
                  </>
                )}
              </form>
            )}

            {season ===
              4 && (
              <div className="rounded-3xl border border-white/10 bg-[#07101d] p-7">
                <div className="text-xs font-bold uppercase tracking-[0.25em] text-blue-400">
                  Новий сезон
                </div>

                <h2 className="mt-2 text-3xl font-black">
                  Автоматичне
                  жеребкування
                </h2>

                <p className="mt-4 text-white/40">
                  Система випадково
                  перемішає 16
                  учасників і
                  створить 30 турів.
                </p>

                <div className="mt-7 rounded-2xl border border-white/10 bg-[#030711] p-5">
                  <div className="text-sm text-white/40">
                    Гравців у
                    дивізіоні
                  </div>

                  <div className="mt-2 text-4xl font-black">
                    {
                      divisionPlayerIds.length
                    }

                    <span className="text-xl text-white/25">
                      {" "}
                      / 16
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={
                    generateCalendar
                  }
                  disabled={
                    loading || calendarLoading || calendarError ||
                    divisionPlayerIds.length !==
                      16 ||
                    calendarMatches.length >
                      0
                  }
                  className="mt-6 w-full rounded-xl bg-blue-500 px-6 py-4 font-black transition hover:bg-blue-400 disabled:opacity-40"
                >
                  {calendarMatches.length >
                  0
                    ? "Календар уже створено"
                    : divisionPlayerIds.length !==
                        16
                      ? "Потрібно 16 гравців"
                      : "Провести жеребкування"}
                </button>
              </div>
            )}

            {/* CURRENT CALENDAR */}

            <div className="rounded-3xl border border-white/10 bg-[#07101d] p-7">
              <h2 className="text-2xl font-black">
                Поточний календар
              </h2>

              {calendarLoading ? (
                <div className="mt-6 text-white/40">
                  Завантаження...
                </div>
              ) : calendarError ? (
                <div className="mt-6 text-amber-200">Не вдалося завантажити календар. <button type="button" onClick={() => { setMessage(""); void loadCalendar(); }} className="underline">Повторити</button></div>
              ) : calendarMatches.length ===
                0 ? (
                <div className="mt-6 text-white/40">
                  Матчів ще немає.
                </div>
              ) : (
                <div className="mt-6 space-y-6">
                  {roundNumbers.map(
                    (
                      roundNumber
                    ) => {
                      const matches =
                        calendarMatches.filter(
                          (
                            match
                          ) =>
                            match.round ===
                            roundNumber
                        );

                      return (
                        <div
                          key={
                            roundNumber
                          }
                          className="overflow-hidden rounded-2xl border border-white/10"
                        >
                          <div className="bg-white/[0.04] px-5 py-3 font-black">
                            Тур{" "}
                            {
                              roundNumber
                            }
                          </div>

                                                    {matches.map((match) => (
                            <div
                              key={match.id}
                              className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-t border-white/5 px-3 py-3 sm:gap-4 sm:px-5 sm:py-4"
                            >
                              {/* ГОСПОДАР */}
                              <div className="min-w-0 text-right text-sm leading-5 [overflow-wrap:anywhere] sm:text-base">
                                {getNickname(match.home_id)}
                              </div>

                              {/* РАХУНОК */}
                              <div className="shrink-0 whitespace-nowrap text-center text-sm font-black tabular-nums text-white/40 sm:text-base">
                                {match.status === "finished"
                                  ? `${match.home_goals} : ${match.away_goals}`
                                  : "VS"}
                              </div>

                              {/* ГІСТЬ */}
                              <div className="min-w-0 text-left text-sm leading-5 [overflow-wrap:anywhere] sm:text-base">
                                {getNickname(match.away_id)}
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    }
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* FIVE MANUALLY CURATED MATCHES OF THE WEEK */}
        {tab === "featured" && (
          <WeeklyMatchesAdmin season={season} password={password} />
        )}

        {/* MESSAGE */}

        {message && (
          <div role="status" className="mt-4 rounded-xl border border-white/10 bg-white/[0.04] p-4 text-center">
            {message}
          </div>
        )}
      </section>
    </main>
  );
}

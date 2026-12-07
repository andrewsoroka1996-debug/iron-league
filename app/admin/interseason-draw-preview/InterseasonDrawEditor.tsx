"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type ChangeEvent } from "react";
import type { DirectoryPlayer } from "../../../lib/player-directory";
import {
  assignDrawPair,
  clearDrawPair,
  countCompletedPairs,
  createDrawDraft,
  firstUnfilledPair,
  getAvailablePlayerIds,
  getDrawSummary,
  isByePosition,
  lockDrawRoster,
  prepareBracketPreview,
  selectRosterPlayer,
  type DrawDraft,
  type InterseasonFormat,
  type Preview,
  type BracketNode,
} from "../../../lib/interseason-draw-editor.mjs";

function RoundOverview({
  title,
  nodes,
  preview,
  nameOf,
}: {
  title: string;
  nodes: BracketNode[];
  preview: Preview;
  nameOf: (id: string | null | undefined) => string;
}) {
  const states = new Map(preview.evaluated.ties.map((n) => [n.id, n]));
  const labelFor = (
    source: BracketNode["sourceA"],
    resolvedPlayer: string | null,
  ) => {
    if (resolvedPlayer) return nameOf(resolvedPlayer);
    if (source.kind === "empty") return "BYE";
    if (source.kind === "seed") return nameOf(source.playerId ?? null);
    const earlier = source.tieId ? states.get(source.tieId) : undefined;
    if (source.kind === "loser" && earlier?.status === "bye") return "BYE";
    return `${source.kind === "loser" ? "Програв" : "Переможець"} ${source.tieId ?? "?"}`;
  };
  return (
    <section className="min-w-48 rounded-xl border border-white/10 bg-white/[0.04] p-3">
      <h4 className="mb-3 text-sm font-black text-sky-200">{title}</h4>
      <div className="space-y-2">
        {nodes.map((node) => {
          const state = states.get(node.id);
          const status = state?.status ?? "waiting";
          const byeMatch = status === "bye" || status === "empty" ||
            (node.bracket === "L" && node.round === 1 && preview.bracket.participantCount === 48);
          return (
            <div
              key={node.id}
              className={`rounded-lg border px-2 py-2 text-xs ${byeMatch
                ? "border-dashed border-slate-500/60 bg-slate-500/5"
                : "border-sky-800/60 bg-[#091629]"}`}
            >
              <div className="mb-1 flex justify-between gap-2 text-[10px] text-slate-400">
                <span>{node.id}</span>
                <span>{byeMatch ? "BYE / без гри" : node.legs === 1 ? "1 гра" : "2 гри"}</span>
              </div>
              <div className="truncate font-semibold text-slate-100" title={labelFor(node.sourceA, state?.playerA ?? null)}>
                {labelFor(node.sourceA, state?.playerA ?? null)}
              </div>
              <div className="my-1 h-px bg-white/10" />
              <div className="truncate font-semibold text-slate-100" title={labelFor(node.sourceB, state?.playerB ?? null)}>
                {labelFor(node.sourceB, state?.playerB ?? null)}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function InterseasonDrawEditor({ catalog, publishingEnabled }: { catalog: DirectoryPlayer[]; publishingEnabled: boolean }) {
  const catalogIds = useMemo(() => catalog.map((p) => p.id), [catalog]);
  const names = useMemo(() => new Map(catalog.map((p) => [p.id, p.nickname])), [catalog]);
  const nameOf = (id: string | null | undefined) => id ? (names.get(id) ?? id) : "—";
  const [draft, setDraft] = useState<DrawDraft>(() => createDrawDraft(48));
  const [search, setSearch] = useState("");
  const [editIndex, setEditIndex] = useState(0);
  const [choiceA, setChoiceA] = useState("");
  const [choiceB, setChoiceB] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [view, setView] = useState<"both" | "upper" | "lower">("both");
  const publishGuard = useRef(false);
  const [eventTitle, setEventTitle] = useState("");
  const [eventSlug, setEventSlug] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [publishedSlug, setPublishedSlug] = useState("");
  const [publishError, setPublishError] = useState("");

  const summary = useMemo(() => getDrawSummary(draft), [draft]);
  const available = useMemo(() => getAvailablePlayerIds(draft, editIndex), [draft, editIndex]);
  const availableSet = useMemo(() => new Set(available), [available]);
  const filteredCatalog = useMemo(() => {
    const query = search.toLocaleLowerCase("uk").trim();
    return catalog.filter((p) => !query ||
      p.nickname.toLocaleLowerCase("uk").includes(query) ||
      p.id.toLocaleLowerCase("uk").includes(query));
  }, [search, catalog]);
  const previewState = useMemo(() => {
    if (!summary.readyForPreview) return { preview: null as Preview | null, error: "" };
    try {
      return { preview: prepareBracketPreview(draft), error: "" };
    } catch (e) {
      return { preview: null as Preview | null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [draft, summary.readyForPreview]);

  async function publishTournament() {
    if (!publishingEnabled || publishGuard.current || publishedSlug ||
      !summary.readyForPreview || !previewState.preview) return;
    const slug = eventSlug.trim();
    const title = eventTitle.trim();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 3 || slug.length > 90) {
      setPublishError("Посилання: 3–90 символів, лише латинські малі літери, цифри й дефіс."); return;
    }
    if (title.length < 3 || Array.from(title).length > 150 || !adminPassword) {
      setPublishError("Укажи назву турніру (3–150 символів) і пароль адміністратора."); return;
    }
    if (!window.confirm(`Опублікувати ${title} (${draft.format} гравців)?\n\nЦе створить справжній турнір і матчі у Production. Дію не можна повторити.`)) return;
    publishGuard.current = true;
    setPublishing(true);
    setPublishError("");
    const password = adminPassword;
    setAdminPassword("");
    try {
      const response = await fetch('/api/admin/interseason-publish', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schemaVersion: 1, slug, title,
          draft: { schemaVersion: 1, ...draft }, password }),
      });
      const answer: unknown = await response.json();
      const obj = answer && typeof answer === 'object' ? answer as Record<string, unknown> : {};
      if (!response.ok || obj.success !== true) {
        throw new Error(typeof obj.error === 'string' ? obj.error : `Помилка сервера (${response.status})`);
      }
      setPublishedSlug(slug);
      setNotice("Турнір опубліковано. Відкрий публічну сітку за посиланням нижче.");
    } catch (e) {
      setPublishError(e instanceof Error ? e.message : 'Не вдалося опублікувати турнір');
    } finally {
      publishGuard.current = false;
      setPublishing(false);
    }
  }

  function showError(e: unknown) {
    setNotice("");
    setError(e instanceof Error ? e.message : String(e));
  }
  function clearMessages() { setNotice(""); setError(""); }
  function resetFormToPair(next: DrawDraft, preferredIndex?: number) {
    const index = preferredIndex ?? firstUnfilledPair(next);
    const safeIndex = index < 0 ? 31 : index;
    setEditIndex(safeIndex);
    setChoiceA(next.pairs[safeIndex]?.a ?? "");
    setChoiceB(next.pairs[safeIndex]?.b ?? "");
  }
  function changeFormat(value: number) {
    if (value !== 48 && value !== 64) return;
    if ((draft.rosterIds.length > 0 || summary.pairCount > 0) &&
        !window.confirm("Зміна формату очистить поточне жеребкування. Продовжити?")) return;
    setDraft(createDrawDraft(value as InterseasonFormat));
    setSearch("");
    setEditIndex(0);
    setChoiceA("");
    setChoiceB("");
    clearMessages();
  }
  function toggleRoster(id: string) {
    try {
      setDraft(selectRosterPlayer(draft, id, catalogIds));
      clearMessages();
    } catch (e) { showError(e); }
  }
  function confirmRoster() {
    try {
      const next = lockDrawRoster(draft, catalogIds);
      setDraft(next);
      resetFormToPair(next, 0);
      setNotice("Список підтверджено. Заповнюй пари по порядку.");
      setError("");
    } catch (e) { showError(e); }
  }
  function savePair() {
    try {
      const next = assignDrawPair(draft, editIndex, choiceA, choiceB || null);
      setDraft(next);
      resetFormToPair(next);
      setError("");
      setNotice(countCompletedPairs(next) === 32
        ? (publishingEnabled ? "32 пари сформовані. Перевір сітку й опублікуй турнір нижче." : "32 пари сформовані. Перевір сітку нижче. Публікація тут недоступна.")
        : `Пара №${editIndex + 1} підтверджена.`);
    } catch (e) { showError(e); }
  }
  function openPair(index: number) {
    if (!draft.rosterLocked) return;
    if (index > firstUnfilledPair(draft) && firstUnfilledPair(draft) !== -1 &&
        !draft.pairs[index].a) return;
    resetFormToPair(draft, index);
    clearMessages();
  }
  function clearPair(index: number) {
    try {
      const next = clearDrawPair(draft, index);
      setDraft(next);
      resetFormToPair(next, index);
      clearMessages();
    } catch (e) { showError(e); }
  }
  function resetAll() {
    if (!window.confirm("Очистити весь список учасників і всі 32 пари?")) return;
    setDraft(createDrawDraft(draft.format));
    setEditIndex(0);
    setChoiceA("");
    setChoiceB("");
    clearMessages();
  }

  const currentIsBye = isByePosition(draft.format, editIndex);
  const canEdit = draft.rosterLocked &&
    (draft.pairs[editIndex]?.a !== null || editIndex === firstUnfilledPair(draft));
  const firstIncomplete = firstUnfilledPair(draft);
  const upperRounds = previewState.preview
    ? Array.from({ length: 6 }, (_, i) => previewState.preview!.bracket.nodes.filter((n) => n.bracket === "U" && n.round === i + 1))
    : [];
  const lowerRounds = previewState.preview
    ? Array.from({ length: 10 }, (_, i) => previewState.preview!.bracket.nodes.filter((n) => n.bracket === "L" && n.round === i + 1))
    : [];

  return (
    <main className="min-h-screen bg-[#030711] px-4 py-8 text-slate-50 md:px-8">
      <div className="mx-auto max-w-[1650px] space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold tracking-[0.2em] text-sky-400">IRON LEAGUE · МІЖСЕЗОННЕ ЖЕРЕБКУВАННЯ</p>
            <h1 className="mt-2 text-2xl font-black md:text-3xl">Редактор міжсезонної сітки</h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-400">
              Сформуй 32 пари та перевір верхню й нижню сітки. Публікація доступна лише адміністратору
              після перевірки схеми й увімкнення захищеного серверного API.
            </p>
          </div>
          <Link href="/admin/tournaments" className="rounded-lg border border-white/20 px-4 py-2 text-sm text-sky-300 hover:bg-white/10">
            До чинних турнірів
          </Link>
        </div>

        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100" role="note">
          {publishingEnabled ? <><strong>Режим публікації:</strong> після підтвердження 32 пар можна одноразово створити турнір у базі.
            Перевір назву, учасників і сітку перед підтвердженням. До публікації дані існують лише на цій сторінці; після її оновлення або закриття вони будуть втрачені.</> : <><strong>Локальний редактор:</strong> без записів у базу.
            Публікація в Development заблокована. Після оновлення або закриття сторінки жеребкування буде втрачено.</>}
        </section>

        <fieldset disabled={publishing || Boolean(publishedSlug)} className="min-w-0 space-y-6 disabled:opacity-80">
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-[#07101d] p-4">
          <span className="text-sm font-semibold">Формат</span>
          {([48, 64] as const).map((n) => (
            <button key={n} type="button" onClick={() => changeFormat(n)}
              className={`rounded-lg px-4 py-2 text-sm font-bold ${draft.format === n
                ? "bg-blue-600 text-white" : "border border-white/20 text-slate-300 hover:bg-white/10"}`}>
              {n} учасників
            </button>
          ))}
          <span className="ml-auto text-sm text-slate-400">
            Учасників {summary.roster}/{draft.format} · Пари {summary.pairCount}/32 · BYE {summary.byes}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={resetAll} className="rounded-lg border border-red-500/40 px-4 py-2 text-sm text-red-200 hover:bg-red-500/10">
            Очистити все
          </button>
        </div>
        {error && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
        {notice && <p role="status" className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-sky-100">{notice}</p>}

        {!draft.rosterLocked ? (
          <section className="space-y-4 rounded-2xl border border-white/10 bg-[#07101d] p-4 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">Крок 1. Вибери {draft.format} учасників</h2>
                <p className="mt-1 text-sm text-slate-400">Обирай лише зі списку гравців Iron League. Кожного можна додати один раз.</p>
              </div>
              <button type="button" disabled={draft.rosterIds.length !== draft.format} onClick={confirmRoster}
                className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40">
                Підтвердити список ({draft.rosterIds.length}/{draft.format})
              </button>
            </div>
            <input type="search" value={search} onChange={(event: ChangeEvent<HTMLInputElement>) => setSearch(event.target.value)}
              placeholder="Пошук за ніком або ID…" aria-label="Пошук гравця"
              className="w-full rounded-lg border border-white/20 bg-[#0b192c] px-4 py-3 text-sm text-white outline-none focus:border-sky-400" />
            <div className="grid max-h-[460px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredCatalog.map((player) => {
                const selected = draft.rosterIds.includes(player.id);
                return (
                  <button key={player.id} type="button" aria-pressed={selected} onClick={() => toggleRoster(player.id)}
                    className={`flex items-center justify-between gap-2 rounded-lg border p-3 text-left text-sm transition ${selected
                      ? "border-sky-400 bg-sky-500/15" : "border-white/10 bg-[#0b192c] hover:border-white/30"}`}>
                    <span className="truncate" title={player.nickname}>{player.nickname}</span>
                    <span className="shrink-0 font-bold text-sky-300">{selected ? "✓" : "+"}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-500">Каталог об'єднує історичних гравців та дозволені динамічні профілі (коли їх увімкнено).</p>
          </section>
        ) : (
          <div className="grid gap-4 xl:grid-cols-[minmax(330px,1fr)_minmax(280px,0.85fr)]">
            <section className="space-y-4 rounded-2xl border border-white/10 bg-[#07101d] p-4 md:p-6">
              <div>
                <h2 className="text-xl font-bold">Крок 2. Заповни пари 1–32</h2>
                <p className="mt-1 text-sm text-slate-400">У режимі 48 непарні пари №1, 3, 5…31 — один гравець + BYE. У режимі 64 — по двоє.</p>
              </div>
              <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-16">
                {draft.pairs.map((pair, i) => {
                  const complete = pair.a !== null;
                  return (
                    <button key={i} type="button" onClick={() => openPair(i)}
                      disabled={!complete && i !== firstIncomplete}
                      title={`Пара №${i + 1}: ${complete ? "підтверджена" : "порожня"}`}
                      className={`rounded-md border py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-30 ${i === editIndex
                        ? "border-sky-400 bg-sky-700" : complete ? "border-emerald-600/50 bg-emerald-900/20" : "border-white/10"}`}>
                      {i + 1}
                    </button>
                  );
                })}
              </div>
              <div className="space-y-4 rounded-xl border border-sky-500/30 bg-[#0b192c] p-4">
                <div className="flex flex-wrap justify-between gap-2">
                  <h3 className="text-lg font-black">Пара №{editIndex + 1}</h3>
                  <span className="text-xs font-bold text-amber-300">{currentIsBye ? "АВТОПРОХІД — 1 гравець" : "РЕАЛЬНА ПАРА — 2 гравці"}</span>
                </div>
                <label className="block text-sm text-slate-300">
                  Перший гравець
                  <select value={choiceA} onChange={(e: ChangeEvent<HTMLSelectElement>) => setChoiceA(e.target.value)} disabled={!canEdit}
                    className="mt-1 block w-full rounded-lg border border-white/20 bg-[#101f34] p-3 text-white disabled:opacity-40">
                    <option value="">Оберіть учасника</option>
                    {catalog.filter((p) => availableSet.has(p.id)).map((p) => <option key={p.id} value={p.id}>{p.nickname}</option>)}
                  </select>
                </label>
                {currentIsBye ? (
                  <div className="rounded-lg border border-dashed border-slate-500/60 p-3 text-sm text-slate-400">Другий слот: BYE — матч не проводиться.</div>
                ) : (
                  <label className="block text-sm text-slate-300">
                    Другий гравець
                    <select value={choiceB} onChange={(e: ChangeEvent<HTMLSelectElement>) => setChoiceB(e.target.value)} disabled={!canEdit}
                      className="mt-1 block w-full rounded-lg border border-white/20 bg-[#101f34] p-3 text-white disabled:opacity-40">
                      <option value="">Оберіть суперника</option>
                      {catalog.filter((p) => availableSet.has(p.id)).map((p) => <option key={p.id} value={p.id} disabled={p.id === choiceA}>{p.nickname}</option>)}
                    </select>
                  </label>
                )}
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={!canEdit || !choiceA || (!currentIsBye && !choiceB)} onClick={savePair}
                    className="rounded-lg bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-500 disabled:opacity-40">
                    Підтвердити пару №{editIndex + 1}
                  </button>
                  {draft.pairs[editIndex]?.a && (
                    <button type="button" onClick={() => clearPair(editIndex)} className="rounded-lg border border-red-500/30 px-4 py-3 text-sm text-red-300 hover:bg-red-500/10">
                      Очистити пару
                    </button>
                  )}
                </div>
              </div>
              <div className="max-h-[460px] space-y-1.5 overflow-y-auto pr-1" aria-label="Список сформованих пар">
                {draft.pairs.map((pair, i) => {
                  const bye = isByePosition(draft.format, i);
                  return (
                    <button key={i} type="button" onClick={() => openPair(i)}
                      disabled={pair.a === null && i !== firstIncomplete}
                      className={`flex w-full justify-between gap-2 rounded-lg border p-3 text-left text-xs disabled:opacity-40 ${i === editIndex ? "border-sky-400" : "border-white/10"}`}>
                      <span className="shrink-0 text-slate-400">№{i + 1}</span>
                      <span className="min-w-0 truncate text-right">
                        {pair.a ? `${nameOf(pair.a)} — ${bye ? "BYE" : nameOf(pair.b)}` : "Ще не сформовано"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
            <aside className="space-y-4 rounded-2xl border border-white/10 bg-[#07101d] p-4 md:p-6">
              <h2 className="text-xl font-bold">Статус жеребкування</h2>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-white/5 p-3"><p className="text-slate-400">Підтверджено</p><p className="mt-1 text-2xl font-black">{summary.pairCount}/32</p></div>
                <div className="rounded-xl bg-white/5 p-3"><p className="text-slate-400">Доступні</p><p className="mt-1 text-2xl font-black">{getAvailablePlayerIds(draft).length}</p></div>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-blue-500" style={{ width: `${(summary.pairCount / 32) * 100}%` }} /></div>
              {previewState.preview ? (
                <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-200">
                  Усі пари сформовано. Сітка пройшла перевірку рушієм. {publishingEnabled ? "Можна перейти до публікації." : "Публікація тут недоступна."}
                </p>
              ) : <p className="text-sm text-slate-400">Сітку перевіримо рушієм автоматично після заповнення всіх пар.</p>}
              <h3 className="font-bold">Перші 16 слотів нижньої сітки</h3>
              <div className="max-h-[340px] space-y-2 overflow-auto text-xs">
                {Array.from({ length: 16 }, (_, i) => (
                  <div key={i} className="rounded-md border border-white/10 bg-[#0b192c] p-2">
                    <span className="font-bold text-sky-300">L1-{i + 1}</span>
                    <span className="ml-2 text-slate-300">{draft.format === 48
                      ? `BYE ↔ програв U1-${i * 2 + 2}`
                      : `програв U1-${i * 2 + 1} ↔ програв U1-${i * 2 + 2}`}</span>
                  </div>
                ))}
              </div>
              {draft.format === 48 && <p className="text-xs text-slate-500">У форматі на 48 учасників гравці, які програли в U1, проходять L1 без гри та в L2 зустрічаються з гравцями, які програли в U2.</p>}
            </aside>
          </div>
        )}

        </fieldset>

        {previewState.error && <p role="alert" className="rounded-lg border border-red-500/40 p-4 text-red-200">{previewState.error}</p>}
        {previewState.preview && (
          <section className="space-y-4 rounded-2xl border border-white/10 bg-[#07101d] p-4 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">Попередній перегляд повної сітки</h2>
                <p className="mt-1 text-sm text-slate-400">Усі 6 раундів верхньої, 10 нижньої та гранд-фінал. {publishedSlug ? "Турнір опубліковано." : "Це не опублікований турнір."}</p>
              </div>
              <div className="flex gap-2">
                {([ ["both", "Разом"], ["upper", "Верхня"], ["lower", "Нижня"] ] as const).map(([key,label]) => (
                  <button key={key} onClick={() => setView(key)} type="button"
                    className={`rounded-lg px-3 py-2 text-xs font-bold ${view === key ? "bg-sky-600" : "border border-white/20"}`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {(view === "both" || view === "upper") && (
              <div>
                <h3 className="mb-2 text-lg font-bold">Верхня сітка</h3>
                <div className="overflow-x-auto pb-3">
                  <div className="flex min-w-max items-start gap-3">
                    {upperRounds.map((nodes, i) => <RoundOverview key={i} title={`U${i + 1} · ${i === 5 ? "Фінал" : `Раунд ${i + 1}`}`} nodes={nodes} preview={previewState.preview!} nameOf={nameOf} />)}
                  </div>
                </div>
              </div>
            )}
            {(view === "both" || view === "lower") && (
              <div>
                <h3 className="mb-2 text-lg font-bold">Нижня сітка</h3>
                <div className="overflow-x-auto pb-3">
                  <div className="flex min-w-max items-start gap-3">
                    {lowerRounds.map((nodes, i) => <RoundOverview key={i} title={`L${i + 1} · ${i === 9 ? "Фінал" : `Раунд ${i + 1}`}`} nodes={nodes} preview={previewState.preview!} nameOf={nameOf} />)}
                  </div>
                </div>
              </div>
            )}
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
              <strong>Гранд-фінал:</strong> G1-1 · 1 матч. Якщо виграє представник нижньої сітки,
              відкривається G2-1 · Bracket Reset. Без реальних результатів суперники ще невідомі.
            </div>
          </section>
        )}

        {publishingEnabled && summary.readyForPreview && previewState.preview && (
          <section className="space-y-4 rounded-2xl border border-amber-400/30 bg-[#111b2b] p-4 md:p-6">
            <h2 className="text-xl font-black text-amber-200">Публікація турніру</h2>
            <p className="text-sm text-slate-300">Створює справжні 127 вузлів сітки та стартові матчі одним підтвердженням. До цього підтвердження жеребкування не записується в базу.</p>
            {publishedSlug ? (
              <div className="space-y-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
                <p className="font-bold text-emerald-200">Турнір опубліковано.</p>
                <Link href={`/interseason/${publishedSlug}`} className="font-semibold text-sky-300 underline">Відкрити публічну сітку</Link>
              </div>
            ) : (
              <>
                <div className="grid gap-3 md:grid-cols-2">
                  <label className="text-sm text-slate-300">Назва турніру
                    <input value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} maxLength={150}
                      placeholder="Міжсезонний кубок Iron League" className="mt-2 w-full rounded-lg border border-white/20 bg-[#0b192c] p-3 text-white" />
                  </label>
                  <label className="text-sm text-slate-300">Адреса (slug)
                    <input value={eventSlug} onChange={(e) => setEventSlug(e.target.value)} maxLength={90}
                      placeholder="interseason-cup-1" autoComplete="off" className="mt-2 w-full rounded-lg border border-white/20 bg-[#0b192c] p-3 text-white" />
                  </label>
                </div>
                <label className="block max-w-md text-sm text-slate-300">Пароль адміністратора
                  <input type="password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)}
                    autoComplete="off" className="mt-2 w-full rounded-lg border border-white/20 bg-[#0b192c] p-3 text-white" />
                </label>
                {publishError && <p role="alert" className="rounded-lg border border-red-500/40 p-3 text-sm text-red-200">{publishError}</p>}
                <button type="button" disabled={publishing || !adminPassword || !eventSlug || !eventTitle}
                  onClick={publishTournament} className="rounded-xl bg-amber-500 px-5 py-3 font-black text-slate-950 hover:bg-amber-400 disabled:opacity-40">
                  {publishing ? "Публікуємо…" : "Опублікувати турнір"}
                </button>
              </>
            )}
          </section>
        )}

      </div>
    </main>
  );
}

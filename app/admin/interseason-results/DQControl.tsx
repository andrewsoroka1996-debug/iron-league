"use client";
import { useRef, useState, type FormEvent } from "react";
import type {
  AdminView,
  AdminNode,
} from "../../../lib/interseason-admin-view.mjs";

import type {
  DQPlan,
  DQRequest,
} from "../../../lib/interseason-disqualification-plan.mjs";
export type DQApply = (body: DQRequest, password: string) => Promise<void>;
const control =
  "w-full rounded-lg border border-white/15 bg-[#0b1729] p-2 text-sm text-white";
const button =
  "rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm font-bold text-red-200 disabled:opacity-40";
export default function DQControl({
  view,
  node,
  busy,
  onApply,
}: {
  view: AdminView;
  node: AdminNode;
  busy: boolean;
  onApply: DQApply;
}) {
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState(""),
    [password, setPassword] = useState("");
  const [preview, setPreview] = useState<{ hash: string; plan: DQPlan } | null>(
      null,
    ),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false);
  const undo = node.status === "disqualified";
  if (
    !node.playerA ||
    !node.playerB ||
    view.revision >= 2147483647 ||
    (!undo &&
      (view.status !== "active" ||
        !["ready", "in-progress"].includes(node.status)))
  )
    return null;
  const title = undo
    ? "Скасувати дискваліфікацію обох"
    : "Дискваліфікувати обох учасників";
  const request: DQRequest = {
    mode: "preview",
    slug: view.slug,
    expectedRevision: view.revision,
    reason: reason.trim(),
    previewHash: null,
    command: {
      kind: undo ? "undo-double-disqualification" : "double-disqualify",
      tieKey: node.id,
      playerA: node.playerA,
      playerB: node.playerB,
    },
  };
  const valid =
    reason.trim().length >= 3 &&
    reason.trim().length <= 500 &&
    !/[\x00-\x1f\x7f]/.test(reason.trim());
  async function inspect(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || lock.current || !valid) return;
    lock.current = true;
    setLoading(true);
    setPreview(null);
    setError("");
    setPassword("");
    try {
      const response = await fetch("/api/admin/interseason-dq", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      const result = await response.json();
      if (
        !response.ok ||
        result.success !== true ||
        typeof result.previewHash !== "string" ||
        !result.plan
      )
        throw new Error(
          typeof result.error === "string"
            ? result.error
            : "Не вдалося перевірити наслідки",
        );
      setPreview({ hash: result.previewHash, plan: result.plan });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Не вдалося перевірити наслідки",
      );
    } finally {
      lock.current = false;
      setLoading(false);
    }
  }
  async function apply() {
    if (busy || lock.current || !preview || !password || !valid) return;
    if (!window.confirm(`${title} у парі ${node.id}?`)) return;
    lock.current = true;
    setLoading(true);
    const secret = password;
    setPassword("");
    const hash = preview.hash;
    setPreview(null);
    try {
      await onApply({ ...request, mode: "apply", previewHash: hash }, secret);
    } finally {
      lock.current = false;
      setLoading(false);
    }
  }
  const name = (id: string | null) => (id ? (view.names[id] ?? id) : "—");
  const status: Record<string, string> = {
    disqualified: "дискваліфіковано",
    ready: "доступне",
    "in-progress": "частково зіграно",
    complete: "завершено",
    waiting: "очікує суперників",
    bye: "автопрохід",
    empty: "без матчу",
    "tie-break-required": "потрібне рішення",
    conditional: "за потреби",
    "not-needed": "не проводиться",
  };
  return (
    <div className="space-y-2 border-t border-white/10 pt-2">
      <button
        type="button"
        disabled={busy || loading}
        className={button}
        onClick={() => {
          setOpen(!open);
          setPreview(null);
          setPassword("");
          setError("");
        }}
      >
        {" "}
        {open ? "Закрити" : title}
      </button>
      {open && (
        <div className="space-y-3 rounded-lg border border-red-400/20 p-3">
          <form onSubmit={inspect} className="space-y-2">
            <label className="block text-xs text-slate-300">
              Причина рішення
              <input
                className={control}
                required
                minLength={3}
                maxLength={500}
                disabled={busy || loading}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setPreview(null);
                  setPassword("");
                  setError("");
                }}
              />
            </label>
            <button
              className={button}
              disabled={busy || loading || !valid}
              type="submit"
            >
              Перевірити наслідки
            </button>
          </form>
          {loading && (
            <p role="status" className="text-xs">
              Обробка запиту…
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-amber-200">
              {error}
            </p>
          )}
          {preview && (
            <div className="space-y-2 text-xs text-slate-200">
              <p>
                {name(node.playerA)} — {name(node.playerB)} · {node.id}
              </p>
              <p>
                {undo
                  ? "Пара знову стане доступною."
                  : "Обидва вибувають з турніру без переходу в іншу сітку."}{" "}
                Затверджені матчі й докази зберігаються.
              </p>
              <p>
                Прибираємо незіграних матчів —{" "}
                {preview.plan.removedGames.length}. Додаємо —{" "}
                {preview.plan.newGames.length}.
              </p>
              {[...preview.plan.removedGames, ...preview.plan.newGames].map(
                (g, i) => (
                  <p key={i}>
                    {i < preview.plan.removedGames.length ? "−" : "+"}{" "}
                    {g.tie_key} · {g.leg_number} · {name(g.player_a_id)} —{" "}
                    {name(g.player_b_id)}
                  </p>
                ),
              )}
              <ul className="max-h-60 overflow-y-auto">
                {preview.plan.changedTies.map(({ before, after }) => (
                  <li key={after.id}>
                    {after.id} · {status[before.status]} →{" "}
                    {status[after.status]} · {name(after.playerA)} —{" "}
                    {name(after.playerB)}{" "}
                    {after.winnerId
                      ? " · Проходить " + name(after.winnerId)
                      : ""}
                  </li>
                ))}
              </ul>
              {preview.plan.completion.status === "completed" ? (
                <p>
                  {preview.plan.completion.champion_player_id
                    ? "Чемпіон — " +
                      name(preview.plan.completion.champion_player_id)
                    : "Турнір завершиться без переможця."}
                </p>
              ) : view.status === "completed" ? (
                <p>Турнір відновиться. Поточні нагороди буде відкликано.</p>
              ) : null}
              <label className="block">
                Пароль адміністратора
                <input
                  className={control}
                  type="password"
                  autoComplete="off"
                  maxLength={512}
                  disabled={busy || loading}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <button
                type="button"
                className={button}
                disabled={busy || loading || !password}
                onClick={() => void apply()}
              >
                Підтвердити рішення
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

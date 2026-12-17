import { adminPasswordMatches } from "../../../../lib/admin-password-server";
import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  withPlayerAccountAdminDiscordGuard,
  type VerifiedAdminActor,
} from "../../../../lib/player-account-admin-access-server";
import {
  dqEnabled,
  parseDQ,
} from "../../../../lib/interseason-disqualification-plan.mjs";
import { planDoubleDisqualification } from "../../../../lib/interseason-disqualification-plan.mjs";
import type { prepareInterseasonAdminView } from "../../../../lib/interseason-admin-view.mjs";
import { supabaseAdmin } from "../../../../lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;
const MAX_BYTES = 8192;
function reply(status: number, payload: Record<string, unknown>) {
  return NextResponse.json(payload, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      Vary: "Cookie",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
function fail(status: number, error: string) {
  return reply(status, { error });
}
function passwordMatches(candidate: unknown) {
  return adminPasswordMatches(candidate, 512);
}
async function handle(request: NextRequest, actor: VerifiedAdminActor) {
  if (request.headers.get("origin") !== request.nextUrl.origin)
    return fail(403, "Недозволене джерело запиту");
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    return fail(415, "Очікується JSON");
  const size = request.headers.get("content-length");
  if (size && (!/^\d+$/.test(size) || Number(size) > MAX_BYTES))
    return fail(413, "Завеликий запит");
  let body: unknown;
  try {
    // Bound even chunked bodies; no unlimited request.text().
    const reader = request.body?.getReader();
    if (!reader) return fail(400, "Порожній запит");
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_BYTES) {
          await reader.cancel();
          return fail(413, "Завеликий запит");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return fail(400, "Некоректний JSON");
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return fail(400, "Некоректний запит");
  let input;
  try {
    input = parseDQ(body);
  } catch {
    return fail(400, "Некоректні дані дискваліфікації");
  }
  if (
    input.mode === "apply" &&
    !passwordMatches((body as Record<string, unknown>).password)
  )
    return fail(401, "Невірний пароль адміністратора");
  if (!dqEnabled(process.env)) return fail(404, "Недоступно");
  const { data, error } = await supabaseAdmin.rpc(
    "il_interseason_snapshot_v1",
    { p_slug: input.slug },
  );
  if (error) return fail(503, "Не вдалося отримати стан турніру");
  if (!data) return fail(404, "Турнір не знайдено");
  if (
    data.tournament?.slug !== input.slug ||
    !Array.isArray(data.awards) ||
    data.tournament?.revision !== input.expectedRevision
  )
    return fail(409, "Стан турніру змінився. Оновіть сторінку");
  let plan;
  try {
    plan = planDoubleDisqualification(
      data as Parameters<typeof prepareInterseasonAdminView>[0],
      input.command,
    );
  } catch {
    return fail(
      409,
      "Дію заблоковано: залежні підтверджені матчі або неактуальний стан. Інші результати не змінено.",
    );
  }
  if (!dqEnabled(process.env)) return fail(404, "Недоступно");
  const previewHash = createHash("sha256")
    .update(
      JSON.stringify([
        actor.userId,
        input.slug,
        input.expectedRevision,
        input.reason,
        input.command,
        data,
        plan,
      ]),
    )
    .digest("hex");
  if (input.mode === "preview")
    return reply(200, {
      success: true,
      previewHash,
      plan: {
        changedTies: plan.changedTies,
        removedGames: plan.removedGames,
        newGames: plan.newGames,
        completion: plan.completion,
      },
    });
  if (input.previewHash !== previewHash)
    return fail(409, "Попередній перегляд застарів. Повторіть перевірку");
  // Both the full snapshot and mutation are server-derived. The RPC locks the
  // event, compares revision/snapshot, and commits all changes or none.
  const result = await supabaseAdmin.rpc("il_interseason_dq_v1", {
    p_slug: input.slug,
    p_expected_revision: input.expectedRevision,
    p_expected_snapshot: data,
    p_plan: { ...plan, command: input.command },
    p_reason: input.reason,
    p_actor_user_id: actor.userId,
    p_actor_discord_id: actor.discordId,
  });
  if (result.error) {
    console.error("INTERSEASON DQ FAILED", result.error.code);
    if (result.error.code === "P2020")
      return fail(
        409,
        "Спочатку розгляньте активні заявки на матчі, яких стосується зміна.",
      );
    return result.error.code === "40001"
      ? fail(409, "Стан турніру змінився. Оновіть сторінку")
      : fail(503, "Не вдалося змінити дискваліфікацію");
  }
  return reply(200, { success: true, revision: result.data });
}
export async function POST(request: NextRequest) {
  if (!dqEnabled(process.env)) return fail(404, "Недоступно");
  return withPlayerAccountAdminDiscordGuard(request, (actor) =>
    handle(request, actor),
  );
}

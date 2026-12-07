import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { withPlayerAccountAdminDiscordGuard, type VerifiedAdminActor } from '../../../../lib/player-account-admin-access-server';
import { interseasonResultsEnabled, parseInterseasonResultRequest } from '../../../../lib/interseason-result-contract.mjs';
import { planOfficialInterseasonResult, OFFICIAL_DRAW_ERROR, type InterseasonResultSnapshot } from '../../../../lib/interseason-result-plan.mjs';
import { supabaseAdmin } from '../../../../lib/supabase-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
const MAX_BYTES = 8192;
function reply(status: number, payload: Record<string, unknown>) {
  return NextResponse.json(payload, { status, headers: {
    'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff',
  } });
}
function fail(status: number, error: string) { return reply(status, { error }); }
function passwordMatches(candidate: unknown) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || typeof candidate !== 'string' || candidate.length > 512) return false;
  const a = Buffer.from(candidate, 'utf8'), b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
async function handle(request: NextRequest, actor: VerifiedAdminActor) {
  if (request.headers.get('origin') !== request.nextUrl.origin) return fail(403, 'Недозволене джерело запиту');
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return fail(415, 'Очікується JSON');
  const size = request.headers.get('content-length');
  if (size && (!/^\d+$/.test(size) || Number(size) > MAX_BYTES)) return fail(413, 'Завеликий запит');
  let body: unknown;
  try {
    // Bound even chunked bodies; no unlimited request.text().
    const reader = request.body?.getReader();
    if (!reader) return fail(400, 'Порожній запит');
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_BYTES) { await reader.cancel(); return fail(413, 'Завеликий запит'); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch { return fail(400, 'Некоректний JSON'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'Некоректний запит');
  if (!passwordMatches((body as Record<string, unknown>).password)) return fail(401, 'Невірний пароль адміністратора');
  let input;
  try { input = parseInterseasonResultRequest(body); } catch { return fail(400, 'Некоректні дані матчу'); }
  if (!interseasonResultsEnabled(process.env)) return fail(404, 'Недоступно');
  const { data, error } = await supabaseAdmin.rpc('il_interseason_snapshot_v1', { p_slug: input.slug });
  if (error) return fail(503, 'Не вдалося отримати стан турніру');
  if (!data) return fail(404, 'Турнір не знайдено');
  if (data.tournament?.status !== 'active' || data.tournament?.revision !== input.expectedRevision) return fail(409, 'Стан турніру змінився. Оновіть сторінку');
  let plan;
  try { plan = planOfficialInterseasonResult(data as InterseasonResultSnapshot, input.command); }
  catch (e) {
    if (e instanceof Error && e.message === OFFICIAL_DRAW_ERROR) return fail(409, 'Підсумок не може бути нічийним. Врахуйте золотий гол у рахунку останнього матчу; якщо він уже підтверджений, спочатку безпечно скасуйте його.');
    return fail(409, 'Результат не відповідає поточному стану турніру');
  }
  if (!interseasonResultsEnabled(process.env)) return fail(404, 'Недоступно');
  // Both the full snapshot and mutation are server-derived. The RPC locks the
  // event, compares revision/snapshot, and commits all changes or none.
  const result = await supabaseAdmin.rpc('il_interseason_approve_result_v1', {
    p_slug: input.slug, p_expected_revision: input.expectedRevision,
    p_expected_snapshot: data, p_plan: plan,
    p_actor_user_id: actor.userId, p_actor_discord_id: actor.discordId,
  });
  if (result.error) {
    console.error('INTERSEASON RESULT FAILED', result.error.code);
    return result.error.code === '40001' ? fail(409, 'Стан турніру змінився. Оновіть сторінку') : fail(503, 'Не вдалося записати результат');
  }
  return reply(200, { success: true, revision: result.data });
}
export async function POST(request: NextRequest) {
  if (!interseasonResultsEnabled(process.env)) return fail(404, 'Недоступно');
  return withPlayerAccountAdminDiscordGuard(request, (actor) => handle(request, actor));
}

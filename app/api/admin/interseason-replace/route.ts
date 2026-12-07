import { timingSafeEqual, createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { withPlayerAccountAdminDiscordGuard, type VerifiedAdminActor } from '../../../../lib/player-account-admin-access-server';
import { interseasonReplacementEnabled, parseInterseasonReplacementRequest } from '../../../../lib/interseason-replacement-plan.mjs';
import { planInterseasonReplacement } from '../../../../lib/interseason-replacement-plan.mjs';
import type { prepareInterseasonAdminView } from '../../../../lib/interseason-admin-view.mjs';
import { players } from '../../../../data/players';
import { mergePlayerDirectory } from '../../../../lib/player-directory';
import { dynamicProfilesEnabled, listDynamicPlayers } from '../../../../lib/dynamic-player-profiles-server';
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
  let input;
  try { input = parseInterseasonReplacementRequest(body); } catch { return fail(400, 'Некоректні дані заміни'); }
  if (input.mode === 'apply' && !passwordMatches((body as Record<string, unknown>).password)) return fail(401, 'Невірний пароль адміністратора');
  if (!interseasonReplacementEnabled(process.env)) return fail(404, 'Недоступно');
  const { data, error } = await supabaseAdmin.rpc('il_interseason_snapshot_v1', { p_slug: input.slug });
  if (error) return fail(503, 'Не вдалося отримати стан турніру');
  if (!data) return fail(404, 'Турнір не знайдено');
  if (data.tournament?.status !== 'active' || data.tournament?.revision !== input.expectedRevision) return fail(409, 'Стан турніру змінився. Оновіть сторінку');
  let directory;
  try { directory = await replacementDirectory(); } catch { return fail(503, 'Каталог гравців недоступний'); }
  // A reverted approval is evidence the participant already played. No replacement
  // by first reverting their score. Both checks are repeated under the SQL lock.
  const old = input.command.outgoingId;
  const history = await Promise.all(['player_a_id','player_b_id'].map(field=>supabaseAdmin.from('il_interseason_audit_events').select('id').eq('tournament_id',data.tournament.id).eq('event_kind','game_reverted').contains('details',{previous_game:{[field]:old}}).limit(1)));
  if (history.some(r=>r.error||!r.data)) return fail(503, 'Не вдалося перевірити історію матчів');
  let plan;
  try { plan = planInterseasonReplacement(data as Parameters<typeof prepareInterseasonAdminView>[0], input.command, directory, history.some(r=>!!r.data?.length)); }
  catch { return fail(409, 'Заміна заблокована: учасник уже грав, новий учасник недоступний або стан неактуальний.'); }
  if (!interseasonReplacementEnabled(process.env)) return fail(404, 'Недоступно');
  const previewHash = createHash('sha256').update(JSON.stringify([actor.userId, input.slug, input.expectedRevision, input.reason, plan])).digest('hex');
  if (input.mode === 'preview') {
    const {afterSnapshot: _internal, ...summary} = plan;
    return reply(200, { success: true, previewHash, plan:summary });
  }
  if (input.previewHash !== previewHash) return fail(409, 'Попередній перегляд застарів. Повторіть перевірку');
  // Both the full snapshot and mutation are server-derived. The RPC locks the
  // event, compares revision/snapshot, and commits all changes or none.
  const result = await supabaseAdmin.rpc('il_interseason_replace_player_v1', {
    p_slug: input.slug, p_expected_revision: input.expectedRevision,
    p_expected_snapshot: data, p_plan: plan,
    p_reason: input.reason, p_actor_user_id: actor.userId, p_actor_discord_id: actor.discordId,
  });
  if (result.error) {
    console.error('INTERSEASON REPLACEMENT FAILED', result.error.code);
    return result.error.code === '40001' ? fail(409, 'Стан турніру змінився. Оновіть сторінку') : fail(503, 'Не вдалося замінити учасника');
  }
  return reply(200, { success: true, revision: result.data });
}
export async function POST(request: NextRequest) {
  if (!interseasonReplacementEnabled(process.env)) return fail(404, 'Недоступно');
  return withPlayerAccountAdminDiscordGuard(request, (actor) => handle(request, actor));
}

async function replacementDirectory(){
  return mergePlayerDirectory(players,dynamicProfilesEnabled()?await listDynamicPlayers():[]).map(p=>({id:p.id,nickname:p.nickname}));
}
export async function GET(request:NextRequest){
  if (!interseasonReplacementEnabled(process.env)) return fail(404,'Недоступно');
  return withPlayerAccountAdminDiscordGuard(request,async()=>{
    try {return reply(200,{players:await replacementDirectory()});}
    catch {return fail(503,'Каталог гравців недоступний');}
  });
}

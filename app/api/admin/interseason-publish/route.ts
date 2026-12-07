import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { players } from '../../../../data/players';
import { dynamicProfilesEnabled, listDynamicPlayers } from '../../../../lib/dynamic-player-profiles-server';
import { prepareInterseasonPublication } from '../../../../lib/interseason-publish-draw.mjs';
import { interseasonWriteEnabled } from '../../../../lib/interseason-write-gate.mjs';
import { mergePlayerDirectory } from '../../../../lib/player-directory';
import { withPlayerAccountAdminDiscordGuard } from '../../../../lib/player-account-admin-access-server';
import { supabaseAdmin } from '../../../../lib/supabase-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const MAX_BODY_BYTES = 110_000;
function reply(status: number, error: string) {
  const response = NextResponse.json({ error }, { status });
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Vary', 'Cookie');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  return response;
}
function safeAdminPassword(candidate: unknown) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || typeof candidate !== 'string' || candidate.length > 512) return false;
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handleProtectedPublication(request: NextRequest): Promise<NextResponse> {
  if (request.headers.get('origin') !== request.nextUrl.origin) return reply(403, 'Недозволене джерело запиту');
  if (!(request.headers.get('content-type') ?? '').startsWith('application/json')) return reply(415, 'Очікується JSON');
  const claimedSize = request.headers.get('content-length');
  if (claimedSize && (!/^\d+$/.test(claimedSize) || Number(claimedSize) > MAX_BODY_BYTES)) {
    return reply(413, 'Завеликий запит');
  }
  let input: unknown;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) return reply(413, 'Завеликий запит');
    input = JSON.parse(raw);
  } catch {
    return reply(400, 'Некоректний JSON');
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) return reply(400, 'Некоректний запит');
  const body = input as Record<string, unknown>;
  if (!safeAdminPassword(body.password)) return reply(401, 'Невірний пароль адміністратора');

  let directory;
  try {
    const dynamic = dynamicProfilesEnabled() ? await listDynamicPlayers() : [];
    directory = mergePlayerDirectory(players, dynamic);
  } catch {
    // Never allow a truncated catalog to approve a draw.
    return reply(503, 'Каталог гравців тимчасово недоступний');
  }
  let payload;
  try {
    payload = prepareInterseasonPublication(body, directory);
  } catch {
    return reply(400, 'Неправильне жеребкування, склад учасників або назва турніру');
  }
  // Recheck immediately before any privileged database call.
  if (!interseasonWriteEnabled(process.env)) return reply(404, 'Недоступно');
  const { data, error } = await supabaseAdmin.rpc('il_interseason_publish_draw_v1', {
    p_payload: payload,
  });
  if (error) {
    console.error('INTERSEASON PUBLISH FAILED', error.code);
    return reply(error.code === '23505' ? 409 : 503,
      error.code === '23505' ? 'Турнір із таким посиланням уже існує' : 'Не вдалося створити турнір');
  }
  const response = NextResponse.json({ success: true, tournament_id: data }, { status: 201 });
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Vary', 'Cookie');
  return response;
}

/** Deliberately inaccessible in local dev and Vercel Preview. No GET endpoint. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!interseasonWriteEnabled(process.env)) return reply(404, 'Недоступно');
  return withPlayerAccountAdminDiscordGuard(request, () => handleProtectedPublication(request));
}

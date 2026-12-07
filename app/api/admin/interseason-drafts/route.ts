import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { players } from '../../../../data/players';
import { dynamicProfilesEnabled, listDynamicPlayers } from '../../../../lib/dynamic-player-profiles-server';
import {
  prepareInterseasonDraftLoaded,
  prepareInterseasonDraftSave,
  validInterseasonSlug,
} from '../../../../lib/interseason-draft-api-contract.mjs';
import { interseasonWriteEnabled } from '../../../../lib/interseason-write-gate.mjs';
import { mergePlayerDirectory } from '../../../../lib/player-directory';
import { withPlayerAccountAdminDiscordGuard } from '../../../../lib/player-account-admin-access-server';
import { supabaseAdmin } from '../../../../lib/supabase-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const MAX_BODY_BYTES = 110_000;
function response(status: number, value: object): NextResponse {
  const result = NextResponse.json(value, { status });
  result.headers.set('Cache-Control', 'private, no-store');
  result.headers.set('Vary', 'Cookie');
  result.headers.set('X-Content-Type-Options', 'nosniff');
  return result;
}
function fail(status: number, error: string): NextResponse {
  return response(status, { error });
}
function adminPasswordCorrect(candidate: unknown): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || typeof candidate !== 'string' || candidate.length > 512) return false;
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

async function authorizedDraftRequest(request: NextRequest): Promise<NextResponse> {
  if (request.headers.get('origin') !== request.nextUrl.origin) {
    return fail(403, 'Недозволене джерело запиту');
  }
  if (!(request.headers.get('content-type') ?? '').startsWith('application/json')) {
    return fail(415, 'Очікується JSON');
  }
  const claimed = request.headers.get('content-length');
  if (claimed && (!/^\d+$/.test(claimed) || Number(claimed) > MAX_BODY_BYTES)) {
    return fail(413, 'Завеликий запит');
  }

  let body: Record<string, unknown>;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) return fail(413, 'Завеликий запит');
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return fail(400, 'Некоректний запит');
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return fail(400, 'Некоректний JSON');
  }
  if (!adminPasswordCorrect(body.password)) return fail(401, 'Невірний пароль адміністратора');
  if (body.schemaVersion !== 1 || (body.action !== 'load' && body.action !== 'save')) {
    return fail(400, 'Невідома операція або версія');
  }
  if (!validInterseasonSlug(body.slug)) return fail(400, 'Некоректне посилання чернетки');

  // On every request, resolve the entire *current* catalog. Never trust submitted IDs.
  let directory;
  try {
    const dynamic = dynamicProfilesEnabled() ? await listDynamicPlayers() : [];
    directory = mergePlayerDirectory(players, dynamic);
    if (!Array.isArray(directory) || directory.length === 0) throw new Error('empty directory');
  } catch {
    return fail(503, 'Каталог гравців тимчасово недоступний');
  }

  if (body.action === 'load') {
    // Even reads use POST, so the admin password never enters a URL or browser cache.
    if (!interseasonWriteEnabled(process.env)) return fail(404, 'Недоступно');
    try {
      const { data, error } = await supabaseAdmin
        .from('il_interseason_draw_drafts')
        .select('slug,title,participant_count,draft_data,revision,state')
        .eq('slug', body.slug as string)
        .eq('state', 'editing')
        .maybeSingle();
      if (error) {
        console.error('INTERSEASON DRAFT LOAD FAILED', error.code);
        return fail(503, 'Не вдалося завантажити чернетку');
      }
      if (!data) return fail(404, 'Чернетку не знайдено');
      const loaded = prepareInterseasonDraftLoaded(data, body.slug as string, directory);
      return response(200, { success: true, ...loaded });
    } catch {
      return fail(503, 'Чернетку неможливо безпечно відновити');
    }
  }

  let prepared;
  try {
    prepared = prepareInterseasonDraftSave(body, directory);
  } catch {
    return fail(400, 'Некоректна чернетка, назва або склад учасників');
  }
  if (!interseasonWriteEnabled(process.env)) return fail(404, 'Недоступно');
  try {
    const { data, error } = await supabaseAdmin.rpc('il_interseason_save_draw_draft_v1', {
      p_slug: prepared.slug,
      p_title: prepared.title,
      p_draft: prepared.draft,
      p_expected_revision: prepared.expectedRevision,
    });
    if (error) {
      if (error.code === '40001' || error.code === '23505' || error.code === '55000') {
        return fail(409, 'Чернетку вже змінено, або вона недоступна для редагування. Перезавантаж її.');
      }
      if (error.code === '22023' || error.code === '23514') {
        return fail(400, 'База відхилила некоректну чернетку');
      }
      console.error('INTERSEASON DRAFT SAVE FAILED', error.code);
      return fail(503, 'Не вдалося зберегти чернетку');
    }
    if (!data || typeof data !== 'object' || typeof data.draft_id !== 'string' ||
        !Number.isSafeInteger(Number(data.revision)) || Number(data.revision) < 1) {
      return fail(503, 'Неочікувана відповідь сховища');
    }
    return response(prepared.expectedRevision === 0 ? 201 : 200, {
      success: true,
      slug: prepared.slug,
      draft_id: data.draft_id,
      revision: Number(data.revision),
    });
  } catch {
    return fail(503, 'Не вдалося зберегти чернетку');
  }
}

/** No GET endpoint. Local development / Vercel Preview never touch Supabase. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!interseasonWriteEnabled(process.env)) return fail(404, 'Недоступно');
  return withPlayerAccountAdminDiscordGuard(request, () => authorizedDraftRequest(request));
}

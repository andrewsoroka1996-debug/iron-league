import 'server-only';
import { CABINET_MEMBERSHIP_LIMIT, loadPersonalInterseason, playerCabinetEnabled, type CabinetInterseason } from './player-cabinet-interseason.mjs';

/** Internal server adapter. Called only after /account verifies the owner using
 * getUser, canonical Discord identity, RLS link and resolved profile.
 * Not a request endpoint. No user-supplied target ID or write operations. */
export async function loadVerifiedCabinetInterseason(playerId: string): Promise<CabinetInterseason> {
  if (!playerCabinetEnabled(process.env) || process.env.IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED !== 'true') {
    return { kind: 'not-ready' };
  }
  try {
    const { supabaseAdmin } = await import('./supabase-admin');
    const { getPublishedInterseason } = await import('./interseason-public-data');
    return await loadPersonalInterseason(playerId, true, {
      async memberships(id) {
        const { data, error, count } = await supabaseAdmin.from('il_interseason_participants')
          .select('tournament_id', { count: 'exact' }).eq('player_id', id).order('tournament_id').limit(CABINET_MEMBERSHIP_LIMIT + 1);
        if (error || !data || count !== data.length) throw new Error('Membership read incomplete');
        return data.map(row => row.tournament_id as string);
      },
      async events(ids) {
        const { data, error } = await supabaseAdmin.from('il_interseason_tournaments')
          .select('id,slug,kind,status').in('id', ids).limit(CABINET_MEMBERSHIP_LIMIT + 1);
        if (error || !data) throw new Error('Event read failed');
        return data;
      },
      snapshot: getPublishedInterseason,
    });
  } catch {
    return { kind: 'unavailable' };
  }
}

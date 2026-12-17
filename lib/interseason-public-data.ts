import 'server-only';
import { supabaseAdmin } from './supabase-admin';
import { hasConsistentInterseasonAwards } from './interseason-completion.mjs';

/** Only published, active or completed event information leaves the server. */
export type PublicEvent = {
  id: string; slug: string; title: string; kind: string;
  participant_count: number | null; status: string;
  champion_player_id: string | null; finalist_player_id: string | null;
  created_at: string; revision?: number; dq_outcome?: boolean;
};
export type PublicParticipant = { player_id: string; display_name_snapshot: string | null };
export type PublicTie = {
  tie_key: string; bracket: string; round_no: number; position_no: number;
  legs_required: number; special: string | null;
  source_a_kind: string; source_a_player_id: string | null; source_a_tie_key: string | null;
  source_b_kind: string; source_b_player_id: string | null; source_b_tie_key: string | null;
  disqualified_player_a_id?: string | null; disqualified_player_b_id?: string | null;
  tie_break_winner_player_id: string | null;
};
export type PublicGame = {
  tie_key: string; leg_number: number; player_a_id: string; player_b_id: string;
  goals_a: number | null; goals_b: number | null; status: string;
};
const FIELDS = 'id,slug,title,kind,participant_count,status,champion_player_id,finalist_player_id,created_at';
const PUBLISHED = ['active','completed'];
export async function listPublishedInterseason(): Promise<PublicEvent[]> {
  const { data, error } = await supabaseAdmin.from('il_interseason_tournaments')
    .select(FIELDS).eq('kind', 'double_elimination').in('status', PUBLISHED).order('created_at', { ascending: false }).limit(30);
  if (error) return []; // Schema not deployed -> public empty state, never a fake tournament.
  return (data || []) as PublicEvent[];
}
export async function getPublishedInterseason(slug: string): Promise<null | {
  tournament: PublicEvent; participants: PublicParticipant[]; ties: PublicTie[]; games: PublicGame[];
}> {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 90) return null;
  // One SQL statement returns all related rows from the same MVCC snapshot.
  // No fallback to separate queries when the new schema is not installed.
  const { data, error } = await supabaseAdmin.rpc('il_interseason_snapshot_v1', { p_slug: slug });
  if (error || !data || !data.tournament || !Array.isArray(data.participants) ||
      !Array.isArray(data.ties) || !Array.isArray(data.games) ||
      !hasConsistentInterseasonAwards(data.tournament, data.awards)) return null;
  return data as { tournament: PublicEvent; participants: PublicParticipant[]; ties: PublicTie[]; games: PublicGame[] };
}

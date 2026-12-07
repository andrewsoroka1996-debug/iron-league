import 'server-only';
import { supabaseAdmin } from './supabase-admin';

/** Only published, active or completed event information leaves the server. */
export type PublicEvent = {
  id: string; slug: string; title: string; kind: string;
  participant_count: number | null; status: string;
  champion_player_id: string | null; finalist_player_id: string | null;
  created_at: string;
};
export type PublicParticipant = { player_id: string; display_name_snapshot: string | null };
export type PublicTie = {
  tie_key: string; bracket: string; round_no: number; position_no: number;
  legs_required: number; special: string | null;
  source_a_kind: string; source_a_player_id: string | null; source_a_tie_key: string | null;
  source_b_kind: string; source_b_player_id: string | null; source_b_tie_key: string | null;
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
  const { data: tournament, error } = await supabaseAdmin.from('il_interseason_tournaments')
    .select(FIELDS).eq('slug', slug).in('status', PUBLISHED).maybeSingle();
  if (error || !tournament) return null;
  const id = tournament.id;
  const [participants, ties, games] = await Promise.all([
    supabaseAdmin.from('il_interseason_participants')
      .select('player_id,display_name_snapshot').eq('tournament_id', id).order('initial_slot'),
    supabaseAdmin.from('il_interseason_ties')
      .select('tie_key,bracket,round_no,position_no,legs_required,special,source_a_kind,source_a_player_id,source_a_tie_key,source_b_kind,source_b_player_id,source_b_tie_key,tie_break_winner_player_id')
      .eq('tournament_id', id),
    supabaseAdmin.from('il_interseason_games')
      .select('tie_key,leg_number,player_a_id,player_b_id,goals_a,goals_b,status')
      .eq('tournament_id', id),
  ]);
  if (participants.error || ties.error || games.error || !participants.data || !ties.data || !games.data) return null;
  return {
    tournament: tournament as PublicEvent,
    participants: participants.data as PublicParticipant[],
    ties: ties.data as PublicTie[],
    games: games.data as PublicGame[],
  };
}

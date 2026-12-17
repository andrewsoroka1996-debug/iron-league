export type InterseasonGame = {
  tie_key: string; leg_number: 1 | 2;
  player_a_id: string; player_b_id: string;
  goals_a: number | null; goals_b: number | null;
  status: 'scheduled' | 'approved';
};
export type InterseasonResultCommand =
  | { kind: 'approve-game'; tieKey: string; legNumber: 1 | 2; playerA: string; playerB: string; goalsA: number; goalsB: number }
  | { kind: 'resolve-tie'; tieKey: string; playerA: string; playerB: string; winnerId: string };
export type InterseasonResultSnapshot = {
  tournament: { participant_count: number | null; kind: string; status: string; champion_player_id?: string | null; finalist_player_id?: string | null };
  participants: readonly { player_id: string; display_name_snapshot: string | null }[];
  ties: readonly unknown[];
  games: readonly InterseasonGame[];
};
export function planInterseasonResult(snapshot: InterseasonResultSnapshot, command: InterseasonResultCommand): {
  gameUpdate: InterseasonGame | null;
  tieUpdate: { tie_key: string; tie_break_winner_player_id: string } | null;
  newGames: InterseasonGame[];
  completion: { champion_player_id: string | null; finalist_player_id: string | null } | null;
};

export const OFFICIAL_DRAW_ERROR: string;
export function officialResultWouldDraw(legsRequired: number, games: readonly InterseasonGame[], proposed: InterseasonGame): boolean;
export function planOfficialInterseasonResult(snapshot: InterseasonResultSnapshot, command: Extract<InterseasonResultCommand, {kind:'approve-game'}>): ReturnType<typeof planInterseasonResult>;

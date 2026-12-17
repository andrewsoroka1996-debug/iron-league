export type PublishedNode = {
  id: string;
  bracket: 'U' | 'L' | 'G';
  round: number;
  index: number;
  legs: number;
  status: string;
  playerA: string | null;
  playerB: string | null;
  winnerId: string | null;
  loserId: string | null;
  aggregateA: number | null;
  aggregateB: number | null;
  sourceA: { kind: string; playerId?: string; tieId?: string; vacant?: boolean };
  sourceB: { kind: string; playerId?: string; tieId?: string; vacant?: boolean };
  special: string | null;
};
export function preparePublishedInterseasonView(
  tournament: { participant_count: number | null },
  participants: readonly { player_id: string; display_name_snapshot: string | null }[],
  ties: readonly unknown[],
  games: readonly unknown[],
): {
  names: Record<string, string>;
  nodes: PublishedNode[];
  championId: string | null;
  finalistId: string | null;
  finished: boolean;
  resetRequired: boolean | null;
  games: readonly unknown[];
};

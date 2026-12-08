import type { PublicEvent, PublicParticipant, PublicTie, PublicGame } from './interseason-public-data';
export type CabinetSnapshot = { tournament: PublicEvent; participants: PublicParticipant[]; ties: PublicTie[]; games: PublicGame[] };
export type CabinetEvent = {
  id: string; slug: string; title: string; eventStatus: 'active' | 'completed';
  state: 'champion' | 'finalist' | 'eliminated' | 'playing' | 'waiting'; scheduled: number; approved: number;
  games: { key: string; tieKey: string; leg: number; bracket: 'U' | 'L' | 'G'; round: number; legsRequired: number;
    opponentId: string; opponentName: string; playerIsA: boolean; goalsFor: number | null; goalsAgainst: number | null;
    status: 'scheduled' | 'approved' }[];
  currentTies: { tieKey: string; bracket: 'U' | 'L' | 'G'; round: number; status: string }[];
};
export type CabinetInterseason = { kind: 'not-ready' | 'unavailable' } | { kind: 'ready'; events: CabinetEvent[] };
export function playerCabinetEnabled(env: Readonly<Record<string,string | undefined>>): boolean;
export const CABINET_MEMBERSHIP_LIMIT: number;
export function projectPersonalInterseason(snapshot: CabinetSnapshot, playerId: string): CabinetEvent;
export function loadPersonalInterseason(playerId: string, schemaReady: boolean, readers: {
  memberships: (id: string) => Promise<string[]>;
  events: (ids: string[]) => Promise<{id: string; slug: string; kind: string; status: string}[]>;
  snapshot: (slug: string) => Promise<CabinetSnapshot | null>;
}): Promise<CabinetInterseason>;

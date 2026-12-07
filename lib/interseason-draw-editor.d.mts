export type InterseasonFormat = 48 | 64;
export type DrawPair = { a: string | null; b: string | null };
export type DrawDraft = {
  format: InterseasonFormat;
  rosterIds: string[];
  rosterLocked: boolean;
  pairs: DrawPair[];
};
export type BracketNode = {
  id: string;
  bracket: 'U' | 'L' | 'G';
  round: number;
  index: number;
  legs: number;
  sourceA: { kind: string; playerId?: string; tieId?: string };
  sourceB: { kind: string; playerId?: string; tieId?: string };
  special: string | null;
};
export type Preview = {
  bracket: { participantCount: number; participantIds: string[]; nodes: BracketNode[] };
  evaluated: {
    ties: Array<BracketNode & { status: string; playerA: string | null; playerB: string | null; winnerId: string | null; loserId: string | null }>;
    championId: string | null;
    finalistId: string | null;
    finished: boolean;
    resetRequired: boolean | null;
  };
};
export function createDrawDraft(format: InterseasonFormat): DrawDraft;
export function isByePosition(format: InterseasonFormat, zeroBasedIndex: number): boolean;
export function selectRosterPlayer(draft: DrawDraft, playerId: string, catalogIds: string[]): DrawDraft;
export function lockDrawRoster(draft: DrawDraft, catalogIds: string[]): DrawDraft;
export function pairIsComplete(draft: DrawDraft, zeroBasedIndex: number): boolean;
export function countCompletedPairs(draft: DrawDraft): number;
export function firstUnfilledPair(draft: DrawDraft): number;
export function getAvailablePlayerIds(draft: DrawDraft, editingIndex?: number): string[];
export function assignDrawPair(draft: DrawDraft, index: number, playerA: string, playerB?: string | null): DrawDraft;
export function clearDrawPair(draft: DrawDraft, index: number): DrawDraft;
export function prepareBracketPreview(draft: DrawDraft): Preview;
export function getDrawSummary(draft: DrawDraft): {
  format: InterseasonFormat;
  roster: number;
  pairCount: number;
  remainingPairCount: number;
  readyForPreview: boolean;
  byes: number;
};
export function restoreDrawDraft(input: unknown, catalogIds: string[]): DrawDraft;

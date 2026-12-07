import type { DrawDraft } from './interseason-draw-editor.mjs';
export type InterseasonPublication = {
  schema_version: 1;
  slug: string;
  title: string;
  participant_count: 48 | 64;
  participants: { player_id: string; initial_slot: number; display_name_snapshot: string }[];
  ties: {
    tie_key: string;
    bracket: 'U' | 'L' | 'G';
    round_no: number;
    position_no: number;
    legs_required: number;
    source_a_kind: string;
    source_a_player_id: string | null;
    source_a_tie_key: string | null;
    source_b_kind: string;
    source_b_player_id: string | null;
    source_b_tie_key: string | null;
    special: string | null;
  }[];
};
export function prepareInterseasonPublication(
  input: { schemaVersion: 1; slug: string; title: string; draft: DrawDraft } | unknown,
  directory: readonly { id: string; nickname: string }[],
): InterseasonPublication;

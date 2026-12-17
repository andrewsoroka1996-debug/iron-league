import type {
  prepareInterseasonAdminView,
  AdminNode,
} from "./interseason-admin-view.mjs";
import type { InterseasonGame } from "./interseason-result-plan.mjs";
export type DQRequest = {
  mode: "preview" | "apply";
  slug: string;
  expectedRevision: number;
  reason: string;
  previewHash: string | null;
  command: {
    kind: "double-disqualify" | "undo-double-disqualification";
    tieKey: string;
    playerA: string;
    playerB: string;
  };
};
export type DQPlan = {
  changedTies: { before: AdminNode; after: AdminNode }[];
  removedGames: InterseasonGame[];
  newGames: InterseasonGame[];
  completion: {
    status: string;
    champion_player_id: string | null;
    finalist_player_id: string | null;
  };
};
export function dqEnabled(env: Record<string, string | undefined>): boolean;
export function parseDQ(body: unknown): DQRequest;
export function planDoubleDisqualification(
  snapshot: Parameters<typeof prepareInterseasonAdminView>[0],
  command: DQRequest["command"],
): DQPlan;

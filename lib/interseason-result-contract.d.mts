import type { InterseasonResultCommand } from './interseason-result-plan.mjs';
export function interseasonResultsEnabled(env: Record<string, string | undefined> | undefined): boolean;
export function parseInterseasonResultRequest(body: unknown): {
  slug: string; expectedRevision: number;
  command: Extract<InterseasonResultCommand, {kind: 'approve-game'}>;
};

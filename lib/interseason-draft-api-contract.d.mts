import type { DrawDraft } from './interseason-draw-editor.mjs';
export type InterseasonDraftDocument = DrawDraft & { schemaVersion: 1 };
export type InterseasonDraftRecord = {
  slug: string;
  title: string;
  draft: InterseasonDraftDocument;
  revision: number;
};
export function validInterseasonSlug(value: unknown): boolean;
export function prepareInterseasonDraftSave(
  input: unknown,
  directory: readonly { id: string; nickname: string }[],
): { slug: string; title: string; draft: InterseasonDraftDocument; expectedRevision: number };
export function prepareInterseasonDraftLoaded(
  row: unknown,
  requestedSlug: string,
  directory: readonly { id: string; nickname: string }[],
): InterseasonDraftRecord;

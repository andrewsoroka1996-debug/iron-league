import type { AdminView, AdminNode, makeInterseasonAdminCommand } from './interseason-admin-view.mjs';
export type ScoreDraft={leg:1|2;a:string;b:string};
export type ScoreCommand=ReturnType<typeof makeInterseasonAdminCommand>;
export function prepareAdminScores(view:AdminView,node:AdminNode,drafts:ScoreDraft[]):ScoreCommand[];
export function submitAdminScores(view:AdminView,node:AdminNode,drafts:ScoreDraft[],write:(body:ScoreCommand)=>Promise<unknown>,read:(slug:string)=>Promise<AdminView|null>):Promise<{confirmed:number;error:string|null}>;

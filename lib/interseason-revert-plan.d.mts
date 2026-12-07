import type { InterseasonGame } from './interseason-result-plan.mjs';
import type { prepareInterseasonAdminView } from './interseason-admin-view.mjs';
export type RevertCommand = {kind:'revert-game';tieKey:string;legNumber:1|2;playerA:string;playerB:string;goalsA:number;goalsB:number};
export type RevertRequest = {mode:'preview'|'apply';slug:string;expectedRevision:number;command:RevertCommand;reason:string;previewHash:string|null};
export type RevertPlan = {previousGame:InterseasonGame;previousTieBreakWinner:string|null;removedGames:InterseasonGame[];changedTies:{tieKey:string;beforeStatus:string;afterStatus:string;beforePlayerA:string|null;beforePlayerB:string|null;afterPlayerA:string|null;afterPlayerB:string|null;beforeWinner:string|null;afterWinner:string|null;beforeAggregate:(number|null)[];afterAggregate:(number|null)[]}[]};
export function interseasonRevertEnabled(env:Record<string,string|undefined>|undefined):boolean;
export function parseInterseasonRevertRequest(body:unknown):RevertRequest;
export function planInterseasonRevert(snapshot:Parameters<typeof prepareInterseasonAdminView>[0],command:RevertCommand):RevertPlan;

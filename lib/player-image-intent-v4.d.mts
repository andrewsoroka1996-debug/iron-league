import type {SupabaseClient} from '@supabase/supabase-js';
import type {ImageActor,ImageSlot,ImageOperationDeps} from './player-image-operation.mjs';
export type IntentTarget={playerId:string;slot:ImageSlot;actor:ImageActor};
export type IntentIssue=IntentTarget&{action:'replace'|'delete';version:string};
export type IntentBinding=IntentTarget&{action:'replace'|'delete';intentId:string};
export type IntentConsume=IntentTarget&{intentId:string}&({action:'replace';bytes:Uint8Array;mime:string}|{action:'delete';bytes?:never;mime?:never});
export type IntentOutcome={status:'invalid'}|{status:'uncertain'|'pending'|'committed'|'aborted';intentId:string}|{status:'issued'|'cancelled'|'expired'|'stale';intentId:string;expiresAt:string};
export type IntentSnapshot={status:'invalid'|'unavailable'}|{status:'ready';slot:ImageSlot;version:string|null;pending:boolean;url:string|null};
export type IntentDeps={
  snapshot(b:IntentTarget):Promise<unknown>;
  issue(b:IntentIssue&{intentId:string}):Promise<unknown>;
  readBinding(id:string):Promise<unknown>;
  inspect(b:IntentBinding,cancel:boolean):Promise<unknown>;
  consume(b:IntentBinding):Promise<unknown>;
  resolve(b:IntentBinding,resolution:'commit'|'abort'):Promise<unknown>;
  optimize:ImageOperationDeps['optimize'];
  upload:ImageOperationDeps['upload'];
};
export function createPlayerImageIntentService(deps:IntentDeps):{
  snapshot(input:IntentTarget):Promise<IntentSnapshot>;
  issue(input:IntentIssue):Promise<IntentOutcome>;
  inspect(input:IntentBinding,cancel?:boolean):Promise<IntentOutcome>;
  consume(input:IntentConsume):Promise<IntentOutcome>;
};
export function createPlayerImageIntentAdapters(client:SupabaseClient,optimize:IntentDeps['optimize']):IntentDeps;

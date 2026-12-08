import type { SupabaseClient } from '@supabase/supabase-js';
import type sharp from 'sharp';
import type { ImageInput, ImageOperationDeps, ImageSettings } from './player-image-operation.mjs';
export const IMAGE_MULTIPART_MAX_BYTES:number;
export function imageWriteSwitches(env:Readonly<Record<string,string|undefined>>,cutoverImplemented:boolean):boolean;
export function validImagePlayerId(id:unknown):id is string;
export function parsePlayerImageForm(form:FormData):Promise<Omit<Extract<ImageInput,{action:'replace'}>,'playerId'|'actor'>|Omit<Extract<ImageInput,{action:'delete'}>,'playerId'|'actor'>|null>;
export function optimizePlayerImage(factory:typeof sharp,bytes:Uint8Array,mime:string,settings:ImageSettings):Promise<Uint8Array>;
export function createPlayerImageAdapters(client:SupabaseClient,optimize:ImageOperationDeps['optimize']):ImageOperationDeps & {listPending(playerId:string):Promise<unknown>;candidates():Promise<unknown>;remove(bucket:string,path:string):Promise<void>;ack(bucket:string,path:string):Promise<unknown>};

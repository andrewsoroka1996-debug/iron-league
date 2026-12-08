export type ImageSlot = 'emblem'|'game_profile'|'main_squad';
export type ImageActor = {kind:'player'|'admin';userId:string;discordId:string};
export type ImageInput = {playerId:string;slot:ImageSlot;actor:ImageActor} & ({action:'replace';bytes:Uint8Array;mime:string}|{action:'delete';bytes?:never;mime?:never});
export type ImageOperation = {id:string;playerId:string;slot:ImageSlot;action:'replace'|'delete';actor:ImageActor};
export type ImageSettings = {width:number;height:number;quality:number;alphaQuality:number;effort:number;limitInputPixels:number;fit:'inside';withoutEnlargement:true};
export const MAX_IMAGE_BYTES:number;
export const MAX_IMAGE_PIXELS:number;
export function imageSettings(slot:ImageSlot):ImageSettings;
export function imageSignature(bytes:unknown,mime:unknown):boolean;
export type ImageOperationDeps = {
  begin(op:ImageOperation):Promise<unknown>;
  resolve(op:ImageOperation,resolution:'commit'|'abort'):Promise<unknown>;
  readOperation(id:string):Promise<unknown>;
  optimize(bytes:Uint8Array,mime:string,settings:ImageSettings):Promise<Uint8Array>;
  upload(bucket:string,path:string,bytes:Uint8Array):Promise<void>;
};
export function runPlayerImageOperation(input:ImageInput,deps:ImageOperationDeps):Promise<{status:'invalid'}|{status:'committed'|'aborted'|'uncertain';operationId:string}>;
export function cleanRetiredPlayerImages(deps:{candidates():Promise<unknown>;remove(bucket:string,path:string):Promise<void>;ack(bucket:string,path:string):Promise<unknown>}):Promise<{cleaned:number;failed:number;unavailable:boolean}>;

type Env=Readonly<Record<string,string|undefined>>;
export const ADMIN_IMAGE_API_IMPLEMENTED:boolean;
export function imageWriterMode(env:Env,cutoverImplemented:boolean):'legacy'|'shared'|'blocked';
export function adminImageWriteEnabled(env:Env,cutoverImplemented:boolean,adminImplemented:boolean):boolean;
export function decodeAdminImagePassword(value:unknown):string|null;
export type AdminImageTarget='legacy'|'dynamic'|'unknown'|'unavailable';
export function classifyAdminImageTarget(playerId:string,legacyPlayers:readonly {id:string;nickname:string}[],dynamicEnabled:boolean,legacy:unknown,dynamic:unknown):AdminImageTarget;

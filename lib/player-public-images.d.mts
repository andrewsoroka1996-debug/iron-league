export type PublicPlayerImage={slot:'game_profile'|'main_squad';url:string};
export type PublicPlayerImages={kind:'not-ready'|'unavailable'}|{kind:'ready';images:PublicPlayerImage[]};
export function publicPlayerImagesEnabled(env:Readonly<Record<string,string|undefined>>,cutoverImplemented:boolean):boolean;
export function projectPublicPlayerImages(playerId:unknown,inventory:unknown):PublicPlayerImages;
export function loadPublicPlayerImages(playerId:unknown,enabled:boolean,reader:(id:string)=>Promise<unknown>):Promise<PublicPlayerImages>;

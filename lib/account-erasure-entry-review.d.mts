export type ErasureActor = {userId:string; discordId:string; sessionId:string};
export type ErasureEnv = Readonly<Record<string,string|undefined>>;
export function erasureReviewEnabled(env:ErasureEnv):boolean;
export function erasureOrdinaryDiscordAllowed(discordId:unknown,adminEnv:unknown):boolean;
export function erasureActorAllowed(actor:unknown,adminEnv:unknown):boolean;
export function erasureConfirmationValid(body:unknown):boolean;
export function erasureFreshProofValid(actor:unknown,proof:unknown,now:number):boolean;

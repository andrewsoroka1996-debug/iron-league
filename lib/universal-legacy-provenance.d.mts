export type LegacyGameReference={source:'season';key:string;matchId:string}|{source:'interseason';key:string;tournamentId:string;tieKey:string;legNumber:number};
export function legacyGameReference(key:unknown):LegacyGameReference|null;
export function uniqueGameReferences<T extends {source:'season'|'interseason'|'universal';key:string}>(references:readonly T[]):T[];

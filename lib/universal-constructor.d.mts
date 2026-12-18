import type {StageRules,SeriesFormat} from './universal-tournament-contract.mjs';
import type {StageState} from './universal-stage-engine.mjs';
export type ConstructorInput={requestId:string;title:string;name:string;rules:StageRules;playerIds:string[];technical?:true;draw?:(string|null)[];groups?:string[][];roundSeries?:Record<string,SeriesFormat>;bronzeSeries?:SeriesFormat};
export type ConstructorPreview={configuration:ConstructorInput;stage:Readonly<StageState>;counts:{participants:number;slots:number;byes:number;ready:number;waiting:number;games:number}};
export const PREVIEW_ORG:string;
export function prepareUniversalConstructor(raw:unknown,organizationId:string,allowedPlayerIds:readonly string[],scope?:{tournamentId:string;entryIds:Record<string,string>;newId:()=>string}|null):Readonly<ConstructorPreview>;
export function constructorPreviewEnabled(env:Readonly<Record<string,string|undefined>>):boolean;
export function constructorPublicationEnabled(env:Readonly<Record<string,string|undefined>>):boolean;

import 'server-only';
import archiveJson from '../data/interseason-history.json';
import { players } from '../data/players';
import { validateHistoricalArchive, historicalStatsEvents, type HistoricalArchive } from './interseason-history.mjs';
import { interseasonStatsEnabled, summarizeInterseason } from './player-interseason-stats.mjs';
let verified:HistoricalArchive|undefined;
function archive(){return verified ??= validateHistoricalArchive(archiveJson as HistoricalArchive,players);}
export function listHistoricalEvents(){return interseasonStatsEnabled(process.env)?archive().events:[];}
export function getHistoricalEvent(slug:string){return listHistoricalEvents().find(e=>e.slug===slug);}
export function listHistoricalProfiles(){return interseasonStatsEnabled(process.env)?archive().newHistoricalProfiles:[];}
export function historicalNames(){return Object.fromEntries([...players,...archive().newHistoricalProfiles].map(p=>[p.id,p.nickname]));}
export function getHistoricalStatsEvents(id:string){return interseasonStatsEnabled(process.env)?historicalStatsEvents(archive(),id):[];}
export function getHistoricalProfileStats(id:string){return summarizeInterseason(getHistoricalStatsEvents(id));}

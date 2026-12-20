import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import type {Metadata} from 'next';
import AccountExperienceFrame from '../../components/account-ui/AccountExperienceFrame';
import PlayerCabinetWorkspace from '../../components/player-account/PlayerCabinetWorkspace';
import UniversalCabinetRequests,{type CabinetPreviewData} from '../../components/player-account/UniversalCabinetRequests';
import PlayerCabinetMatches from '../../components/player-account/PlayerCabinetMatches';
import {HistoryTabs} from '../../components/player-account/PlayerCabinetHistory';
import type {CabinetGame} from '../../lib/player-cabinet-season.mjs';
import type {CabinetHistory} from '../../lib/player-cabinet-history.mjs';
import type {Match} from '../../lib/universal-requests.mjs';
import '../account/il-account-theme.css';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Локальний перегляд організацій у кабінеті',robots:{index:false,follow:false}};
export default async function OrganizationCabinetPreview(){
 if(process.env.NODE_ENV!=='development'||process.env.VERCEL||process.env.VERCEL_ENV||process.env.IRON_LEAGUE_ORGANIZATION_CABINET_PREVIEW!=='true')notFound();
 const h=await headers();
 if(!/^(localhost|127\.0\.0\.1):(3000|3001)$/.test(h.get('host')??'')||h.get('x-forwarded-host')&&h.get('x-forwarded-host')!==h.get('host'))notFound();
 // Synthetic presentation-only fixtures; no database, session, or private data.
 const orgId='00000000-0000-4000-8000-000000000001',tournamentId='00000000-0000-4000-8000-000000000002',stageId='00000000-0000-4000-8000-000000000003';
 const base:Match={orgId,organization:'Партнерська організація 1',tournamentId,tournament:'Кубок партнера',stageId,stage:'Перший етап',gameId:'00000000-0000-4000-8000-000000000004',gameRevision:0,nodeKey:'r1-p1',number:1,playerA:'preview-player',playerB:'preview-opponent',nameA:'Гравець 1',nameB:'Гравець 2',round:1,series:'aggregate_two',kind:'playoff',slotStatus:'open',stageStatus:'published',tournamentStatus:'published',tournamentRevision:1,stageRevision:1,requiredEvidence:true,homeSide:'A',status:'scheduled',goalsA:null,goalsB:null,decider:null,winnerSide:null,pendingId:null,pendingGoalsA:null,pendingGoalsB:null};
 const played:Match={...base,status:'played',goalsA:3,goalsB:1,winnerSide:'A'};
 const next:Match={...base,gameId:'00000000-0000-4000-8000-000000000005',number:2,homeSide:'B'};
 const fixture:CabinetPreviewData={organizations:[{orgId,organization:base.organization,hasMatches:true,hasHistory:true,tournaments:[{tournamentId,tournament:base.tournament,hasMatches:true,hasHistory:true}]}],matches:{items:[{orgId,tournamentId,stageId,tieId:'00000000-0000-4000-8000-000000000006',games:[played,next]}],more:false,emblems:{}},history:{items:[{...played,id:'00000000-0000-4000-8000-000000000007',authorPlayer:base.playerA,state:'approved',previousId:null,createdAt:'2026-12-20T10:00:00Z',reason:null,hadEvidence:false,evidenceAvailable:false,comment:null,goalsA:3,goalsB:1}],more:false}};
 const legacyGame:CabinetGame={key:'preview-il-1',matchId:'preview-il-1',source:'interseason',competitionKey:'preview-il-cup',competitionLabel:'Кубок Iron League · приклад',season:null,stage:null,groupName:null,round:4,week:null,leg:1,opponentId:base.playerB,opponentName:base.nameB,home:true,status:'scheduled',goalsFor:null,goalsAgainst:null,groupKey:'preview-il-group',seriesId:'preview-il-series',seriesHomeId:base.playerA,seriesAwayId:base.playerB,isTiebreak:false,twoLeg:true,tieLabel:'Верхня сітка · Раунд 4'};
 const legacyGames:CabinetGame[]=[legacyGame,{...legacyGame,key:'preview-il-2',matchId:'preview-il-2',leg:2,home:false},...Array.from({length:6},(_,i):CabinetGame=>({...legacyGame,key:'preview-il-past-'+i,matchId:'preview-il-past-'+i,groupKey:'preview-il-past-'+i,round:1+i,leg:null,twoLeg:false,seriesId:null,status:'finished',goalsFor:2,goalsAgainst:1}))];
 const stats={matches:0,wins:0,draws:0,losses:0,goalsFor:0,goalsAgainst:0,goalDifference:0};
 const legacyHistory:CabinetHistory={personal:{kind:'ready',games:[],stats},coop:{kind:'ready',games:[],stats},archive:{kind:'ready',games:[],stats,tournaments:[]}};
 const legacyMatches=<HistoryTabs history={legacyHistory} current={legacyGames}><PlayerCabinetMatches games={legacyGames} partial={false} ownerPlayerId={base.playerA} nickname={base.nameA}/></HistoryTabs>;
 const placeholder=<section className="rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5">Iron League · локальний приклад. Оберіть партнерську організацію.</section>;
 const empty=<p className="p-4 text-slate-300">У цьому перегляді перевіряємо лише перемикач, матчі та заявки.</p>;
 return <AccountExperienceFrame><div className="mx-auto max-w-7xl px-4 pt-4"><p className="rounded-xl border border-amber-400/30 bg-[#17243d] p-3 text-sm text-amber-200">Локальний макет · вигадані дані. Подання результату і доступ до Supabase вимкнено.</p></div><PlayerCabinetWorkspace nickname="Гравець 1" profileHref="#" preview panels={{overview:empty,matches:<UniversalCabinetRequests playerId={base.playerA} mode="matches" legacy={legacyMatches} previewData={fixture}/>,results:<UniversalCabinetRequests playerId={base.playerA} mode="history" legacy={placeholder} previewData={fixture}/>,tournaments:empty,profile:empty,settings:empty}}/></AccountExperienceFrame>;
}

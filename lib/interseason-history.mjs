// Immutable historical format; never fed into the live bracket or match writers.
const requireValue=(ok,message)=>{if(!ok) throw Error(`Historical archive: ${message}`)};
const sameSet=(a,b)=>a.length===b.length&&new Set(a).size===a.length&&a.every(x=>b.includes(x));
const score=x=>Number.isInteger(x)&&x>=0&&x<=99;
const pairKey=(a,b)=>[a,b].sort().join(':');
export function validateHistoricalArchive(archive, catalog) {
  requireValue(archive.schemaVersion===1&&archive.events.length===2,'schema');
  const catalogIds=catalog.map(p=>p.id);
  const extra=archive.newHistoricalProfiles;
  requireValue(extra.length===1&&extra[0].id==='jackson-ua89'&&extra[0].nickname==='Jackson_UA89'&&extra[0].account===null&&!catalogIds.includes(extra[0].id)&&!catalog.some(p=>p.nickname.toLowerCase()===extra[0].nickname.toLowerCase()),'historical identity');
  const allowed=new Set([...catalogIds,...extra.map(p=>p.id)]), slugs=new Set();
  for(const e of archive.events){
    requireValue(['iron-national-cup','iron-trend-cup'].includes(e.slug)&&!slugs.has(e.slug)&&e.status==='completed'&&e.startDate===null&&e.endDate===null,'event identity');slugs.add(e.slug);
    const series=e.slug==='iron-national-cup';
    requireValue(e.format===(series?'groups-and-win-series':'groups-and-single-game-playoff'),'format');
    const members=e.participants.map(p=>p.playerId);
    requireValue(members.length===32&&new Set(members).size===32&&members.every(id=>allowed.has(id))&&new Set(e.participants.map(p=>p.sourceCompetitorId)).size===32,'members');
    const ids=new Set();let goals=0,draws=0;
    const checkGame=g=>{requireValue(typeof g.id==='string'&&g.id.length>0&&!ids.has(g.id)&&members.includes(g.homeId)&&members.includes(g.awayId)&&g.homeId!==g.awayId&&score(g.homeGoals)&&score(g.awayGoals),'game');ids.add(g.id);goals+=g.homeGoals+g.awayGoals;draws+=Number(g.homeGoals===g.awayGoals);};
    requireValue(e.groups.length===4&&sameSet(e.groups.flatMap(g=>g.standings.map(s=>s.playerId)),members)&&e.groupGames.length===112,'groups');
    for(const g of e.groupGames)checkGame(g);
    const qualified=[];
    for(const [i,group] of e.groups.entries()){
      const rows=group.standings,players=rows.map(s=>s.playerId),games=e.groupGames.filter(g=>g.group===group.number);
      requireValue(group.number===i+1&&rows.length===8&&games.length===28&&new Set(games.map(g=>pairKey(g.homeId,g.awayId))).size===28&&games.every(g=>players.includes(g.homeId)&&players.includes(g.awayId)&&Number.isInteger(g.round)&&g.round>=1&&g.round<=7),'group schedule');
      for(let round=1;round<=7;round++)requireValue(sameSet(games.filter(g=>g.round===round).flatMap(g=>[g.homeId,g.awayId]),players),'round');
      for(const [rank,s] of rows.entries()){
        const own=games.filter(g=>g.homeId===s.playerId||g.awayId===s.playerId).map(g=>g.homeId===s.playerId?[g.homeGoals,g.awayGoals]:[g.awayGoals,g.homeGoals]);
        const w=own.filter(([a,b])=>a>b).length,d=own.filter(([a,b])=>a===b).length,l=own.length-w-d,gf=own.reduce((n,g)=>n+g[0],0),ga=own.reduce((n,g)=>n+g[1],0);
        requireValue(s.rank===rank+1&&s.matchesPlayed===7&&s.wins===w&&s.draws===d&&s.losses===l&&s.scoreFor===gf&&s.scoreAgainst===ga&&s.scoreDifference===gf-ga&&s.points===3*w+d,'standings');
        if(rank<4)qualified.push(s.playerId);
      }
    }
    requireValue(e.playoffPairs.length===15&&new Set(e.playoffPairs.map(p=>p.id)).size===15,'playoff');
    let previous=qualified;
    for(let round=1;round<=4;round++){
      const pairs=e.playoffPairs.filter(p=>p.round===round).sort((a,b)=>a.position-b.position);
      requireValue(pairs.length===2**(4-round)&&sameSet(pairs.flatMap(p=>[p.playerA,p.playerB]),previous),'advancement');
      for(const [index,p] of pairs.entries()){
        requireValue(p.position===index+1&&(series?[2,3].includes(p.games.length):p.games.length===1),'series length');
        if(round>1)requireValue(sameSet([p.playerA,p.playerB],previous.slice(index*2,index*2+2)),'bracket routing');
        let a=0,b=0;
        for(const [leg,g] of p.games.entries()){
          checkGame(g);requireValue(g.leg===leg+1&&sameSet([g.homeId,g.awayId],[p.playerA,p.playerB]),'series game');
          const diff=(g.homeGoals-g.awayGoals)*(g.homeId===p.playerA?1:-1);a+=Number(diff>0);b+=Number(diff<0);
        }
        requireValue(a!==b&&p.winnerId===(a>b?p.playerA:p.playerB)&&(!series||(p.seriesWinsA===a&&p.seriesWinsB===b)),'series winner');
      }
      previous=pairs.map(p=>p.winnerId);
    }
    const final=e.playoffPairs.find(p=>p.round===4),semi=e.playoffPairs.filter(p=>p.round===3).map(p=>p.playerA===p.winnerId?p.playerB:p.playerA);
    requireValue(final.winnerId===e.championId&&e.finalistId===(final.playerA===e.championId?final.playerB:final.playerA)&&e.thirdPlace.status==='no-result'&&sameSet([e.thirdPlace.playerA,e.thirdPlace.playerB],semi),'awards');
    requireValue(ids.size===e.totals.matches&&goals===e.totals.goals&&draws===e.totals.draws&&ids.size===(series?145:127),'totals');
  }
  return archive;
}
export function historicalStatsEvents(archive,playerId){
  return archive.events.filter(e=>e.participants.some(p=>p.playerId===playerId)).map(e=>{
    const id=`archive:${e.slug}`;
    const games=[...e.groupGames,...e.playoffPairs.flatMap(p=>p.games)].filter(g=>g.homeId===playerId||g.awayId===playerId).map(g=>({key:`${id}:${g.id}`,status:'approved',goalsFor:g.homeId===playerId?g.homeGoals:g.awayGoals,goalsAgainst:g.homeId===playerId?g.awayGoals:g.homeGoals}));
    return {id,slug:e.slug,title:e.title,eventStatus:'completed',state:e.championId===playerId?'champion':e.finalistId===playerId?'finalist':'eliminated',scheduled:0,approved:games.length,games};
  });
}

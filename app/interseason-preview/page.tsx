import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import InterseasonDoubleEliminationBracket from '../../components/InterseasonDoubleEliminationBracket';
import { buildInterseasonBracket } from '../../lib/interseason-double-elimination.mjs';
import { preparePublishedInterseasonView } from '../../lib/interseason-public-bracket.mjs';
import type { BracketNode } from '../../lib/interseason-draw-editor.mjs';
import type { PublicGame } from '../../lib/interseason-public-data';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {title:'Локальний макет міжсезонної сітки',robots:{index:false,follow:false}};

// Synthetic, read-only display fixture. Not a tournament, no database or evidence calls.
export default async function InterseasonPreview({searchParams}:{searchParams:Promise<{format?:string}>}){
  if(process.env.NODE_ENV!=='development'||process.env.VERCEL||process.env.VERCEL_ENV||process.env.IRON_LEAGUE_INTERSEASON_UI_PREVIEW!=='true')notFound();
  const h=await headers();
  if(!/^(localhost|127\.0\.0\.1):(3000|3001)$/.test(h.get('host')??'')||h.get('x-forwarded-host')&&h.get('x-forwarded-host')!==h.get('host'))notFound();
  const count=(await searchParams).format==='48'?48:64;
  let index=0;
  const firstRoundPairs:[string,string|null][]=Array.from({length:32},(_,i)=>[`demo-${++index}`,count===48&&i%2===0?null:`demo-${++index}`]);
  const bracket=buildInterseasonBracket({participantCount:count,firstRoundPairs});
  const participants=bracket.participantIds.map((id:string)=>({player_id:id,display_name_snapshot:`Гравець ${id.slice(5)}`}));
  const source=(s:BracketNode['sourceA'],side:string)=>({[`source_${side}_kind`]:s.kind,[`source_${side}_player_id`]:s.playerId??null,[`source_${side}_tie_key`]:s.tieId??null});
  const ties=(bracket.nodes as BracketNode[]).map(n=>({tie_key:n.id,bracket:n.bracket,round_no:n.round,position_no:n.index,legs_required:n.legs,special:n.special,tie_break_winner_player_id:null,...source(n.sourceA,'a'),...source(n.sourceB,'b')}));
  const games:PublicGame[]=[];
  const real=firstRoundPairs.map(([a,b],i)=>({a,b,i})).filter(p=>p.b!==null);
  for(const [j,{a,b,i}] of real.entries()){
    if(!b)continue;
    for(const leg of [1,2]){
      const approved=j<2||j===2&&leg===2;
      games.push({tie_key:`U1-${i+1}`,leg_number:leg,player_a_id:leg===1?a:b,player_b_id:leg===1?b:a,goals_a:approved?(leg===1?3:2):null,goals_b:approved?(leg===1?1:3):null,status:approved?'approved':'scheduled'});
    }
  }
  const view=preparePublishedInterseasonView({participant_count:count},participants,ties,games);
  return <main className="min-h-screen bg-[#030711] p-3 text-white sm:p-8"><div className="mx-auto max-w-[1650px] min-w-0 space-y-4"><div className="rounded-xl border border-amber-400/40 bg-[#17243d] p-4"><p className="text-xs font-black text-amber-300">ЛОКАЛЬНИЙ МАКЕТ · ВИГАДАНІ ДАНІ</p><h1 className="text-2xl font-black">Double Elimination · {count}</h1><p className="text-xs text-slate-300">Це не опублікований турнір. Дані не записуються до Supabase.</p><div className="mt-2 flex gap-3 text-sm text-sky-300"><a href="/interseason-preview?format=48">48 учасників</a><a href="/interseason-preview?format=64">64 учасники</a></div></div><InterseasonDoubleEliminationBracket nodes={view.nodes} names={{...view.names}} emblems={{}} games={games} evidenceByTie={{}} preview/></div></main>;
}

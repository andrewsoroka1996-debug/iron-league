import {headers} from 'next/headers';
import {notFound} from 'next/navigation';
import type {Metadata} from 'next';
import AccountExperienceFrame from '../../components/account-ui/AccountExperienceFrame';
import PlayerCabinetHome from '../../components/player-account/PlayerCabinetHome';
import '../account/il-account-theme.css';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Локальний перегляд історії кабінету',robots:{index:false,follow:false}};
export default async function CabinetHistoryPreview(){
  if(process.env.NODE_ENV!=='development'||process.env.VERCEL||process.env.VERCEL_ENV||process.env.IRON_LEAGUE_CABINET_HISTORY_PREVIEW!=='true')notFound();
  const h=await headers();
  if(!/^(localhost|127\.0\.0\.1):(3000|3001)$/.test(h.get('host')??'')||h.get('x-forwarded-host')&&h.get('x-forwarded-host')!==h.get('host'))notFound();
  const {loadLocalCabinetHistoryPreview}=await import('../../lib/player-cabinet-history-server');
  const {history,images}=await loadLocalCabinetHistoryPreview();
  return <AccountExperienceFrame><div className="mx-auto max-w-7xl px-4 pt-4"><div className="rounded-xl border border-amber-400/30 bg-[#17243d] p-3 text-sm text-amber-200"><strong>Локальний перегляд · Справжні публічні історичні дані</strong><p className="mt-1 text-xs text-slate-300">Перевірка оформлення профілю Andrew_SM. Поточний календар, приватні заявки та редагування не підключені. Записів до Supabase немає.</p>{images.kind==='unavailable'&&<p className="mt-1 text-xs text-amber-200">Не вдалося завантажити публічну емблему.</p>}</div></div><PlayerCabinetHome nickname="Andrew_SM" profileHref="/players/andrew-sm" playerId="andrew-sm" interseason={{kind:'not-ready'}} seasonal={{kind:'not-ready',season:4}} teams={{coop:{kind:'not-ready'},association:{kind:'not-ready'}}} images={images} history={history} preview resultsEnabled={false} interseasonSubmissionEnabled={false}/></AccountExperienceFrame>;
}

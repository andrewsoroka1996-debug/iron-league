import { NextRequest, NextResponse } from 'next/server';
import { withPlayerAccountAdminDiscordGuard } from '../../../../lib/player-account-admin-access-server';
import { interseasonResultsEnabled } from '../../../../lib/interseason-result-contract.mjs';
import { prepareInterseasonAdminView } from '../../../../lib/interseason-admin-view.mjs';
import { getPublishedInterseason } from '../../../../lib/interseason-public-data';
import { getPlayerEmblemUrls } from '../../../../lib/player-emblem-urls';
import { supabaseAdmin } from '../../../../lib/supabase-admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
function reply(status:number, data:Record<string,unknown>) {
  return NextResponse.json(data, {status, headers:{'Cache-Control':'private, no-store', Vary:'Cookie','X-Content-Type-Options':'nosniff'}});
}
export async function GET(request:NextRequest) {
  if (!interseasonResultsEnabled(process.env)) return reply(404,{error:'Недоступно'});
  return withPlayerAccountAdminDiscordGuard(request, async () => {
    const slug = request.nextUrl.searchParams.get('slug');
    if (slug !== null && (slug.length < 3 || slug.length > 90 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))) return reply(400,{error:'Некоректний турнір'});
    try {
      // Unlike the public list, a database error must not look like an empty admin list.
      const {data,error} = await supabaseAdmin.from('il_interseason_tournaments').select('slug,title,status,participant_count')
        .eq('kind','double_elimination').in('status',['active','completed']).order('created_at',{ascending:false}).order('slug',{ascending:true});
      if (error || !data) return reply(503,{error:'Не вдалося отримати список турнірів'});
      const selected = slug ?? data[0]?.slug;
      if (!selected) return reply(200,{events:data,view:null,emblems:{}});
      if (!data.some(e=>e.slug===selected)) return reply(404,{error:'Турнір не знайдено'});
      // Both reads are independent once the selected published event is known.
      const [snapshot, allEmblems] = await Promise.all([
        getPublishedInterseason(selected),
        getPlayerEmblemUrls(),
      ]);
      if (!snapshot || snapshot.tournament.slug !== selected) return reply(503,{error:'Не вдалося отримати стан турніру'});
      const view = prepareInterseasonAdminView(snapshot);
      const emblems = Object.fromEntries(snapshot.participants.filter(p=>Object.hasOwn(allEmblems,p.player_id)).map(p=>[p.player_id,allEmblems[p.player_id]]));
      return reply(200,{events:data,view,emblems});
    } catch {
      return reply(503,{error:'Не вдалося перевірити стан турніру. Запис заблоковано.'});
    }
  });
}

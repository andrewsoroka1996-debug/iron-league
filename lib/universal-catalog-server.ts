import 'server-only';
import {catalogMode,parseCatalogCommand,type CatalogCommand,type OrgView,type TournamentView,type PlayerHistory} from './universal-catalog.mjs';
import {createPageSessionClient} from './player-session-page-server';
import {getDiscordProviderId} from './discord-identity-provider-id';

type Result<T>={mode:'preview'|'public';view:T};
export async function readCatalog(cmd:Extract<CatalogCommand,{op:'org'}>):Promise<Result<OrgView>|null>;
export async function readCatalog(cmd:Extract<CatalogCommand,{op:'tournament'}>):Promise<Result<TournamentView>|null>;
export async function readCatalog(cmd:Extract<CatalogCommand,{op:'player'}>):Promise<Result<PlayerHistory>|null>;
export async function readCatalog(cmd:CatalogCommand):Promise<Result<OrgView|TournamentView|PlayerHistory>|null>{
 const mode=catalogMode(process.env);
 if(mode==='off'||!parseCatalogCommand(cmd))return null;
 let user:string|null=null,discord:string|null=null;
 if(mode==='preview'){
  const session=await createPageSessionClient();
  if(!session)return null;
  const {data,error}=await session.auth.getUser();
  const identities=data.user?.identities?.filter(i=>i.provider==='discord')??[];
  discord=identities.length===1?getDiscordProviderId(identities[0]):null;
  if(error||!data.user?.id||!discord||discord!==process.env.IRON_LEAGUE_UNIVERSAL_PUBLIC_PREVIEW_DISCORD_ID)return null;
  user=data.user.id;
 }
 if(catalogMode(process.env)!==mode)return null;
 const {supabaseAdmin}=await import('./supabase-admin');
 const {data,error}=await supabaseAdmin.rpc('il_universal_catalog_v1',{p_user:user,p_discord:discord,p_cmd:cmd});
 if(error){
  if(error.code==='42501')return null;
  throw new Error('Universal catalog read unavailable');
 }
 return data?{mode,view:data}:null;
}

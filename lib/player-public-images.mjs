import { publicProfileImageUrl } from './player-cabinet-images.mjs';

const slots=['game_profile','main_squad'];
const idValid=id=>typeof id==='string'&&/^[a-z0-9-]{1,80}$/.test(id)&&!/[\r\n]/.test(id);
const unavailable=()=>({kind:'unavailable'});

/** Independent public read switch; never depends on the viewer's Discord or write permission. */
export function publicPlayerImagesEnabled(env,cutoverImplemented){
  if(cutoverImplemented!==true||env.NODE_ENV!=='production'||env.VERCEL_ENV!=='production'||
    env.IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY!=='true'||env.IRON_LEAGUE_PUBLIC_PLAYER_IMAGES_ENABLED!=='true'||
    env.IRON_LEAGUE_E2E_TEST_ONLY==='true'||env.IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED==='true')return false;
  try{
    const url=new URL(env.NEXT_PUBLIC_SUPABASE_URL??'');
    return url.origin==='https://mrihbcbmpzenhepaglcm.supabase.co'&&url.pathname==='/'&&!url.username&&!url.password&&!url.search&&!url.hash;
  }catch{return false;}
}

/** Only published pointers, never operation state, actor or arbitrary URLs. */
export function projectPublicPlayerImages(playerId,inventory){
  if(!idValid(playerId)||!inventory||!Array.isArray(inventory.rows)||inventory.rows.length>2||inventory.count!==inventory.rows.length)return unavailable();
  const found=new Map();
  for(const row of inventory.rows){
    if(!row||typeof row!=='object'||Array.isArray(row)||row.player_id!==playerId||found.has(row.slot))return unavailable();
    const url=publicProfileImageUrl(playerId,row.slot,row.image_path);
    if(!url)return unavailable();
    found.set(row.slot,url);
  }
  return {kind:'ready',images:slots.filter(slot=>found.has(slot)).map(slot=>({slot,url:found.get(slot)}))};
}

export async function loadPublicPlayerImages(playerId,enabled,reader){
  if(enabled!==true)return {kind:'not-ready'};
  if(!idValid(playerId))return unavailable();
  try{return projectPublicPlayerImages(playerId,await reader(playerId));}catch{return unavailable();}
}

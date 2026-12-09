// Pure cutover and admin input policy. No environment reads, network or credentials.
// This is an additional source fence for the new administrative endpoint.
export const ADMIN_IMAGE_API_IMPLEMENTED=false;

/** A per-deployment interlock, not proof that previous deployments have drained. */
export function imageWriterMode(env,cutoverImplemented){
  const schema=env.IRON_LEAGUE_PLAYER_IMAGES_SCHEMA_READY;
  const writes=env.IRON_LEAGUE_PLAYER_IMAGE_WRITES_ENABLED;
  const maintenance=env.IRON_LEAGUE_PLAYER_IMAGE_MAINTENANCE;
  const off=value=>value===undefined||value==='false';
  if(cutoverImplemented===false&&off(schema)&&off(writes)&&off(maintenance))return 'legacy';
  if(cutoverImplemented===true&&schema==='true'&&writes==='true'&&off(maintenance))return 'shared';
  return 'blocked';
}
export function adminImageWriteEnabled(env,cutoverImplemented,adminImplemented){
  return adminImplemented===true&&imageWriterMode(env,cutoverImplemented)==='shared';
}

// The new endpoint uses a canonical percent-encoded header so Unicode does not
// rely on the browser's ByteString header conversion. Never log the value.
export function decodeAdminImagePassword(value){
  if(typeof value!=='string'||value.length===0||value.length>12288)return null;
  try{
    const decoded=decodeURIComponent(value);
    return decoded.length>0&&decoded.length<=1024&&encodeURIComponent(decoded)===value?decoded:null;
  }catch{return null;}
}

function exactRows(result,playerId){
  return result!==null&&typeof result==='object'&&Array.isArray(result.rows)&&result.rows.length<=1&&
    result.count===result.rows.length&&result.rows.every(row=>row!==null&&typeof row==='object'&&row.id===playerId);
}
const nickKey=value=>value.normalize('NFC').trim().toLowerCase();
/** No fallback from a missing/ambiguous DB identity to the static catalogue. */
export function classifyAdminImageTarget(playerId,legacyPlayers,dynamicEnabled,legacy,dynamic){
  if(typeof playerId!=='string'||!/^[a-z0-9-]{1,80}$/.test(playerId)||/[\r\n]/.test(playerId)||
    !exactRows(legacy,playerId)||!exactRows(dynamic,playerId))return 'unavailable';
  const matches=legacyPlayers.filter(p=>p.id===playerId);
  if(matches.length>1||legacy.rows.length+dynamic.rows.length>1)return 'unavailable';
  if(matches.length===1)return legacy.rows.length===1&&dynamic.rows.length===0?'legacy':'unavailable';
  if(legacy.rows.length)return 'unavailable';
  if(!dynamic.rows.length||dynamicEnabled!==true)return 'unknown';
  const row=dynamic.rows[0];
  if(playerId.length<3||playerId.length>63||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(playerId)||
    typeof row.nickname!=='string'||row.nickname.length<3||row.nickname.length>32||
    legacyPlayers.some(p=>p.id.toLowerCase()===playerId||nickKey(p.nickname)===nickKey(row.nickname)))return 'unavailable';
  return 'dynamic';
}

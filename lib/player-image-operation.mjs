// Server orchestration only. Never import from a client component. No live adapter in 6F2A.
import { randomUUID } from 'node:crypto';

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export const MAX_IMAGE_PIXELS = 16_777_216;
const slots = new Set(['emblem','game_profile','main_squad']);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const player = /^[a-z0-9-]{1,80}$/;
const discord = /^[0-9]{17,20}$/;
const exact = (v, re) => typeof v === 'string' && re.test(v) && !/[\r\n]/.test(v);
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const bucketFor = slot => slot === 'emblem' ? 'player-emblems' : 'player-profile-images';
const pathFor = (p,s,id) => `${p}/${s === 'emblem' ? '' : s + '/'}${id}.webp`;

export function imageSettings(slot) {
  if (!slots.has(slot)) return null;
  const size = slot === 'emblem' ? 512 : 1920;
  return { width:size, height:size, quality:slot === 'emblem' ? 82 : 90, alphaQuality:90, effort:4, limitInputPixels:MAX_IMAGE_PIXELS, fit:'inside', withoutEnlargement:true };
}

export function imageSignature(bytes, mime) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) return false;
  const starts = (offset, values) => values.every((v,i) => bytes[offset+i] === v);
  if (mime === 'image/png') return starts(0,[137,80,78,71,13,10,26,10]);
  if (mime === 'image/jpeg') return starts(0,[255,216,255]);
  if (mime === 'image/webp') return starts(0,[82,73,70,70]) && starts(8,[87,69,66,80]);
  return false;
}

function safePath(bucket,path) {
  if (typeof path !== 'string' || path.length > 512 || /[\r\n]/.test(path) || path.split('/').some(p=>!p || p==='.' || p==='..')) return false;
  if (bucket === 'player-emblems') return /^[a-z0-9-]{1,80}\/[a-z0-9_./-]+$/.test(path);
  if (bucket === 'player-profile-images') {
    const [p,s,f,...extra] = path.split('/');
    return extra.length===0 && exact(p,player) && ['game_profile','main_squad'].includes(s) && typeof f==='string' && f.endsWith('.webp') && exact(f.slice(0,-5),uuid);
  }
  return false;
}

function validOp(op,expected) {
  if (!object(op) || op.id!==expected.id || op.player_id!==expected.playerId || op.slot!==expected.slot || op.action!==expected.action ||
      op.actor_kind!==expected.actor.kind || op.actor_user_id!==expected.actor.userId || op.actor_discord_id!==expected.actor.discordId ||
      op.bucket!==bucketFor(expected.slot) || !['pending','committed','aborted'].includes(op.state)) return false;
  if (op.old_path!==null && (!safePath(op.bucket,op.old_path) || !op.old_path.startsWith(expected.playerId+'/') ||
      (expected.slot!=='emblem' && !op.old_path.startsWith(`${expected.playerId}/${expected.slot}/`)))) return false;
  const wanted = expected.action==='replace' ? pathFor(expected.playerId,expected.slot,expected.id) : null;
  return op.new_path===wanted && (wanted===null || op.old_path!==wanted) &&
    (op.state==='pending' ? op.resolved_at===null : typeof op.resolved_at==='string' && Number.isFinite(Date.parse(op.resolved_at)));
}

// Only audit readers may accept an explicitly removed identity on a settled row.
function parseStoredImageOperation(row,allowRemovedActor) {
  if (!object(row) || !exact(row.id,uuid) || !exact(row.player_id,player) || !slots.has(row.slot) ||
      !['replace','delete'].includes(row.action) || !['player','admin'].includes(row.actor_kind) ||
      !((exact(row.actor_user_id,uuid) && exact(row.actor_discord_id,discord)) ||
        (allowRemovedActor && ['committed','aborted'].includes(row.state) && row.actor_user_id===null && row.actor_discord_id===null))) return null;
  const expected={id:row.id,playerId:row.player_id,slot:row.slot,action:row.action,actor:{kind:row.actor_kind,userId:row.actor_user_id,discordId:row.actor_discord_id}};
  if (!validOp(row,expected)) return null;
  return {...expected,bucket:row.bucket,oldPath:row.old_path,newPath:row.new_path,state:row.state,resolvedAt:row.resolved_at};
}

// Recovery and live operations keep the original strict identity contract.
export function storedImageOperation(row) { return parseStoredImageOperation(row,false); }
// Admin audit only. Never use for recovery, receipts or writes.
export function storedHistoricalImageOperation(row) { return parseStoredImageOperation(row,true); }

// Dependencies must be trusted server adapters, not browser-provided callbacks.
// All adapters throw on errors; upload returns only on confirmed success.
// A transport failure is NEVER evidence that a remote upload did not occur.
export async function runPlayerImageOperation(input, deps) {
  if (!object(input) || !object(input.actor) || !exact(input.playerId,player) || !slots.has(input.slot) ||
      !['replace','delete'].includes(input.action) || !['player','admin'].includes(input.actor.kind) ||
      !exact(input.actor.userId,uuid) || !exact(input.actor.discordId,discord) ||
      (input.action==='replace' ? !imageSignature(input.bytes,input.mime) : input.bytes!==undefined || input.mime!==undefined)) return {status:'invalid'};
  // Copy trusted actor/target; caller cannot choose an operation ID or storage path.
  const expected = { id:randomUUID(), playerId:input.playerId, slot:input.slot, action:input.action, actor:{kind:input.actor.kind,userId:input.actor.userId,discordId:input.actor.discordId} };
  const result = status => ({status, operationId:expected.id});
  let reserved;
  try { reserved = await deps.begin(expected); } catch { return result('uncertain'); }
  if (!object(reserved) || typeof reserved.created!=='boolean' || !validOp(reserved.operation,expected)) return result('uncertain');
  const op=reserved.operation;
  if (op.state==='committed') return result('committed');
  if (op.state==='aborted') return result('aborted');
  if (!reserved.created) return result('uncertain'); // Never repeat a potentially in-flight upload.
  const resolve = async resolution => {
    let row;
    try { row=await deps.resolve(expected,resolution); } catch { /* reconcile below */ }
    if (!validOp(row,expected) || row.old_path!==op.old_path || row.state==='pending') {
      try { row=await deps.readOperation(expected.id); } catch { return result('uncertain'); }
    }
    if (!validOp(row,expected) || row.old_path!==op.old_path || row.state==='pending') return result('uncertain');
    return result(row.state);
  };
  if (expected.action==='replace') {
    let optimized;
    try {
      optimized=await deps.optimize(input.bytes,input.mime,imageSettings(expected.slot));
      if (!imageSignature(optimized,'image/webp')) throw new Error('Invalid optimized output');
    } catch {
      // No upload was attempted. Only here is abort automatically safe.
      return resolve('abort');
    }
    try { await deps.upload(op.bucket,op.new_path,optimized); }
    catch { return result('uncertain'); } // No abort/remove after unknown upload result.
  }
  return resolve('commit');
}

// Only server-selected retired paths, never arbitrary browser input. No retry loop.
export async function cleanRetiredPlayerImages(deps) {
  let rows;
  try { rows=await deps.candidates(); } catch { return { cleaned:0, failed:0, unavailable:true }; }
  if (!Array.isArray(rows) || rows.length>10 || rows.some(r=>!object(r)||!safePath(r.bucket,r.image_path))) return { cleaned:0,failed:0,unavailable:true };
  const keys=rows.map(r=>`${r.bucket}:${r.image_path}`);
  if (new Set(keys).size!==keys.length) return {cleaned:0,failed:0,unavailable:true};
  let cleaned=0, failed=0;
  for (const row of rows) {
    try {
      await deps.remove(row.bucket,row.image_path);
      if (await deps.ack(row.bucket,row.image_path)!==true) throw new Error('Not acknowledged');
      cleaned++;
    } catch { failed++; }
  }
  return {cleaned,failed,unavailable:false};
}

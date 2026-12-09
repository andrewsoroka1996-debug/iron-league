import 'server-only';
import sharp from 'sharp';
import {supabaseAdmin} from './supabase-admin';
import {optimizeResultEvidence} from './player-result-request-v2.mjs';
import {attachManualResultEvidence,type ManualEvidenceOperation} from './manual-result-evidence.mjs';
import {parsePublicResultCard,proofGeneration,proofPath,PROOF_BUCKET} from './public-result-evidence.mjs';
import {resultUuid,parseResultTargetKey} from './player-result-v2-contract.mjs';
import {manualResultEvidenceEnabled} from './manual-result-evidence-gate';
import type {VerifiedAdminActor} from './player-account-admin-access-server';
const actorArgs=(actor:VerifiedAdminActor)=>({p_user:actor.userId,p_discord:actor.discordId});
const receiptArgs=(op:ManualEvidenceOperation)=>({p_id:op.id,...actorArgs(op.actor)});
async function rpc(name:string,args:Record<string,unknown>){
 const {data,error}=await supabaseAdmin.rpc(name,args);if(error)throw new Error('Unavailable');return data as unknown;
}
const unavailable={status:'unavailable'} as const;
const obj=(x:unknown):x is Record<string,unknown>=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export async function manualResultEvidenceSnapshot(actor:VerifiedAdminActor,key:string){
 if(!manualResultEvidenceEnabled(process.env)||!parseResultTargetKey(key))return unavailable;
 const r=await rpc('il_public_manual_snapshot_v1',{p_key:key,...actorArgs(actor)});
 if(!obj(r)||Object.keys(r).length!==3)return unavailable;
 const card=parsePublicResultCard(r.card);
 if(!card||card.key!==key||!proofGeneration(r.generation)||!['empty','reserved','ready'].includes(String(r.attachment)))return unavailable;
 return {status:'snapshot',card,generation:r.generation,attachment:r.attachment};
}
export async function manualResultEvidenceInspect(actor:VerifiedAdminActor,id:string){
 if(!manualResultEvidenceEnabled(process.env)||!resultUuid(id))return unavailable;
 const r=await rpc('il_public_manual_inspect_v1',{p_id:id,...actorArgs(actor)});
 if(!obj(r)||r.id!==id||r.userId!==actor.userId||r.discordId!==actor.discordId||r.path!==proofPath('manual',id)||!proofGeneration(r.generation)||typeof r.current!=='boolean'||typeof r.metadataReady!=='boolean'||!['reserved','ready','abandoned'].includes(String(r.state)))return unavailable;
 const card=parsePublicResultCard(r.card);if(!card)return unavailable;
 // Never return private path, actor or hash to the browser. This is inspection, not an upload grant.
 return {status:'receipt',id,card,generation:r.generation,state:r.state,current:r.current,metadataReady:r.metadataReady};
}
export async function manualResultEvidenceAttach(actor:VerifiedAdminActor,draft:unknown,bytes:Uint8Array,mime:string){
 return attachManualResultEvidence(manualResultEvidenceEnabled(process.env),actor,draft,bytes,mime,{
  optimize:(b,m)=>optimizeResultEvidence(sharp,b,m),
  reserve:op=>rpc('il_public_manual_reserve_v1',{...receiptArgs(op),p_card:op.card,p_generation:op.generation,p_hash:op.sha256,p_bytes:op.bytes}),
  upload:async(bucket,path,content)=>{
   if(bucket!==PROOF_BUCKET||!path.startsWith('manual/')||path!==proofPath('manual',path.slice(7,-5)))throw new Error('Invalid path');
   const {data,error}=await supabaseAdmin.storage.from(bucket).upload(path,content,{contentType:'image/webp',upsert:false,cacheControl:'0'});
   if(error||data?.path!==path)throw new Error('Unconfirmed upload');return data;
  },
  finalize:op=>rpc('il_public_manual_finalize_v1',receiptArgs(op)),
  inspect:op=>rpc('il_public_manual_inspect_v1',receiptArgs(op)),
 });
}
export async function manualResultEvidenceList(actor:VerifiedAdminActor,scope:'season'|'interseason',query:string,after:string|null){
 if(!manualResultEvidenceEnabled(process.env)||!['season','interseason'].includes(scope)||typeof query!=='string'||query.length>100||(after!==null&&parseResultTargetKey(after)?.kind!==scope))return unavailable;
 const rows=await rpc('il_public_manual_list_v1',{p_scope:scope,p_query:query,p_after:after,...actorArgs(actor)});
 if(!Array.isArray(rows)||rows.length>61)return unavailable;
 const items=[];let previous=after??'';
 for(const r of rows){
  if(!obj(r)||Object.keys(r).length!==4)return unavailable;
  const card=parsePublicResultCard(r.card);
  if(!card||parseResultTargetKey(card.key)?.kind!==scope||card.key<=previous||typeof r.nameA!=='string'||!r.nameA.trim()||r.nameA.length>128||typeof r.nameB!=='string'||!r.nameB.trim()||r.nameB.length>128||typeof r.label!=='string'||r.label.length>400)return unavailable;
  items.push({card,nameA:r.nameA,nameB:r.nameB,label:r.label});previous=card.key;
 }
 return {status:'list',items:items.slice(0,60),nextAfter:items.length===61?items[59].card.key:null};
}

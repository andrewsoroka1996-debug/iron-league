import 'server-only';
import { NextRequest, NextResponse } from 'next/server';
import { withPlayerAccountAdminDiscordGuard } from './player-account-admin-access-server';
import { adminPasswordMatches } from './admin-password-server';
import { ACCOUNT_JSON_MAX_BYTES,checkAccountPost,readAccountJson } from './player-account-request-policy';
import { markPrivateSessionResponse } from './player-session-policy';
import { imageRecoverySwitches,parseImageRecoveryCommand,recoverPlayerImage } from './player-image-recovery.mjs';
import { createPlayerImageAdapters } from './player-image-adapters.mjs';

// No HTTP route mounts this handler yet. Keep closed through Phase 6F4 and runtime review.
const RECOVERY_CUTOVER_IMPLEMENTED=false;
export async function handlePlayerImageRecovery(request:NextRequest) {
  const reply=(body:Record<string,unknown>,status:number)=>{
    const response=NextResponse.json(body,{status});
    markPrivateSessionResponse(response.headers);
    response.headers.set('X-Content-Type-Options','nosniff');
    return response;
  };
  if(!imageRecoverySwitches(process.env,RECOVERY_CUTOVER_IMPLEMENTED))return reply({error:'Недоступно'},404);
  const gate=checkAccountPost(request,process.env,'application/json',ACCOUNT_JSON_MAX_BYTES);
  if(!gate.ok)return reply({error:gate.error},gate.status);
  return withPlayerAccountAdminDiscordGuard(request,async actor=>{
    const parsed=await readAccountJson(request);
    if(!parsed.ok)return reply({error:parsed.error},parsed.status);
    const command=parseImageRecoveryCommand(parsed.value);
    if(!command)return reply({error:'Некоректна команда'},400);
    if(!adminPasswordMatches((parsed.value as Record<string,unknown>).password,512))return reply({error:'Невірний пароль'},401);
    if(!imageRecoverySwitches(process.env,RECOVERY_CUTOVER_IMPLEMENTED))return reply({error:'Недоступно'},404);
    const {supabaseAdmin}=await import('./supabase-admin');
    const adapters=createPlayerImageAdapters(supabaseAdmin,async()=>{throw new Error('Recovery cannot optimize or upload');});
    const result=await recoverPlayerImage(command,{kind:'admin',...actor},adapters);
    const status=result.status==='invalid'?400:result.status==='not_found'?404:result.status==='stale'?409:
      result.status==='unavailable'||result.status==='uncertain'||(result.status==='cleanup'&&result.unavailable)?503:200;
    return reply(result,status);
  });
}

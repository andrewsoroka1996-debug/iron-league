import 'server-only';
import sharp from 'sharp';
import { supabaseAdmin } from './supabase-admin';
import { createPlayerImageAdapters, optimizePlayerImage } from './player-image-adapters.mjs';
import { cleanRetiredPlayerImages, runPlayerImageOperation, type ImageInput } from './player-image-operation.mjs';

/** Only call after server gate, verified actor and request validation. Shared with future admin writer. */
export async function mutateVerifiedPlayerImage(input:ImageInput) {
  const adapters=createPlayerImageAdapters(supabaseAdmin,(bytes,mime,settings)=>optimizePlayerImage(sharp,bytes,mime,settings));
  const result=await runPlayerImageOperation(input,adapters);
  // Cleanup never changes an already confirmed result; retries are bounded and independent.
  if(result.status==='committed' || result.status==='aborted') {
    try { await cleanRetiredPlayerImages(adapters); } catch { /* Retained queue, not a failed image mutation. */ }
  }
  return result;
}

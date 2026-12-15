import type { SupabaseClient } from '@supabase/supabase-js';
export function runClaimedErasureReview(id:string,client:SupabaseClient):Promise<{status:'completed'|'incomplete'|'unavailable';id?:string}>;

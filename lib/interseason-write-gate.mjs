/** Fail closed: a local .env.local may point at the PRODUCTION Supabase project.
 * Do not enable writes in development, preview deployments, or by default.
 */
export function interseasonWriteEnabled(env) {
  return env?.NODE_ENV === 'production' &&
    env?.VERCEL_ENV === 'production' &&
    env?.IRON_LEAGUE_INTERSEASON_WRITE_ENABLED === 'true' &&
    env?.IRON_LEAGUE_INTERSEASON_SCHEMA_VERIFIED === 'true';
}

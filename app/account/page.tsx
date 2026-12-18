import {resultV2Enabled} from '../../lib/player-result-v2-gate';
import {submissionsEnabled} from '../../lib/universal-requests.mjs';
import {interseasonResultsEnabled} from '../../lib/interseason-result-contract.mjs';
import {combineCabinetGames} from '../../lib/player-cabinet-season.mjs';
import Link from "next/link";
import PublicDiscordSignOut from "../../components/player-account/PublicDiscordSignOut";
import { createPageSessionClient } from "../../lib/player-session-page-server";
import { notFound } from "next/navigation";
import { getDiscordProviderId } from "../../lib/discord-identity-provider-id";
import {
  existingPlayerApplicationsEnabled,
  playerAccountsEnabled,
} from "../../lib/player-account-access-policy";
import { profileApplicationsEnabled } from "../../lib/player-profile-request-server";
import { publicDiscordAuthEnabled } from "../../lib/player-public-oauth-policy";
import { resolvePublicPlayer } from "../../lib/dynamic-player-profiles-server";
import { playerCabinetEnabled } from "../../lib/player-cabinet-interseason.mjs";
import { accountErasureDeploymentReady, accountErasureOAuthPilotReady } from "../../lib/account-erasure-deployment";
import { erasureOAuthPilotDiscordAllowed } from '../../lib/account-erasure-oauth-review.mjs';
import { erasureOrdinaryDiscordAllowed } from '../../lib/account-erasure-entry-review.mjs';
import AccountErasureOAuthPilot from '../../components/player-account/AccountErasureOAuthPilot';
import AccountErasureSettings from "../../components/player-account/AccountErasureSettings";
import PlayerCabinetHome from "../../components/player-account/PlayerCabinetHome";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const metadata = { robots: { index: false, follow: false } };

type HubState =
  | { kind: "signed-out" }
  | { kind: "discord-required" }
  | { kind: "unlinked" }
  | { kind: "erasure-blocked" }
  | { kind: "linked"; href: string; nickname: string; playerId: string; discordId: string; erasureEligible: boolean }
  | { kind: "profile-unavailable" }
  | { kind: "unavailable" };

/**
 * Account landing page for the FUTURE public OAuth flow.
 * Read-only, RLS-scoped, no service-role/admin credentials.
 * No nickname, user metadata or pending request ever grants ownership.
 * The production pilot and OAuth callback are deliberately NOT changed here.
 */
async function loadHubState(): Promise<HubState> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return { kind: "unavailable" };

  try {
    const client = await createPageSessionClient();
    if (!client) return { kind: "unavailable" };

    const { data: auth, error: authError } = await client.auth.getUser();
    if (authError || !auth.user) {
      if (!auth.user && (!authError || authError.name === "AuthSessionMissingError")) {
        return { kind: "signed-out" };
      }
      return { kind: "unavailable" };
    }

    const discordIdentity = auth.user.identities?.find((identity) => identity.provider === "discord");
    const verifiedDiscordId = getDiscordProviderId(discordIdentity);
    if (!verifiedDiscordId) {
      return { kind: "discord-required" };
    }

    // A blocked account must not be mistaken for a new, unlinked player.
    const access = await client.rpc("il_account_erasure_self_access_v1");
    if (access.error || (access.data !== true && access.data !== false)) return { kind: "unavailable" };
    if (access.data === false) return { kind: "erasure-blocked" };

    // SELECT is allowed only for the current authenticated owner by RLS.
    // If the migration, grants or policy are missing, fail closed.
    const { data: link, error: linkError } = await client
      .from("player_discord_links")
      .select("player_id, discord_user_id")
      .eq("auth_user_id", auth.user.id)
      .maybeSingle();
    if (linkError) return { kind: "unavailable" };
    if (!link) return { kind: "unlinked" };
    // An old/stale approved link cannot authorize a different Discord identity.
    if (link.discord_user_id !== verifiedDiscordId) return { kind: "discord-required" };

    if (typeof link.player_id !== "string") return { kind: "profile-unavailable" };
    const profile = await resolvePublicPlayer(link.player_id);
    if (!profile || profile.id !== link.player_id) {
      return { kind: "profile-unavailable" };
    }
    // Failure of this optional check hides erasure, not the ordinary cabinet.
    let erasureEligible = false;
    if (accountErasureDeploymentReady() && erasureOrdinaryDiscordAllowed(verifiedDiscordId, process.env.IRON_LEAGUE_PLAYER_ADMIN_DISCORD_IDS)) {
      try {
        const scope = await client.rpc('il_account_erasure_general_access_v1');
        erasureEligible = !scope.error && scope.data === true;
      } catch { /* Fail closed for erasure access only. */ }
    }
    return {
      kind: "linked",
      erasureEligible,
      playerId: profile.id,
      href: `/players/${encodeURIComponent(profile.id)}`,
      nickname: profile.nickname,
      discordId: verifiedDiscordId,
    };
  } catch {
    return { kind: "unavailable" };
  }
}

export default async function PlayerAccountHomePage() {
  if (!playerAccountsEnabled(process.env.PLAYER_ACCOUNTS_ENABLED)) notFound();
  const state = await loadHubState();
  // A separate opt-in; keep the existing account hub intact until activation.
  // No privileged reader is imported until the server has verified the owner.
  if (state.kind === "linked" && playerCabinetEnabled(process.env)) {
    const { loadVerifiedCabinetInterseason } = await import("../../lib/player-cabinet-interseason-server");
    const { loadVerifiedCabinetSeason } = await import("../../lib/player-cabinet-season-server");
    const { loadVerifiedCabinetTeams } = await import("../../lib/player-cabinet-teams-server");
    const { loadVerifiedCabinetImages } = await import("../../lib/player-cabinet-images-server");
    const { loadVerifiedCabinetHistory } = await import("../../lib/player-cabinet-history-server");
    const [interseason, seasonal, teams, images, history] = await Promise.all([
      loadVerifiedCabinetInterseason(state.playerId),
      loadVerifiedCabinetSeason(state.playerId),
      loadVerifiedCabinetTeams(state.playerId),
      loadVerifiedCabinetImages(state.playerId),
      loadVerifiedCabinetHistory(state.playerId),
    ]);
    // Optional public emblems for actual current calendar participants, after owner verification.
    // Reuse one public read; missing emblems never suppress games or result submission.
    let resultEmblems: Record<string,string> = {};
    const calendarGames = combineCabinetGames(seasonal,interseason);
    if (calendarGames.length) {
      try {
        const { getPlayerEmblemUrls } = await import('../../lib/player-emblem-urls');
        const publicUrls = await getPlayerEmblemUrls();
        const ids = new Set([state.playerId,...calendarGames.map(game => game.opponentId)]);
        resultEmblems = Object.fromEntries([...ids].filter(id => Object.hasOwn(publicUrls,id) && typeof publicUrls[id] === 'string').map(id => [id,publicUrls[id]]));
      } catch { /* Initials are the fallback. No result state depends on emblems. */ }
    }
    return <PlayerCabinetHome erasureSettings={accountErasureDeploymentReady()&&state.erasureEligible?<AccountErasureSettings/>:accountErasureOAuthPilotReady()&&erasureOAuthPilotDiscordAllowed(process.env,state.discordId)?<AccountErasureOAuthPilot/>:null} resultEmblems={resultEmblems} nickname={state.nickname} profileHref={state.href} interseason={interseason} seasonal={seasonal} teams={teams} playerId={state.playerId} images={images} history={history} resultsEnabled={resultV2Enabled(process.env)} universalSubmissionsEnabled={submissionsEnabled(process.env)} interseasonSubmissionEnabled={interseasonResultsEnabled(process.env)} />;
  }
  const newApplicationsAvailable = profileApplicationsEnabled();
  const existingApplicationsAvailable = existingPlayerApplicationsEnabled(
    process.env.PLAYER_ACCOUNTS_ENABLED,
    process.env.IRON_LEAGUE_EXISTING_PLAYER_APPLICATIONS_ENABLED,
  );
  const publicLoginAvailable = publicDiscordAuthEnabled({
    nodeEnv: process.env.NODE_ENV,
    accountsEnabled: process.env.PLAYER_ACCOUNTS_ENABLED,
    publicEnabled: process.env.IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED,
    pilotEnabled: process.env.IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED,
    localTestEnabled: process.env.IRON_LEAGUE_E2E_TEST_ONLY,
    requestOrigin: "https://ironleague.com.ua",
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    supabasePublishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });

  return (
    <main className="min-h-screen bg-[#030711] px-4 py-10 text-white">
      <div className="mx-auto max-w-2xl space-y-6">
        <Link href="/" className="text-sm font-semibold text-blue-300 hover:text-blue-200">
          ← Iron League
        </Link>
        <header>
          <p className="text-xs font-bold uppercase tracking-widest text-blue-300">
            IRON LEAGUE · АКАУНТ ГРАВЦЯ
          </p>
          <h1 className="mt-3 text-2xl font-black sm:text-3xl">Мій акаунт</h1>
          {state.kind !== "signed-out" && <PublicDiscordSignOut />}
          <p className="mt-2 text-sm text-white/65">
            Персональний доступ надається тільки після підтвердження Discord і схваленої прив'язки профілю.
          </p>
        </header>

        <section className="space-y-4 rounded-2xl border border-blue-400/20 bg-[#0a1a2b] p-5 sm:p-7">
          {state.kind === "signed-out" && (
            <>
              <h2 className="text-lg font-bold">Потрібен вхід через Discord</h2>
              {publicLoginAvailable ? (
                <>
                  <p className="text-sm text-white/70">
                    Увійдіть через Discord, щоб переглянути стан свого акаунта.
                  </p>
                  <Link href="/auth/discord" className="inline-flex rounded-xl border border-blue-300/40 bg-blue-500/25 px-4 py-3 text-sm font-bold text-blue-100 hover:bg-blue-500/35">
                    Увійти через Discord
                  </Link>
                </>
              ) : (
                <p className="text-sm text-white/70">
                  Публічний Discord-вхід ще не відкрито. Сторінка не надає доступу без підтвердженої сесії.
                </p>
              )}
            </>
          )}
          {state.kind === "discord-required" && (
            <>
              <h2 className="text-lg font-bold">Discord не підтверджено</h2>
              <p className="text-sm text-white/70">
                Для роботи з акаунтом потрібна перевірена Discord-ідентичність.
              </p>
            </>
          )}
          {state.kind === "erasure-blocked" && (
            <>
              <h2 className="text-lg font-bold">Доступ до акаунта обмежено</h2>
              <p className="text-sm text-white/70">Не подавайте нову заявку, поки попередня операція не завершена. Зверніться до організатора Iron League.</p>
            </>
          )}
          {state.kind === "unlinked" && (
            <>
              <h2 className="text-lg font-bold">Профіль ще не прив'язаний</h2>
              {!existingApplicationsAvailable && !newApplicationsAvailable ? (
                <p className="text-sm text-white/70">
                  Вхід через Discord підтверджено. Прийом заявок на прив'язку та створення профілів
                  поки закритий. Доступ до профілю з'явиться лише після схвалення організатором.
                </p>
              ) : (
                <>
                  <p className="text-sm text-white/70">
                    Можна подати заявку лише за відкритим напрямом. Подання заявки не надає прав на профіль без рішення адміністратора.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {existingApplicationsAvailable && (
                      <Link href="/account/link-player" className="rounded-xl border border-blue-300/40 bg-blue-500/20 px-4 py-3 text-sm font-bold text-blue-100 hover:bg-blue-500/30">
                        Це мій профіль
                      </Link>
                    )}
                    {newApplicationsAvailable && (
                      <Link href="/account/new-player" className="rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm font-bold text-white hover:bg-white/15">
                        Я новий гравець
                      </Link>
                    )}
                  </div>
                </>
              )}
            </>
          )}
          {state.kind === "linked" && (
            <>
              <h2 className="text-lg font-bold">Ваш профіль підтверджено</h2>
              <p className="text-sm text-white/70">Прив'язаний профіль Iron League: <strong className="text-white">{state.nickname}</strong>.</p>
              <Link href={state.href} className="inline-flex rounded-xl border border-blue-300/40 bg-blue-500/25 px-4 py-3 text-sm font-bold text-blue-100 hover:bg-blue-500/35">
                Відкрити мій профіль
              </Link>
            </>
          )}
          {state.kind === "profile-unavailable" && (
            <>
              <h2 className="text-lg font-bold">Прив'язка підтверджена</h2>
              <p className="text-sm text-white/70">
                Ваш профіль наразі недоступний для перегляду. Зверніться до організатора Iron League.
              </p>
            </>
          )}
          {state.kind === "unavailable" && (
            <>
              <h2 className="text-lg font-bold">Тимчасово недоступно</h2>
              <p className="text-sm text-white/70">
                Не вдалося безпечно перевірити акаунт. Спробуйте пізніше або зверніться до організатора.
              </p>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

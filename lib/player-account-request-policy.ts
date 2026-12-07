/** Offline-testable HTTP boundary. No network, DB or privileged credentials. */
export const ACCOUNT_PRODUCTION_ORIGIN = "https://ironleague.com.ua";
const PRODUCTION_SUPABASE = "https://mrihbcbmpzenhepaglcm.supabase.co";
export const ACCOUNT_JSON_MAX_BYTES = 20_000;

type Env = Readonly<Record<string, string | undefined>>;
type Failure = { ok: false; status: 400 | 403 | 404 | 413 | 415; error: string };
type Success<T> = { ok: true; value: T };
const failure = (status: Failure["status"], error: string): Failure => ({ ok: false, status, error });

/** Local .env.local can point at Production: NODE_ENV by itself is insufficient. */
export function accountWriteEnabled(env: Env, results = false): boolean {
  if (env.NODE_ENV !== "production" || env.VERCEL_ENV !== "production" ||
      env.PLAYER_ACCOUNTS_ENABLED !== "true" ||
      env.IRON_LEAGUE_E2E_TEST_ONLY === "true" ||
      env.IRON_LEAGUE_PROD_DISCORD_PILOT_ENABLED === "true" ||
      env.IRON_LEAGUE_PUBLIC_DISCORD_AUTH_ENABLED !== "true" ||
      (results && env.IRON_LEAGUE_PLAYER_RESULT_WRITES_ENABLED !== "true")) return false;
  try {
    const url = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    return url.origin === PRODUCTION_SUPABASE && url.pathname === "/" &&
      !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}

/** No fallback to a caller-supplied Host or forwarded origin. */
export function checkAccountPost(request: Request, env: Env, media: "application/json" | "multipart/form-data", maxBytes: number, results = false): Failure | Success<null> {
  if (!accountWriteEnabled(env, results)) return failure(404, "Недоступно");
  const h = request.headers;
  if (request.method !== "POST" || new URL(request.url).origin !== ACCOUNT_PRODUCTION_ORIGIN ||
      h.get("origin") !== ACCOUNT_PRODUCTION_ORIGIN || h.get("host") !== "ironleague.com.ua" ||
      (h.has("x-forwarded-proto") && h.get("x-forwarded-proto") !== "https") ||
      h.get("sec-fetch-site") === "cross-site") return failure(403, "Недозволене джерело запиту");
  if (h.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== media ||
      (h.has("content-encoding") && h.get("content-encoding")?.toLowerCase() !== "identity")) {
    return failure(415, "Непідтримуваний формат запиту");
  }
  const length = h.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || !Number.isSafeInteger(Number(length)) || Number(length) <= 0 || Number(length) > maxBytes)) {
    return failure(413, "Завеликий або некоректний розмір запиту");
  }
  return { ok: true, value: null };
}

/** Count actual bytes as they arrive, not just the untrusted Content-Length. */
async function readBounded(request: Request, maxBytes: number): Promise<Failure | Success<ArrayBuffer>> {
  if (!request.body) return failure(400, "Порожній запит");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        // Finish cancellation before releasing the reader lock.
        await reader.cancel().catch(() => undefined);
        return failure(413, "Завеликий запит");
      }
      chunks.push(value);
    }
    if (!total) return failure(400, "Порожній запит");
    const length = request.headers.get("content-length");
    if (length !== null && Number(length) !== total) return failure(400, "Некоректний розмір запиту");
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return { ok: true, value: bytes.buffer };
  } catch { return failure(400, "Не вдалося прочитати запит"); }
  finally { reader.releaseLock(); }
}

export async function readAccountJson(request: Request): Promise<Failure | Success<unknown>> {
  const result = await readBounded(request, ACCOUNT_JSON_MAX_BYTES);
  if (!result.ok) return result;
  try { return { ok: true, value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(result.value)) }; }
  catch { return failure(400, "Некоректний JSON"); }
}

export async function readAccountForm(request: Request, maxBytes: number): Promise<Failure | Success<FormData>> {
  const result = await readBounded(request, maxBytes);
  if (!result.ok) return result;
  try {
    const form = await new Response(result.value, { headers: { "content-type": request.headers.get("content-type") ?? "" } }).formData();
    return { ok: true, value: form };
  } catch { return failure(400, "Не вдалося прочитати форму"); }
}

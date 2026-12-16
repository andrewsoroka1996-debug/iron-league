"use client";

import { useEffect, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import {
  PUBLIC_ORIGIN,
  PUBLIC_SUPABASE_ORIGIN,
} from "../../../lib/player-public-oauth-policy";

import { adminReturnCookieHeader, adminLoginPath, type AdminReturnPath } from "../../../lib/admin-login-return";

const RENEW_MESSAGE = "Натисніть «Продовжити з Discord» ще раз, щоб завершити вхід без доступу до email.";

/** No privileged key or admin credentials are ever used in the browser. */
function browserClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (
    window.location.origin !== PUBLIC_ORIGIN || !url || !key ||
    new URL(url).origin !== PUBLIC_SUPABASE_ORIGIN
  ) throw new Error("Discord-вхід недоступний у цьому середовищі.");
  return createBrowserClient(url, key);
}

export default function PublicDiscordLogin({ adminReturnTo, adminState }: {
  adminReturnTo?: AdminReturnPath;
  adminState?: 'login' | 'denied' | 'unavailable';
} = {}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const state = new URLSearchParams(window.location.search).get("oauth");
    if (state === "error") {
      setMessage("Не вдалося завершити Discord-вхід. Спробуйте ще раз.");
    } else if (state === "renew" && !adminReturnTo) {
      setMessage(RENEW_MESSAGE);
    }
  }, [adminReturnTo]);

  async function login() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const client = browserClient();
      // Keep the existing OAuth callback URL. This hint contains only a known route.
      try { document.cookie = adminReturnCookieHeader(adminReturnTo); } catch (error) { if (adminReturnTo) throw error; }
      const { error } = await client.auth.signInWithOAuth({
        provider: "discord",
        options: {
          redirectTo: `${PUBLIC_ORIGIN}/auth/public-callback`,
          queryParams: { scope: "identify" },
        },
      });
      if (error) throw error;
    } catch {
      try { document.cookie = adminReturnCookieHeader(null); } catch { /* No auth bypass. */ }
      setMessage("Не вдалося розпочати вхід через Discord.");
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#030711] px-4 py-8 text-white">
      <section className="w-full max-w-md rounded-2xl border border-blue-400/25 bg-[#10253e] p-6 text-center sm:p-8">
        <p className="text-xs font-bold uppercase tracking-widest text-blue-300">IRON LEAGUE · {adminReturnTo ? "АДМІН-ПАНЕЛЬ" : "АКАУНТ ГРАВЦЯ"}</p>
        <h1 className="mt-3 text-2xl font-black">{adminReturnTo ? "Вхід до адмін-панелі" : "Вхід через Discord"}</h1>
        <p className="mt-3 text-sm text-white/70">
          {adminReturnTo
            ? "Увійдіть через дозволений Discord-акаунт. Для адміністративних дій, як і раніше, потрібен пароль."
            : "Увійдіть через Discord, щоб отримати доступ до свого кабінету гравця. Прив’язку ігрового профілю схвалює адміністрація."}
        </p>
        {adminState === 'denied' && <p role="alert" className="mt-4 rounded-xl border border-amber-300/25 bg-amber-300/10 p-3 text-sm text-amber-100">Цей Discord-акаунт не має прав адміністратора. Якщо це не ваш адміністративний акаунт, змініть акаунт у Discord та повторіть вхід.</p>}
        {adminState === 'unavailable' && adminReturnTo && <p role="alert" className="mt-4 text-sm text-amber-100">Не вдалося перевірити сесію. <a className="underline" href={adminLoginPath(adminReturnTo)}>Повторити перевірку</a>.</p>}
        {adminReturnTo && <p className="mt-4 text-xs leading-relaxed text-white/60">На iPhone відкривайте сайт і завершуйте вхід в одному браузері Safari, не вбудованому браузері Discord.</p>}
        <div className="mt-5 space-y-2 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-left text-xs leading-5 text-white/80">
          {adminReturnTo ? (
            <p>Для службових акаунтів порядок обробки даних описано в політиці конфіденційності.</p>
          ) : (
            <>
              <p className="font-semibold text-emerald-200">Авторизація без запиту email</p>
              <p>Для входу достатньо вашого Discord-акаунта. За необхідності система запропонує оновити дозволи Discord.</p>
            </>
          )}
          <p>Перед входом ознайомтеся з <a href="/terms" className="font-semibold text-blue-200 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2">умовами користування</a> та <a href="/privacy" className="font-semibold text-blue-200 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2">політикою конфіденційності</a>. Реєстрація — від 13 років з урахуванням вимог Discord і законодавства; до 18 років потрібна згода батьків або законних представників.</p>
        </div>
        <button type="button" disabled={busy} onClick={() => void login()}
          className="mt-6 w-full rounded-xl bg-blue-600 px-4 py-3 font-bold text-white disabled:opacity-50">
          {busy ? "Переходимо до Discord…" : adminReturnTo ? "Увійти через Discord" : "Продовжити з Discord"}
        </button>
        {message === RENEW_MESSAGE ? (
          <div role="status" className="mt-4 space-y-1 rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3 text-sm text-emerald-100">
            <p className="font-semibold">Попередній дозвіл успішно відкликано</p>
            <p>{message}</p>
          </div>
        ) : message && <p role="alert" className="mt-4 text-sm text-rose-300">{message}</p>}
        <a href="/" className="mt-5 inline-block text-sm text-blue-300 underline">На головну Iron League</a>
      </section>
    </main>
  );
}

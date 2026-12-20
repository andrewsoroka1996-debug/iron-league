
"use client";

import Image from "next/image";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { showNativeAccountNavigation } from "./native-account-navigation";

const navigation = [
  { label: "Головна", href: "/" },
  { label: "Матчі", href: "/matches" },
  { label: "Дивізіони", href: "/divisions" },
  { label: "Турніри", href: "/#tournaments" },
  { label: "Міжсезонні", mobileLabel: "Міжсезонні турніри", href: "/interseason" },
  { label: "Гравці", href: "/players" },
  { label: "Коефіцієнти", href: "/coefficients" },
  { label: "Історія", href: "/history" },
  { label: "Новини", href: "/news" },
];

// Next.js-managed public links report pending state; native cabinet feedback
// is armed only by an ordinary click, without intercepting navigation.
function NavigationPending() {
  const { pending } = useLinkStatus();
  return pending ? <span hidden aria-hidden="true" data-il-nav-pending="" /> : null;
}

export default function SiteHeader() {
  const pathname = usePathname();

  const [menuOpen, setMenuOpen] = useState(false);

  function isActive(href: string) {
    if (href === "/") {
      return pathname === "/";
    }

    if (href.includes("#")) {
      return false;
    }

    return (
      pathname === href ||
      pathname.startsWith(`${href}/`)
    );
  }

  return (
    <>
    <header className="il-public-navigation sticky top-0 z-50 border-b border-il-border bg-il-background/95 text-il-text shadow-[0_8px_32px_rgba(0,0,0,0.15)] backdrop-blur-xl">

      <div className="mx-auto flex h-[76px] max-w-7xl items-center justify-between gap-2 px-3 sm:h-[84px] sm:gap-4 sm:px-6">

        {/* BRAND */}
        <Link
          href="/"
          onClick={() => setMenuOpen(false)}
          className="group flex min-w-0 shrink-0 items-center gap-2 sm:gap-3"
        >
          <div className="flex h-10 w-10 shrink-0 min-[400px]:h-12 min-[400px]:w-12 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-white/[0.03] p-1 sm:h-14 sm:w-14">
            <Image
              src="/iron-league-logo.jpg"
              alt="Iron League"
              width={56}
              height={56}
              priority
              className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-105"
            />
          </div>

          <div className="min-w-0">
            <div className="whitespace-nowrap text-[12px] font-black tracking-[0.08em] min-[400px]:text-[15px] min-[400px]:tracking-[0.12em] sm:text-lg">
              IRON LEAGUE
            </div>

            <div className="mt-1 text-[8px] font-semibold uppercase tracking-[0.12em] text-il-secondary min-[400px]:text-[9px] min-[400px]:tracking-[0.20em]">
              БІЛЬШЕ НІЖ ГРА
            </div>
          </div>
          <NavigationPending />
        </Link>

        {/* DESKTOP NAVIGATION */}
        <nav
          aria-label="Основна навігація"
          className="hidden items-center gap-3 xl:flex 2xl:gap-5"
        >
          {navigation.map((item) => {
            const active = isActive(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={
                  active ? "page" : undefined
                }
                className={`group relative whitespace-nowrap py-3 text-xs font-bold transition-colors duration-200 ${
                  active
                    ? "text-white"
                    : "text-il-secondary hover:text-white"
                }`}
              >
                {item.label}

                <span
                  aria-hidden="true"
                  className={`absolute bottom-0 left-0 h-[2px] rounded-full bg-il-primary transition-all duration-200 ${
                    active
                      ? "w-full opacity-100"
                      : "w-0 opacity-0 group-hover:w-full group-hover:opacity-70"
                  }`}
                />
                <NavigationPending />
              </Link>
            );
          })}
        </nav>

        {/* Always visible on desktop and mobile. Private routes must not be prefetched. */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          <a
            href="/account"
            aria-label="Мій кабінет"
            onClick={(event) => {
              setMenuOpen(false);
              showNativeAccountNavigation(event);
            }}
            className="flex min-h-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-il-gold/60 bg-il-gold/10 px-2 text-il-gold transition-colors hover:border-il-gold hover:bg-il-gold/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-il-gold xl:flex-row xl:gap-2 xl:px-3"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="8" r="3.5" />
              <path d="M5 21v-2a7 7 0 0 1 14 0v2" />
            </svg>
            <span className="whitespace-nowrap text-[10px] font-bold xl:hidden">Кабінет</span>
            <span className="hidden whitespace-nowrap text-xs font-bold xl:inline">Мій кабінет</span>
          </a>

          {/* MOBILE BUTTON */}
          <button
            type="button"
            aria-label={
              menuOpen
                ? "Закрити меню"
                : "Відкрити меню"
            }
            aria-expanded={menuOpen}
            aria-controls="iron-mobile-navigation"
            onClick={() => setMenuOpen((open) => !open)}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-white transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 xl:hidden ${
              menuOpen
                ? "border-blue-400/40 bg-blue-500/20"
                : "border-white/15 bg-white/5 hover:border-blue-400/30 hover:bg-white/10"
            }`}
          >
            {menuOpen ? (
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            ) : (
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* MOBILE NAVIGATION */}
      <nav
        id="iron-mobile-navigation"
        aria-label="Мобільна навігація"
        className={`border-t border-il-border bg-il-surface ${
          menuOpen ? "block" : "hidden"
        } xl:hidden`}
      >
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-2 px-4 py-4 sm:px-6">
          {navigation.map((item) => {
            const active = isActive(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                aria-current={
                  active ? "page" : undefined
                }
                className={`rounded-xl border px-4 py-3.5 text-sm font-semibold transition-all duration-200 ${
                  active
                    ? "border-blue-400/25 bg-blue-500/15 text-blue-300"
                    : "border-white/5 bg-white/[0.025] text-il-secondary hover:border-blue-400/20 hover:bg-white/5 hover:text-white"
                }`}
              >
                {item.mobileLabel ?? item.label}
                <NavigationPending />
              </Link>
            );
          })}
        </div>
      </nav>
      <span className="il-nav-progress" aria-hidden="true" />
    </header>
    {/* Sibling, not a child of the blurred sticky header: fixed to the viewport.
        The existing header image candidate is reused, with no eager preload. */}
    <div className="il-nav-overlay" aria-hidden="true">
      <div className="il-nav-overlay-emblem">
        <Image
          src="/iron-league-logo.jpg"
          alt=""
          width={56}
          height={56}
          loading="lazy"
          className="il-nav-overlay-logo"
        />
        <span>IRON LEAGUE</span>
      </div>
    </div>
    </>
  );
}

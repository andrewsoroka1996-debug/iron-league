import type { CSSProperties } from "react";
import "./OrganizationHomeTemplate.css";

export type HomeSection = "tournaments" | "results" | "archive" | "news" | "community";
export type HomeTheme = {
  background: string; surface: string; raised: string; text: string; muted: string;
  border: string; accent: string; accentText: string; heroText: string; heroShade: string;
  radius: string; heroLayout: "center" | "split";
};
export type HomeBrand = {
  name: string; initials: string; logoSrc?: string; slogan?: string; description?: string;
  desktopBackground?: string; mobileBackground?: string; theme: HomeTheme;
  sections?: readonly HomeSection[];
};
type HomeTournament = { id: string; title: string; detail?: string; href?: string };
type HomeLink = { label: string; href: string };
export type OrganizationHomeProps = {
  brand: HomeBrand;
  tournaments?: readonly HomeTournament[];
  archive?: readonly HomeTournament[];
  results?: readonly { id: string; tournament: string; home: string; away: string; score: string }[];
  news?: readonly { id: string; title: string; description?: string; href?: string }[];
  community?: readonly HomeLink[];
  contacts?: readonly HomeLink[];
  accountHref?: string;
  emptyTournamentsMessage?: string;
  pageNav?: { page: number; previousHref?: string; nextHref?: string };
};

const sectionLabels: Record<HomeSection, string> = {
  tournaments: "Турніри", results: "Останні результати", archive: "Історія",
  news: "Новини", community: "Спільнота",
};
const defaultSections: HomeSection[] = ["tournaments", "results", "news", "archive", "community"];

function Mark({brand}: {brand: HomeBrand}) {
  return brand.logoSrc ? <img className="il-oh-logo" src={brand.logoSrc} alt="" /> :
    <span className="il-oh-logoFallback" aria-hidden="true">{brand.initials}</span>;
}

export default function OrganizationHomeTemplate({
  brand, tournaments = [], archive = [], results = [], news = [], community = [], contacts = [], accountHref, emptyTournamentsMessage, pageNav,
}: OrganizationHomeProps) {
  const t = brand.theme;
  const theme = {
    "--org-bg": t.background, "--org-surface": t.surface, "--org-raised": t.raised,
    "--org-text": t.text, "--org-muted": t.muted, "--org-border": t.border,
    "--org-accent": t.accent, "--org-accent-text": t.accentText,
    "--org-hero-text": t.heroText, "--org-hero-shade": t.heroShade, "--org-radius": t.radius,
  } as CSSProperties;
  const populated: Record<HomeSection, boolean> = {
    tournaments: !!(tournaments.length || emptyTournamentsMessage), results: !!results.length, archive: !!archive.length,
    news: !!news.length, community: !!(community.length || contacts.length),
  };
  const sections = [...new Set(brand.sections ?? defaultSections)].filter(key => populated[key]);
  function tournamentCards(items: readonly HomeTournament[]) {
    return <div className="il-oh-cardGrid">{items.map(item =>
      <article className="il-oh-card" key={item.id}>
        <h3>{item.title}</h3>{item.detail && <p>{item.detail}</p>}
        {item.href && <a className="il-oh-textLink" href={item.href}>Переглянути турнір →</a>}
      </article>)}</div>;
  }
  return <div className="il-oh-root" style={theme}>
    <header className="il-oh-header">
      <div className="il-oh-headerInner">
        <a className="il-oh-brand" href="#organization-home"><Mark brand={brand}/><span>{brand.name}</span></a>
        <nav className="il-oh-nav" aria-label="Навігація організації">
          {sections.map(key => <a key={key} href={'#org-' + key}>{sectionLabels[key]}</a>)}
        </nav>
        {accountHref && <a className="il-oh-outline" href={accountHref}>Мій кабінет</a>}
      </div>
    </header>
    <main id="organization-home" className="il-oh-container">
      <section className="il-oh-hero" data-layout={t.heroLayout}>
        {(brand.desktopBackground || brand.mobileBackground) && <picture className="il-oh-heroImage">
          {brand.mobileBackground && <source media="(max-width: 640px)" srcSet={brand.mobileBackground}/>}
          <img src={brand.desktopBackground || brand.mobileBackground} alt="" />
        </picture>}
        <div className="il-oh-heroContent">
          <div className="il-oh-heroMark"><Mark brand={brand}/></div>
          <div className="il-oh-heroCopy">
            <h1>{brand.name}</h1>
            {brand.slogan && <p className="il-oh-slogan">{brand.slogan}</p>}
            {brand.description && <p className="il-oh-description">{brand.description}</p>}
            {!!sections.length && <div className="il-oh-actions">
              <a className="il-oh-primary" href={'#org-' + sections[0]}>{sectionLabels[sections[0]]} ↓</a>
              {sections.includes("results") && sections[0] !== "results" && <a className="il-oh-heroSecondary" href="#org-results">Результати</a>}
            </div>}
          </div>
        </div>
      </section>
      {sections.map(key => <section key={key} id={'org-' + key} className="il-oh-section">
        <h2>{sectionLabels[key]}</h2>
        {key === "tournaments" && (tournaments.length ? tournamentCards(tournaments) : <p className="il-oh-card">{emptyTournamentsMessage}</p>)}
        {key === "archive" && tournamentCards(archive)}
        {key === "results" && <div className="il-oh-resultList">{results.map(result =>
          <article className="il-oh-result" key={result.id}>
            <div className="il-oh-resultTournament">{result.tournament}</div>
            <div className="il-oh-matchup">
              <span>{result.home}</span><strong>{result.score}</strong><span>{result.away}</span>
            </div>
          </article>)}</div>}
        {key === "news" && <div className="il-oh-cardGrid">{news.map(item =>
          <article className="il-oh-card" key={item.id}>
            <h3>{item.title}</h3>{item.description && <p>{item.description}</p>}
            {item.href && <a className="il-oh-textLink" href={item.href}>Читати →</a>}
          </article>)}</div>}
        {key === "community" && <div className="il-oh-cardGrid">
          {!!community.length && <div className="il-oh-card"><h3>Соціальні мережі</h3><div className="il-oh-linkList">{community.map(link => <a key={link.href} href={link.href}>{link.label} →</a>)}</div></div>}
          {!!contacts.length && <div className="il-oh-card"><h3>Контакти організаторів</h3><div className="il-oh-linkList">{contacts.map(link => <a key={link.href} href={link.href}>{link.label} →</a>)}</div></div>}
        </div>}
      </section>)}
      {pageNav && (pageNav.previousHref || pageNav.nextHref) && <nav aria-label="Сторінки турнірів" className="il-oh-actions">
        {pageNav.previousHref && <a className="il-oh-outline" href={pageNav.previousHref}>← Попередня</a>}
        <span>Сторінка {pageNav.page}</span>
        {pageNav.nextHref && <a className="il-oh-outline" href={pageNav.nextHref}>Наступна →</a>}
      </nav>}
      <footer className="il-oh-footer">{brand.name}</footer>
    </main>
  </div>;
}

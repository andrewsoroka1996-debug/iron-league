import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import OrganizationHomeTemplate, { type HomeBrand, type HomeTheme } from "../../components/OrganizationHomeTemplate";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Локальний перегляд головної організації", robots: { index: false, follow: false } };
const arena: HomeTheme = {
  background: "#08121c", surface: "#101e2b", raised: "#172d3d", text: "#f3f8fc",
  muted: "#a7b9c8", border: "#294255", accent: "#53dec5", accentText: "#06251f",
  heroText: "#ffffff", heroShade: "linear-gradient(90deg,rgba(5,16,27,.92),rgba(5,16,27,.68))",
  radius: "18px", heroLayout: "split",
};
const clean: HomeTheme = {
  background: "#f3f4f8", surface: "#ffffff", raised: "#e4e8f9", text: "#232744",
  muted: "#525c76", border: "#d0d5e5", accent: "#4536b7", accentText: "#ffffff",
  heroText: "#232744", heroShade: "linear-gradient(135deg,#e8e9fa,#f5f4ff)",
  radius: "6px", heroLayout: "center",
};
export default async function Page({searchParams}: {searchParams: Promise<{theme?: string | string[]}>}) {
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL || process.env.VERCEL_ENV ||
      process.env.IRON_LEAGUE_ORGANIZATION_HOME_PREVIEW !== "true") notFound();
  const h = await headers();
  if (!/^(localhost|127\.0\.0\.1):(3000|3001)$/.test(h.get("host") ?? "") ||
      (h.get("x-forwarded-host") && h.get("x-forwarded-host") !== h.get("host"))) notFound();
  const alternate = (await searchParams).theme === "clean";
  const brand: HomeBrand = {
    name: "Партнерська організація 1", initials: "П1", slogan: "Змагання для спільноти eFootball",
    description: "Турніри, результати та історія змагань в одному просторі.",
    theme: alternate ? clean : arena,
    desktopBackground: alternate ? undefined : "/backgrounds/iron-league-stadium-symmetric-v2.webp",
    sections: alternate ? ["tournaments", "news", "results", "archive"] : undefined,
  };
  return <>
    <aside aria-label="Режим локального перегляду" style={{background:"#111827",color:"#f8fafc",padding:"12px 20px",display:"flex",gap:16,alignItems:"center",flexWrap:"wrap",fontSize:14}}>
      <span>Локальний перегляд · демонстраційні дані · без публікації</span>
      <a href="?theme=arena" aria-current={!alternate ? "page" : undefined} style={{color:"#a5f3fc",fontWeight:!alternate?800:400}}>Темна спортивна тема</a>
      <a href="?theme=clean" aria-current={alternate ? "page" : undefined} style={{color:"#c4b5fd",fontWeight:alternate?800:400}}>Світла мінімалістична тема</a>
    </aside>
    <OrganizationHomeTemplate brand={brand}
      tournaments={[{id:"preview-1",title:"Кубок партнера",detail:"Плей-оф · триває"},{id:"preview-2",title:"Відкритий турнір",detail:"Груповий етап · триває"}]}
      results={[{id:"preview-r1",tournament:"Кубок партнера",home:"Гравець 1",away:"Гравець 2",score:"3 : 1"},{id:"preview-r2",tournament:"Відкритий турнір",home:"Гравець 3",away:"Гравець 4",score:"2 : 2"}]}
      archive={[{id:"preview-a1",title:"Кубок спільноти",detail:"Завершено"}]}
      news={[{id:"preview-n1",title:"Новий турнір спільноти",description:"Приклад короткого анонсу від організатора."}]}
    />
  </>;
}

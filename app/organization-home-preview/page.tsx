import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import OrganizationHomeTemplate from "../../components/OrganizationHomeTemplate";

import { organizationHomeBrand } from "../../components/OrganizationHomeTheme";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Локальний перегляд головної організації", robots: { index: false, follow: false } };
export default async function Page({searchParams}: {searchParams: Promise<{theme?: string | string[]}>}) {
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL || process.env.VERCEL_ENV ||
      process.env.IRON_LEAGUE_ORGANIZATION_HOME_PREVIEW !== "true") notFound();
  const h = await headers();
  if (!/^(localhost|127\.0\.0\.1):(3000|3001)$/.test(h.get("host") ?? "") ||
      (h.get("x-forwarded-host") && h.get("x-forwarded-host") !== h.get("host"))) notFound();
  const alternate = (await searchParams).theme === "clean";
  const brand = {
    ...organizationHomeBrand("Партнерська організація 1", "П1", alternate),
    slogan: "Змагання для спільноти eFootball",
    description: "Турніри, результати та історія змагань в одному просторі.",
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

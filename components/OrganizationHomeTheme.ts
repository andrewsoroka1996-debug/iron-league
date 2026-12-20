import type { HomeBrand, HomeTheme } from "./OrganizationHomeTemplate";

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
export function organizationHomeBrand(name: string, initials: string, alternate: boolean): HomeBrand {
  return {
    name, initials, theme: alternate ? clean : arena,
    desktopBackground: alternate ? undefined : "/backgrounds/iron-league-stadium-symmetric-v2.webp",
    sections: alternate ? ["tournaments", "news", "results", "archive", "community"] : undefined,
  };
}

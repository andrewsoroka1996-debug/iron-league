export const ADMIN_SECTIONS = [
  { id: 'matches', href: '/admin', label: 'Сезонні матчі', short: 'Сезон', group: 'Матчі та результати', icon: 'matches' },
  { id: 'interseason', href: '/admin/interseason-results', label: 'Міжсезонні результати', short: 'Міжсезоння', group: 'Матчі та результати', icon: 'bracket' },
  { id: 'results', href: '/admin/player-result-submissions', label: 'Заявки результатів', short: 'Заявки', group: 'Матчі та результати', icon: 'clipboard' },
  { id: 'tournaments', href: '/admin/tournaments', label: 'Турніри', short: 'Турніри', group: 'Змагання', icon: 'trophy' },
  { id: 'draw', href: '/admin/interseason-draw-preview', label: 'Міжсезонне жеребкування', short: 'Жеребкування', group: 'Змагання', icon: 'bracket' },
  { id: 'featured', href: '/admin/featured-matches', label: 'Вибрані матчі', short: 'Вибрані', group: 'Змагання', icon: 'star' },
  { id: 'accounts', href: '/admin/player-accounts', label: 'Акаунти гравців', short: 'Акаунти', group: 'Гравці', icon: 'users' },
  { id: 'emblems', href: '/admin/player-emblems', label: 'Емблеми та зображення', short: 'Емблеми', group: 'Гравці', icon: 'image' },
  { id: 'replacements', href: '/admin/player-replacements', label: 'Заміни гравців', short: 'Заміни', group: 'Гравці', icon: 'swap' },
  { id: 'coefficients', href: '/admin/coefficient-adjustments', label: 'Коефіцієнти', short: 'Коефіцієнти', group: 'Гравці', icon: 'chart' },
  { id: 'news', href: '/admin/news', label: 'Новини', short: 'Новини', group: 'Контент', icon: 'news' },
] as const;
export type AdminSection = typeof ADMIN_SECTIONS[number]['id'];
export type AdminNavItem = typeof ADMIN_SECTIONS[number];
export type AdminNavFlags = { results: boolean; draw: boolean; interseason: boolean; accounts: boolean };

export function adminNavigation(flags: AdminNavFlags): AdminNavItem[] {
  return ADMIN_SECTIONS.filter(item => {
    switch (item.id) {
      case 'results': case 'draw': case 'interseason': case 'accounts': return flags[item.id] === true;
      default: return true;
    }
  });
}
export function mobileQuickLinks(items: readonly AdminNavItem[]): AdminNavItem[] {
  const order: AdminSection[] = ['matches', 'interseason', 'results', 'tournaments', 'accounts', 'emblems'];
  return order.flatMap(id => items.filter(item => item.id === id)).slice(0, 3);
}

'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ADMIN_SECTIONS, mobileQuickLinks, type AdminNavItem, type AdminSection } from './admin-navigation';

const paths: Record<string, string> = {
  matches: 'M3 5h18v14H3zM12 5v14M3 9h4v6H3m18-6h-4v6h4M12 10a2 2 0 1 0 0 4a2 2 0 1 0 0-4',
  bracket: 'M3 4h5v5H3zM3 15h5v5H3zM8 6.5h5v11H8M13 12h8',
  clipboard: 'M8 5H5v16h14V5h-3M9 3h6v4H9zM8 12h8m-8 4h6',
  trophy: 'M8 3h8v7a4 4 0 0 1-8 0zM8 5H4v3a4 4 0 0 0 4 4m8-7h4v3a4 4 0 0 1-4 4M12 14v5m-5 2h10',
  star: 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z',
  users: 'M15 21v-3a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v3m17 0v-3a5 5 0 0 0-4-5M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6m7-6a3 3 0 0 1 0 6',
  image: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M15 8h.01',
  swap: 'M4 7h16l-4-4m4 4-4 4M20 17H4l4-4m-4 4 4 4',
  chart: 'M4 3v17h17M8 16v-4m5 4V8m5 8V5',
  news: 'M5 4h14v16H5zM8 8h8m-8 4h8m-8 4h5',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'm5 5 14 14M19 5 5 19',
  collapse: 'M3 4h18v16H3zM9 4v16m7-12-4 4 4 4',
  expand: 'M3 4h18v16H3zM9 4v16m4-12 4 4-4 4',
  external: 'M14 4h6v6m0-6-9 9M11 4H4v16h16v-7',
};
function Icon({ name }: { name: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="il-admin-icon"><path d={paths[name]} /></svg>;
}

const UI_KEY = 'il-admin-sidebar-collapsed-v1';
export default function AdminWorkspaceClient({ current, navigation, children }: { current: AdminSection; navigation: AdminNavItem[]; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    try { setCollapsed(sessionStorage.getItem(UI_KEY) === '1'); } catch { /* UI preference only */ }
  }, []);
  function toggleSidebar() {
    const next = !collapsed;
    setCollapsed(next);
    try { sessionStorage.setItem(UI_KEY, next ? '1' : '0'); } catch { /* optional UI preference */ }
  }
  function showMenu() {
    if (dialog.current && !dialog.current.open) { dialog.current.showModal(); setMenuOpen(true); }
  }
  function closeMenu() { dialog.current?.close(); }
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const onResize = () => { if (media.matches && dialog.current?.open) dialog.current.close(); };
    media.addEventListener('change', onResize);
    return () => media.removeEventListener('change', onResize);
  }, []);
  const title = ADMIN_SECTIONS.find(item => item.id === current)?.label ?? 'Адміністрування';
  const groups = [...new Set(navigation.map(item => item.group))];
  function links(mobile: boolean) {
    return groups.map(group => <div className="il-admin-group" key={group}>
      <p className="il-admin-group-label">{group}</p>
      {navigation.filter(item => item.group === group).map(item => <a key={item.id} href={item.href} title={item.label} aria-current={current === item.id ? 'page' : undefined} className="il-admin-link" onClick={mobile ? closeMenu : undefined}>
        <Icon name={item.icon} /><span className="il-admin-link-label">{item.label}</span>
      </a>)}
    </div>);
  }
  return <div className={`il-admin-shell${collapsed ? ' il-admin-collapsed' : ''}`}>
    <aside className="il-admin-sidebar">
      <div className="il-admin-brand"><span className="il-admin-logo" aria-hidden="true"/><span className="il-admin-brand-label"><strong>IRON LEAGUE</strong><small>Панель організатора</small></span></div>
      <button type="button" className="il-admin-collapse" aria-expanded={!collapsed} aria-controls="il-admin-desktop-navigation" aria-label={collapsed ? 'Розгорнути бічне меню' : 'Згорнути бічне меню'} title={collapsed ? 'Розгорнути меню' : 'Згорнути меню'} onClick={toggleSidebar}><Icon name={collapsed ? 'expand' : 'collapse'} /><span className="il-admin-link-label">Згорнути меню</span></button>
      <nav id="il-admin-desktop-navigation" aria-label="Адміністративні розділи">{links(false)}</nav>
      <div className="il-admin-exits"><a className="il-admin-link" href="/" title="На сайт"><Icon name="external"/><span className="il-admin-link-label">На сайт</span></a><a className="il-admin-link" href="/players" title="Гравці сайту"><Icon name="users"/><span className="il-admin-link-label">Гравці сайту</span></a><a className="il-admin-link" href="/account" title="Мій акаунт"><Icon name="users"/><span className="il-admin-link-label">Мій акаунт</span></a></div>
    </aside>
    <div className="il-admin-workarea">
      <header className="il-admin-topbar"><div className="il-admin-mobile-brand"><span className="il-admin-logo" aria-hidden="true"/><strong>IRON LEAGUE</strong></div><div className="il-admin-location"><span>АДМІНІСТРУВАННЯ</span><strong>{title}</strong></div><a href="/" className="il-admin-site-link">На сайт <Icon name="external"/></a></header>
      <div className="il-admin-content">{children}</div>
    </div>
    <nav className="il-admin-bottom" aria-label="Швидка навігація">
      {mobileQuickLinks(navigation).map(item => <a href={item.href} key={item.id} aria-label={item.label} aria-current={current === item.id ? 'page' : undefined}><Icon name={item.icon}/><span>{item.short}</span></a>)}
      <button ref={opener} type="button" aria-haspopup="dialog" aria-expanded={menuOpen} aria-controls="il-admin-mobile-dialog" onClick={showMenu}><Icon name="menu"/><span>Меню</span></button>
    </nav>
    <dialog ref={dialog} id="il-admin-mobile-dialog" className="il-admin-dialog" aria-labelledby="il-admin-menu-title" onClose={() => { setMenuOpen(false); if (!window.matchMedia('(min-width: 1024px)').matches) opener.current?.focus(); }}>
      <div className="il-admin-dialog-head"><h2 id="il-admin-menu-title">Усі розділи</h2><button type="button" aria-label="Закрити меню" onClick={closeMenu}><Icon name="close"/></button></div>
      <nav aria-label="Усі адміністративні розділи">{links(true)}</nav>
      <div className="il-admin-exits"><a className="il-admin-link" href="/" onClick={closeMenu}><Icon name="external"/><span>На сайт</span></a><a className="il-admin-link" href="/players" onClick={closeMenu}><Icon name="users"/><span>Гравці сайту</span></a><a className="il-admin-link" href="/account" onClick={closeMenu}><Icon name="users"/><span>Мій акаунт</span></a></div>
    </dialog>
  </div>;
}

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Avatar, useSession } from "../../entities/session";
import { CommandPalette } from "../../features/command-palette";
import { useTheme } from "../../shared/lib";
import { PageLink } from "../../shared/ui";
import { manageLinks } from "./model";

const iconProps = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", "aria-hidden": true } as const;
const SearchIcon = () => <svg {...iconProps}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>;
const SunIcon = () => <svg {...iconProps}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5" /></svg>;
const MoonIcon = () => <svg {...iconProps} strokeLinejoin="round"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" /></svg>;

export function Shell({ view, managing, children }: { view: string; managing: boolean; children: ReactNode }) {
  const { user, logout } = useSession();
  const [palette, setPalette] = useState(false);
  const [menu, setMenu] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const header = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menu) return;
    const keys = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenu(false);
      menuButton.current?.focus();
    };
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !header.current?.contains(event.target)) setMenu(false);
    };
    document.addEventListener("keydown", keys);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", keys);
      document.removeEventListener("pointerdown", outside);
    };
  }, [menu]);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && Boolean(event.target.closest("input, textarea, select, [contenteditable=true], dialog"));
      const slash = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !typing;
      if (!slash && (!(event.ctrlKey || event.metaKey) || event.code !== "KeyK")) return;
      event.preventDefault();
      setPalette((open) => slash || !open);
    };
    let last = window.scrollY;
    const scroll = () => {
      const next = window.scrollY;
      if (Math.abs(next - last) < 6) return;
      setHidden(next > last && next > 160);
      last = next;
    };
    window.addEventListener("keydown", keys);
    window.addEventListener("scroll", scroll, { passive: true });
    return () => {
      window.removeEventListener("keydown", keys);
      window.removeEventListener("scroll", scroll);
    };
  }, []);
  useEffect(() => { setMenu(false); setHidden(false); }, [view]);
  const staff = user && user.role !== "reader";
  const links = manageLinks.filter((item) => user?.role === "admin" || !item.admin);
  const isCurrent = (target: string) => view === target || (view === "editor" && target === "articles");
  const commands = [
    { label: "Головна", view: "home" }, { label: "Усі матеріали", view: "feed" },
    ...(user ? [{ label: "Бібліотека", view: "me" }, { label: "Налаштування акаунта", view: "settings" }] : []),
    ...(staff ? [...links.map((item) => ({ label: item.label, view: item.view, hint: "Керування" })), { label: "Нова стаття", view: "editor", hint: "Керування" }] : []),
  ];
  return (
    <>
      <a className="skip" href="#main">До вмісту</a>
      <header ref={header} className={`topbar ${managing ? "solid" : ""} ${hidden && !menu ? "hidden" : ""}`}>
        <PageLink view="home" className="logo">Контур</PageLink>
        <nav id="site-menu" className={menu ? "open" : ""} aria-label="Головна навігація">
          <PageLink view="feed" aria-current={view === "feed" ? "page" : undefined}>Матеріали</PageLink>
          <PageLink view="authors" aria-current={view === "authors" ? "page" : undefined}>Автори</PageLink>
          {staff && <PageLink view="overview" aria-current={managing ? "page" : undefined}>Керування</PageLink>}
          {user && <PageLink view="me" aria-current={view === "me" ? "page" : undefined}>Бібліотека</PageLink>}
          {managing && <div className="menu-sections" role="group" aria-label="Розділи керування">{links.map((item) => <PageLink key={item.view} view={item.view} aria-current={isCurrent(item.view) ? "page" : undefined}>{item.label}</PageLink>)}</div>}
          {user && <button className="menu-logout" onClick={() => { setMenu(false); void logout(); }}>Вийти</button>}
        </nav>
        <div className="topbar-tools">
          <button className="search-button" aria-label="Пошук" aria-haspopup="dialog" aria-keyshortcuts="/ Control+K" onClick={() => setPalette(true)}><SearchIcon /><span>Натисніть <kbd>/</kbd> для пошуку</span></button>
          <button className="icon-button" aria-label={theme === "dark" ? "Увімкнути світлу тему" : "Увімкнути темну тему"} onClick={toggleTheme}>{theme === "dark" ? <SunIcon /> : <MoonIcon />}</button>
          {user && <PageLink view="settings" className="account-link" aria-label={`Налаштування акаунта: ${user.display_name}`} aria-current={view === "settings" ? "page" : undefined}><Avatar name={user.display_name} avatarKey={user.avatar_key} /></PageLink>}
          {user ? <button className="header-action logout" onClick={() => void logout()}>Вийти</button> : <PageLink view="account" className="header-action main">Увійти</PageLink>}
        </div>
        <button ref={menuButton} className="menu-button" aria-controls="site-menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? "Закрити" : "Меню"}</button>
      </header>
      {managing ? (
        <div className="workspace">
          <aside><nav aria-label="Керування">{[...new Set(links.map((item) => item.group))].map((group) => <section key={group} aria-labelledby={`group-${group}`}><h2 id={`group-${group}`}>{group}</h2>{links.filter((item) => item.group === group).map((item) => <PageLink key={item.view} view={item.view} aria-current={isCurrent(item.view) ? "page" : undefined}><svg {...iconProps} strokeLinejoin="round"><path d={item.icon} /></svg>{item.label}</PageLink>)}</section>)}</nav><p>{user?.display_name}</p></aside>
          <main id="main" tabIndex={-1}>{children}</main>
        </div>
      ) : <main id="main" tabIndex={-1}>{children}</main>}
      {palette && <CommandPalette commands={commands} onClose={() => setPalette(false)} />}
    </>
  );
}

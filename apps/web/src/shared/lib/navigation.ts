import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
};
const focusMain = () => document.getElementById("main")?.focus({ preventScroll: true });
const positions = new Map<string, number>();
let restoring = 0;
let restoreRun = 0;
const root = import.meta.env.BASE_URL.replace(/\/$/, "");
export const assetPath = (path: string) => root + path;
const snapshot = () => window.location.pathname + window.location.search;
export type PageParams = Record<string, string | number | undefined>;
export const managedViews = ["overview", "articles", "editor", "calendar", "moderation", "taxonomy", "analytics", "labs", "users", "audit"];

export function pageHref(view: string, params: PageParams = {}) {
  const { slug, category, ...rest } = params;
  const segment = view === "feed" ? category : slug;
  let path = view === "home" ? "/" : `/${managedViews.includes(view) ? "manage/" : ""}${view}`;
  if (segment !== undefined && segment !== "") path += `/${segment}`;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(rest)) if (value !== undefined && value !== "") search.set(key, String(value));
  const result = search.toString();
  return root + (result ? `${path}?${result}` : path);
}
const notify = () => listeners.forEach((listener) => listener());
export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let current = snapshot();
function restoreScroll(top: number) {
  restoreRun += 1;
  const run = restoreRun, deadline = performance.now() + 2500;
  restoring = run;
  const stop = () => { if (run === restoring) restoring = 0; };
  const options = { once: true, passive: true };
  window.addEventListener("wheel", stop, options);
  window.addEventListener("touchstart", stop, options);
  window.addEventListener("keydown", stop, options);
  const step = () => {
    if (run !== restoring) return;
    window.scrollTo({ top, behavior: "instant" });
    if (Math.abs(window.scrollY - top) < 2 || performance.now() > deadline) stop();
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
window.addEventListener("scroll", () => { if (!restoring) positions.set(current, window.scrollY); }, { passive: true });
window.addEventListener("popstate", () => {
  const next = snapshot();
  if (next === current) return;
  current = next;
  restoreScroll(positions.get(next) ?? 0);
  requestAnimationFrame(focusMain);
});

let guard: (() => Promise<boolean>) | null = null;
export function setLeaveGuard(value: (() => Promise<boolean>) | null) {
  guard = value;
}
export function openPage(view: string, params: PageParams = {}) {
  const href = pageHref(view, params);
  if (href === snapshot()) {
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  if (guard) {
    void guard().then((allowed) => {
      if (!allowed) return;
      guard = null;
      openPage(view, params);
    });
    return;
  }
  const apply = () => {
    window.history.pushState(null, "", href);
    restoring = 0;
    current = href;
    flushSync(notify);
    focusMain();
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  if (document.startViewTransition && !reducedMotion()) void document.startViewTransition(apply).finished.catch(() => undefined);
  else apply();
}
export function replaceParams(view: string, params: PageParams) {
  window.history.replaceState(null, "", pageHref(view, params));
  current = snapshot();
  notify();
}
export function useLocationParams() {
  const [pathname = "/", search = ""] = useSyncExternalStore(subscribe, snapshot).slice(root.length).split("?");
  const params = new URLSearchParams(search);
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] === "manage") {
    parts.shift();
    if (!parts.length) parts.push("overview");
  }
  const [view = "home", segment] = parts;
  params.set("view", view);
  if (segment) params.set(view === "feed" ? "category" : "slug", segment);
  return params;
}

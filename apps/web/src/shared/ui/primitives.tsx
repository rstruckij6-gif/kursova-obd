import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { ApiError } from "../api";
import type { Resource } from "../api";
import { statusLabels } from "../lib";
import { PageLink } from "./link";

const NotificationContext = createContext<(message: string, error?: boolean) => void>(() => undefined);
export const useNotify = () => useContext(NotificationContext);
interface Notice { id: number; message: string; error: boolean }
function Toast({ item, onClose }: { item: Notice; onClose: (id: number) => void }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || item.error) return;
    const timer = window.setTimeout(() => onClose(item.id), 6000);
    return () => window.clearTimeout(timer);
  }, [paused, item, onClose]);
  return <div className={item.error ? "toast error" : "toast"} onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}><p>{item.message}</p><button type="button" aria-label="Закрити сповіщення" onClick={() => onClose(item.id)}>×</button></div>;
}
export function Notifications({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Notice[]>([]);
  const notify = useCallback((message: string, error = false) => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current.slice(-2), { id, message, error }]);
  }, []);
  const close = useCallback((id: number) => setItems((current) => current.filter((item) => item.id !== id)), []);
  return (
    <NotificationContext value={notify}>
      {children}
      <div className="toasts"><div role="status">{items.filter((item) => !item.error).map((item) => <Toast key={item.id} item={item} onClose={close} />)}</div><div role="alert">{items.filter((item) => item.error).map((item) => <Toast key={item.id} item={item} onClose={close} />)}</div></div>
    </NotificationContext>
  );
}
export function Load<T>({ resource, skeleton, children }: { resource: Resource<T>; skeleton?: "cards" | "rows" | "panels"; children: (data: T) => ReactNode }) {
  if (resource.data !== undefined) return <>{resource.error && <p className="inline-error" role="alert">{resource.error.message} <button type="button" className="text-button" onClick={resource.retry}>Повторити</button></p>}{children(resource.data)}</>;
  if (resource.error instanceof ApiError && resource.error.status === 404) return <Empty title={resource.error.message}><PageLink view={window.location.pathname.startsWith("/manage") ? "articles" : "feed"} className="button primary">До матеріалів</PageLink></Empty>;
  if (resource.error) return <Empty title={resource.error.message}><button className="button" onClick={resource.retry}>Спробувати ще раз</button></Empty>;
  if (skeleton) return <div className={`skeleton skeleton-${skeleton}`} role="status"><span className="sr">Завантаження</span>{Array.from({ length: skeleton === "rows" ? 8 : 6 }, (_, index) => <i key={index} aria-hidden="true" />)}</div>;
  return <div className="loading" role="status"><i /><i /><i /><span>Завантаження</span></div>;
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><h2>{title}</h2>{children}</div>;
}
export function Status({ value }: { value: string }) {
  return <span className={`status status-${value}`}>{statusLabels[value] ?? value}</span>;
}
export function Pager({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }) {
  if (pages < 2) return null;
  const numbers = Array.from({ length: pages }, (_, index) => index + 1).filter((item) => item === 1 || item === pages || Math.abs(item - page) < 2);
  return (
    <nav className="pager" aria-label="Сторінки">
      <button className="button" disabled={page <= 1} onClick={() => onChange(page - 1)}>Попередня</button>
      <ol>{numbers.map((item, index) => <li key={item}>{index > 0 && item - (numbers[index - 1] ?? item) > 1 && <span aria-hidden="true">…</span>}<button className="page-number" aria-label={`Сторінка ${item} з ${pages}`} aria-current={item === page ? "page" : undefined} onClick={() => { if (item !== page) onChange(item); }}>{item}</button></li>)}</ol>
      <button className="button" disabled={page >= pages} onClick={() => onChange(page + 1)}>Наступна</button>
    </nav>
  );
}
export function Reveal({ text, className = "" }: { text: string; className?: string }) {
  return <span className={className}>{text.split(" ").map((word, index) => <span className="mask" key={`${word}${index}`}><span style={{ "--i": index } as CSSProperties}>{word}</span>{" "}</span>)}</span>;
}

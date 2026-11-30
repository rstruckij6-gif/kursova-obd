import { useState } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";
import { Cover, PageLink } from "../../shared/ui";
import "./account.css";

export interface Scene { first: string; second: string; text: string; badge: string; note: string; seed: number }
const arrow = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
export const Forward = () => <svg {...arrow}><path d="M5 12h14m-6-6 6 6-6 6" /></svg>;
export const Back = () => <svg {...arrow}><path d="M19 12H5m6-6-6 6 6 6" /></svg>;
const Eye = ({ open }: { open: boolean }) => <svg {...arrow}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{open && <path d="m4 4 16 16" />}</svg>;
export const Mark = () => <svg width="40" height="40" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 18C3 10 9 4 17 5s12 7 11 13-6 10-13 10S3 24 3 18Z" /><path d="M8 18c0-5 4-9 9-8s7 4 6 8-4 6-8 6-7-2-7-6Z" /><path d="M13 18c0-2 2-4 4-3s3 2 2 4-2 2-4 2-2-1-2-3Z" /></svg>;

export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [visible, setVisible] = useState(false);
  return <span className="auth-password"><input {...props} type={visible ? "text" : "password"} maxLength={128} /><button type="button" aria-label={visible ? "Приховати пароль" : "Показати пароль"} onClick={() => setVisible(!visible)}><Eye open={visible} /></button></span>;
}
export function Steps({ step, back }: { step: number; back: ReactNode }) {
  return <div className="auth-steps">{back}<div><p><span>Відновлення</span><span>Крок {step} з 3</span></p><progress max={3} value={step} aria-label="Відновлення доступу" /></div></div>;
}
export function AuthLayout({ scene, children }: { scene: Scene; children: ReactNode }) {
  return (
    <section className="auth">
      <div className="auth-frame">
        <div className="auth-scene">
          <Cover key={scene.seed} seed={scene.seed} />
          <PageLink view="home" className="auth-back"><Back /> На головну</PageLink>
          <div className="auth-slogan" key={scene.first}><p className="auth-headline">{scene.first}<br /><span>{scene.second}</span></p><p>{scene.text}</p></div>
          <div className="auth-badge"><Mark /><p><b>{scene.badge}</b><span>{scene.note}</span></p></div>
        </div>
        <div className="auth-side">
          {children}
          <footer className="auth-footer"><span>© 2026 Контур</span><nav aria-label="Правила"><PageLink view="rules">Правила</PageLink><PageLink view="privacy">Конфіденційність</PageLink></nav></footer>
        </div>
      </div>
    </section>
  );
}

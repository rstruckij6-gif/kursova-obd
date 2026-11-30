import type { ReactNode } from "react";
import { Avatar, roleLabels, useSession } from "../../entities/session";
import type { User } from "../../entities/session";
import { api, useResource } from "../../shared/api";
import type { Resource } from "../../shared/api";
import { longDate } from "../../shared/lib";
import { Empty, PageLink, useNotify, useSubmit } from "../../shared/ui";
import { Activity, Devices } from "./devices";
import { Data, Notices } from "./data";
import type { Overview } from "./model";
import { Profile } from "./profile";
import { Security } from "./security";
import "./settings.css";

const sections = [
  { slug: "profile", label: "Профіль" },
  { slug: "security", label: "Безпека" },
  { slug: "devices", label: "Пристрої" },
  { slug: "activity", label: "Активність" },
  { slug: "notifications", label: "Сповіщення" },
  { slug: "data", label: "Дані та видалення" },
];
function Banners({ user }: { user: User }) {
  const { refresh } = useSession();
  const form = useSubmit();
  const notify = useNotify();
  return (
    <>
      {user.deletion_at && <div className="banner danger" role="alert"><p><b>Акаунт буде видалено {longDate(user.deletion_at)}</b> До цього дня рішення можна скасувати.</p><button className="button" disabled={form.busy} onClick={() => void form.run(async () => { await api.write("/account/deletion", "DELETE", {}); await refresh(); notify("Видалення скасовано"); })}>Скасувати видалення</button></div>}
      {!user.email_verified && <div className="banner"><p><b>Пошту не підтверджено.</b> Відкрийте посилання з листа на {user.email}.</p><button className="button" disabled={form.busy} onClick={() => void form.run(async () => { await api.write("/account/email/verification", "POST", {}); notify("Лист надіслано"); })}>Надіслати ще раз</button></div>}
      {form.error && <p className="inline-error" role="alert">{form.error}</p>}
    </>
  );
}
export function SettingsPage({ section }: { section: string }) {
  const { user } = useSession();
  const overview: Resource<Overview> = useResource<Overview>("/account");
  const current = section || "profile";
  if (!user) return null;
  const pages: Record<string, ReactNode> = {
    profile: <Profile user={user} overview={overview} />,
    security: <Security user={user} overview={overview} />,
    devices: <Devices />,
    activity: <Activity />,
    notifications: <Notices overview={overview} />,
    data: <Data user={user} />,
  };
  return (
    <div className="wrap account-center">
      <aside>
        <div className="account-card"><Avatar name={user.display_name} avatarKey={user.avatar_key} /><p><b>{user.display_name}</b><span>{roleLabels[user.role]}</span></p></div>
        <nav aria-label="Налаштування акаунта">{sections.map((item) => <PageLink key={item.slug} view="settings" params={{ slug: item.slug }} aria-current={item.slug === current ? "page" : undefined}>{item.label}</PageLink>)}</nav>
      </aside>
      <div className="account-body">
        <Banners user={user} />
        {pages[current] ?? <Empty title="Розділ не знайдено"><PageLink view="settings" className="button">До профілю</PageLink></Empty>}
      </div>
    </div>
  );
}

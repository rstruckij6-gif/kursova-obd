import { assetPath, dateTime } from "../../shared/lib";

export interface SecurityEvent { id: number; kind: string; ip: string; user_agent: string; details: string; created_at: string; by_staff?: boolean; actor?: string | null }
const labels: Record<string, string> = {
  login: "Вхід до акаунта",
  login_failed: "Невдала спроба входу",
  mfa_failed: "Неправильний код входу",
  confirm_failed: "Неправильний пароль підтвердження",
  registered: "Акаунт створено",
  invitation_accepted: "Запрошення прийнято",
  password_changed: "Пароль змінено",
  password_reset: "Пароль відновлено",
  email_verified: "Пошту підтверджено",
  email_changed: "Пошту змінено",
  email_change_requested: "Запит на зміну пошти",
  mfa_enabled: "Двофакторний вхід увімкнено",
  mfa_disabled: "Двофакторний вхід вимкнено",
  recovery_code_used: "Використано резервний код",
  recovery_codes_renewed: "Резервні коди оновлено",
  session_closed: "Сеанс закрито",
  sessions_closed: "Сеанси закрито",
  data_exported: "Дані експортовано",
  deletion_scheduled: "Заплановано видалення акаунта",
  deletion_cancelled: "Видалення скасовано",
  role_changed: "Роль змінено",
  blocked: "Акаунт заблоковано",
  unblocked: "Акаунт розблоковано",
};
const alarming = ["login_failed", "mfa_failed", "confirm_failed", "mfa_disabled", "blocked", "deletion_scheduled"];
export const roleLabels: Record<string, string> = { reader: "Читач", author: "Автор", admin: "Редактор" };
export const device = (agent: string) => `${/Edg/.test(agent) ? "Edge" : /OPR/.test(agent) ? "Opera" : /Firefox/.test(agent) ? "Firefox" : /Chrome/.test(agent) ? "Chrome" : /Safari/.test(agent) ? "Safari" : "Браузер"}, ${/Windows/.test(agent) ? "Windows" : /Android/.test(agent) ? "Android" : /iPhone|iPad/.test(agent) ? "iOS" : /Mac/.test(agent) ? "macOS" : /Linux/.test(agent) ? "Linux" : "інша система"}`;

export function EventList({ items }: { items: SecurityEvent[] }) {
  return (
    <ul className="event-list">
      {items.map((item) => (
        <li key={item.id} className={alarming.includes(item.kind) ? "alarming" : undefined}>
          <b>{labels[item.kind] ?? item.kind}</b>
          <time dateTime={item.created_at}>{dateTime(item.created_at)}</time>
          <small>{[item.details, item.actor ? `виконав ${item.actor}` : item.by_staff ? "дія редакції" : "", item.user_agent && device(item.user_agent), item.ip].filter(Boolean).join(" · ")}</small>
        </li>
      ))}
    </ul>
  );
}
export function Avatar({ name, avatarKey, large = false }: { name: string; avatarKey: string | null; large?: boolean }) {
  const initials = name.split(/\s+/).slice(0, 2).map((word) => word[0] ?? "").join("").toUpperCase();
  return <span className={large ? "avatar large" : "avatar"} aria-hidden="true">{avatarKey ? <img src={assetPath(`/media/${avatarKey}-256.webp`)} alt="" /> : initials}</span>;
}

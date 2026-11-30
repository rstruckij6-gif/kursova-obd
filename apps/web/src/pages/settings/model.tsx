import type { ReactNode } from "react";

export interface Overview {
  created_at: string;
  password_changed_at: string;
  notifications: { new_device: boolean; replies: boolean };
  recovery_codes: number;
  pending_email: string | null;
}
export function Section({ title, text, children }: { title: string; text?: ReactNode; children: ReactNode }) {
  return <section className="account-section"><header><h2>{title}</h2>{text && <p>{text}</p>}</header><div>{children}</div></section>;
}

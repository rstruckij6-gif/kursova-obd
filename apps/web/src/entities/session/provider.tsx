import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { api, invalidateResources, subscribeAccessDenied } from "../../shared/api";

export interface User {
  id: number;
  email: string;
  display_name: string;
  role: "reader" | "author" | "admin";
  author_id: number | null;
  bio: string;
  avatar_key: string | null;
  email_verified: boolean;
  mfa_enabled: boolean;
  deletion_at: string | null;
}
interface SessionValue {
  user: User | null;
  loading: boolean;
  sign: (mode: "login" | "register", body: Record<string, string>) => Promise<string | null>;
  verify: (challenge: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}
const SessionContext = createContext<SessionValue | null>(null);
export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("SessionProvider відсутній");
  return value;
}
export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try {
      setUser((await api.get<{ user: User | null }>("/auth/session")).user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
    return subscribeAccessDenied(() => void refresh());
  }, [refresh]);
  const sign = useCallback(async (mode: "login" | "register", body: Record<string, string>) => {
    const result = await api.write<{ user: User } | { challenge: string }>(`/auth/${mode}`, "POST", body);
    if ("challenge" in result) return result.challenge;
    setUser(result.user);
    return null;
  }, []);
  const verify = useCallback(async (challenge: string, code: string) => {
    setUser((await api.write<{ user: User }>("/auth/login/mfa", "POST", { challenge, code })).user);
  }, []);
  const logout = useCallback(async () => {
    await api.write("/auth/logout", "POST", {});
    setUser(null);
    invalidateResources();
  }, []);
  const value = useMemo(() => ({ user, loading, sign, verify, logout, refresh }), [user, loading, sign, verify, logout, refresh]);
  return <SessionContext value={value}>{children}</SessionContext>;
}

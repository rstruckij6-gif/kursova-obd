import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { api, useResource } from "../../shared/api";
import { openPage } from "../../shared/lib";
import { useNotify } from "../../shared/ui";

interface ReaderState { bookmarks: number[]; authors: number[]; categories: number[] }
interface ReaderValue extends ReaderState {
  bookmark: (id: number) => void;
  follow: (kind: "author" | "category", id: number) => void;
}
const empty: ReaderState = { bookmarks: [], authors: [], categories: [] };
const ReaderContext = createContext<ReaderValue>({ ...empty, bookmark: () => undefined, follow: () => undefined });
export const useReader = () => useContext(ReaderContext);
export function ReaderProvider({ signedIn, children }: { signedIn: boolean; children: ReactNode }) {
  const notify = useNotify();
  const state = useResource<ReaderState>(signedIn ? "/me/state" : null).data ?? empty;
  const run = (path: string, body: Record<string, unknown>, message: string) => {
    if (!signedIn) {
      notify("Увійдіть, щоб зберігати й стежити");
      openPage("account");
      return;
    }
    api.write(path, "POST", body).then(() => notify(message), (error: unknown) => notify(error instanceof Error ? error.message : "Не вдалося виконати дію", true));
  };
  const bookmark = (id: number) => {
    const on = !state.bookmarks.includes(id);
    run("/me/bookmarks", { article_id: id, on }, on ? "Збережено в бібліотеці" : "Прибрано зі збереженого");
  };
  const follow = (kind: "author" | "category", id: number) => {
    const on = !(kind === "author" ? state.authors : state.categories).includes(id);
    run("/me/follows", { kind, id, on }, on ? "Нові матеріали з'являться у вашій стрічці" : "Більше не стежите");
  };
  return <ReaderContext value={{ ...state, bookmark, follow }}>{children}</ReaderContext>;
}

import { useReader } from "../../entities/reader";

export function BookmarkButton({ id }: { id: number }) {
  const { bookmarks, bookmark } = useReader();
  const on = bookmarks.includes(id);
  return <button className="button" aria-pressed={on} onClick={() => bookmark(id)}>{on ? "Збережено" : "Зберегти"}</button>;
}
export function FollowButton({ kind, id }: { kind: "author" | "category"; id: number }) {
  const { authors, categories, follow } = useReader();
  const on = (kind === "author" ? authors : categories).includes(id);
  return <button className="button" aria-pressed={on} onClick={() => follow(kind, id)}>{on ? "Ви стежите" : "Стежити"}</button>;
}

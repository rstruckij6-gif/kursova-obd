import { useDeferredValue, useEffect, useState } from "react";
import type { KeyboardEvent } from "react";
import type { ArticleCard, Page } from "../../entities/article";
import { useResource } from "../../shared/api";
import { openPage, plural } from "../../shared/lib";
import type { PageParams } from "../../shared/lib";
import { Modal } from "../../shared/ui";

export interface Command { label: string; view: string; params?: PageParams; hint?: string }
export function CommandPalette({ commands, onClose }: { commands: Command[]; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const search = useDeferredValue(query.trim());
  const articles = useResource<Page<ArticleCard>>(search ? `/articles?q=${encodeURIComponent(search)}` : null);
  const options: Command[] = [
    ...commands.filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase())),
    ...(articles.data?.items.slice(0, 6).map((item) => ({ label: item.title, view: "article", params: { slug: item.slug }, hint: item.category })) ?? []),
  ];
  const current = Math.min(active, Math.max(0, options.length - 1));
  useEffect(() => { document.getElementById(`palette-${current}`)?.scrollIntoView({ block: "nearest" }); }, [current]);
  const choose = (option: Command | undefined) => {
    if (!option) return;
    onClose();
    openPage(option.view, option.params);
  };
  const keys = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown") setActive((current + 1) % Math.max(1, options.length));
    else if (event.key === "ArrowUp") setActive((current - 1 + options.length) % Math.max(1, options.length));
    else if (event.key === "Enter") choose(options[current]);
    else return;
    event.preventDefault();
  };
  return (
    <Modal title="Пошук і швидкі дії" className="palette" onClose={onClose}>
      <input type="search" role="combobox" aria-expanded={options.length > 0} aria-autocomplete="list" aria-controls="palette-options" aria-activedescendant={options.length ? `palette-${current}` : undefined} aria-label="Пошук" placeholder="Стаття або розділ" maxLength={100} value={query} onKeyDown={keys} onChange={(event) => { setQuery(event.target.value); setActive(0); }} />
      <ul id="palette-options" role="listbox" aria-label="Результати">{options.map((option, index) => <li key={`${option.view}${option.label}`} id={`palette-${index}`} role="option" aria-selected={index === current} onPointerMove={() => setActive(index)} onClick={() => choose(option)}><span>{option.label}</span><small>{option.hint}</small></li>)}</ul>
      <p className="sr" role="status">{articles.loading && search ? "Пошук" : plural(options.length, "результат", "результати", "результатів")}</p>
      <p className="palette-help" aria-hidden="true"><kbd>↑</kbd><kbd>↓</kbd> вибір <kbd>Enter</kbd> відкрити <kbd>Esc</kbd> закрити</p>
      {!options.length && !articles.loading && <p className="notice">Нічого не знайдено. Спробуйте інше слово.</p>}
    </Modal>
  );
}

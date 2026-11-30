import { useEffect, useState } from "react";
import { Card } from "../../entities/article";
import type { ArticleCard, Page, Taxonomy } from "../../entities/article";
import { FollowButton } from "../../features/reading";
import { useResource } from "../../shared/api";
import { plural, replaceParams, useLocationParams } from "../../shared/lib";
import { Empty, Load, Pager } from "../../shared/ui";
import { Footer } from "../../widgets/footer";

export function FeedPage() {
  const params = useLocationParams();
  const value = (key: string) => params.get(key) ?? "";
  const filters = { q: value("q"), category: value("category"), tag: value("tag"), sort: value("sort"), page: value("page") };
  const [query, setQuery] = useState(filters.q);
  const taxonomy = useResource<Taxonomy>("/taxonomy");
  const search = new URLSearchParams(Object.entries(filters).filter(([, item]) => item)).toString();
  const resource = useResource<Page<ArticleCard>>(`/articles?${search}`);
  const change = (next: Partial<typeof filters>) => replaceParams("feed", { ...filters, page: "", ...next });
  useEffect(() => {
    if (query.trim() === filters.q) return;
    const timer = window.setTimeout(() => change({ q: query.trim() }), 300);
    return () => window.clearTimeout(timer);
  });
  const category = taxonomy.data?.categories.find((item) => item.slug === filters.category);
  const tag = taxonomy.data?.tags.find((item) => item.slug === filters.tag);
  return (
    <>
      <section className="page-head compact"><h1>{category?.name ?? (tag ? `#${tag.name}` : "Матеріали")}</h1><p>{category?.description ?? "Усі опубліковані статті. Шукайте за словом, тегом або рубрикою."}</p>{category && <div className="actions"><FollowButton kind="category" id={category.id} /></div>}</section>
      <div className="wrap feed">
        <div className="filters">
          <input type="search" aria-label="Пошук матеріалів" placeholder="Знайти матеріал" maxLength={100} value={query} onChange={(event) => setQuery(event.target.value)} />
          <select aria-label="Тег" value={filters.tag} onChange={(event) => change({ tag: event.target.value })}><option value="">Усі теги</option>{taxonomy.data?.tags.map((item) => <option key={item.id} value={item.slug}>{item.name} ({item.total})</option>)}</select>
          <select aria-label="Сортування" value={filters.sort} onChange={(event) => change({ sort: event.target.value })}><option value="">Спершу нові</option><option value="popular">Найпопулярніші</option><option value="short">Найкоротші</option><option value="oldest">Спершу давні</option></select>
        </div>
        <div className="tabs" role="group" aria-label="Рубрика"><button aria-pressed={!filters.category} onClick={() => change({ category: "" })}>Усі</button>{taxonomy.data?.categories.map((item) => <button key={item.id} aria-pressed={filters.category === item.slug} onClick={() => change({ category: item.slug })}>{item.name}</button>)}</div>
        <Load resource={resource} skeleton="cards">{(page) => <><p className="count" role="status">{plural(page.total, "матеріал", "матеріали", "матеріалів")}</p>{page.items.length ? <div className="grid">{page.items.map((article) => <Card key={article.id} article={article} />)}</div> : <Empty title="За цими умовами матеріалів немає"><button className="button" onClick={() => { setQuery(""); replaceParams("feed", {}); }}>Скинути фільтри</button></Empty>}<Pager page={page.page} pages={page.pages} onChange={(next) => { change({ page: String(next) }); window.scrollTo({ top: 0 }); }} /></>}</Load>
      </div>
      <Footer />
    </>
  );
}

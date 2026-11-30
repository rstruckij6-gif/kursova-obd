import { Card } from "../../entities/article";
import type { ArticleCard, Page, Taxonomy } from "../../entities/article";
import { useResource } from "../../shared/api";
import { FollowButton } from "../../features/reading";
import { plural, replaceParams, useLocationParams } from "../../shared/lib";
import { Empty, Load, PageLink, Pager } from "../../shared/ui";
import { Footer } from "../../widgets/footer";

export function AuthorsPage() {
  const resource = useResource<Taxonomy>("/taxonomy");
  return <><section className="page-head"><h1>Автори</h1><p>Люди, які перевіряють маршрут, перш ніж провести лінію.</p></section><Load resource={resource}>{(data) => <section className="rubrics people">{data.authors.filter((item) => item.is_active).map((item) => <PageLink key={item.id} view="author" params={{ slug: item.slug }}><strong>{item.full_name}</strong><span>{item.position}</span><b>{item.total}</b></PageLink>)}</section>}</Load><Footer /></>;
}
export function AuthorPage({ slug }: { slug: string }) {
  const page = useLocationParams().get("page") ?? "1";
  const taxonomy = useResource<Taxonomy>("/taxonomy");
  const articles = useResource<Page<ArticleCard>>(`/articles?author=${encodeURIComponent(slug)}&page=${encodeURIComponent(page)}`);
  return (
    <><Load resource={taxonomy}>{(data) => {
      const author = data.authors.find((item) => item.slug === slug);
      return author ? <section className="page-head"><h1>{author.full_name}</h1><p>{author.bio}</p><p className="muted">{author.position}. {plural(author.total, "матеріал", "матеріали", "матеріалів")}, {plural(author.views, "перегляд", "перегляди", "переглядів")}.</p><div className="actions"><FollowButton kind="author" id={author.id} /></div></section> : <Empty title="Автора не знайдено"><PageLink view="authors" className="button">До авторів</PageLink></Empty>;
    }}</Load>
    <div className="wrap feed"><Load resource={articles}>{(data) => <><div className="grid">{data.items.map((item) => <Card key={item.id} article={item} />)}</div><Pager page={data.page} pages={data.pages} onChange={(next) => replaceParams("author", { slug, page: next })} /></>}</Load></div><Footer /></>
  );
}

import { useEffect } from "react";
import { Card } from "../../entities/article";
import type { ArticleCard } from "../../entities/article";
import { BookmarkButton, FollowButton } from "../../features/reading";
import { Comments } from "../../features/comments";
import { api, useResource } from "../../shared/api";
import { longDate, plural } from "../../shared/lib";
import { Cover, headingsOf, Load, PageLink, Prose, Reveal, useNotify } from "../../shared/ui";
import { Footer } from "../../widgets/footer";

interface ArticleDetails extends ArticleCard { body: string; author_id: number; author_position: string; author_bio: string; tags: { name: string; slug: string }[]; related: ArticleCard[] }
const sent = new Map<string, Promise<unknown>>();

export function ArticlePage({ slug }: { slug: string }) {
  const resource = useResource<ArticleDetails>(`/articles/${encodeURIComponent(slug)}`);
  const loaded = resource.data?.slug;
  const notify = useNotify();
  useEffect(() => {
    if (!loaded || sent.has(loaded)) return;
    sent.set(loaded, api.write(`/articles/${loaded}/view`, "POST", {}).catch(() => sent.delete(loaded)));
  }, [loaded]);
  useEffect(() => { if (resource.data) document.title = `${resource.data.title} | Контур`; }, [resource.data]);
  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      notify("Посилання скопійовано");
    } catch {
      notify("Не вдалося скопіювати посилання", true);
    }
  };
  return (
    <Load resource={resource}>{(article) => <>
      <div className="progress" aria-hidden="true" />
      <article className="story">
        <header className="story-head"><Cover seed={article.cover_seed} photo={article.cover} alt={article.cover_alt} sizes="100vw" eager /><div><PageLink view="feed" params={{ category: article.category_slug }} className="chip">{article.category}</PageLink><h1><Reveal text={article.title} /></h1><p>{article.lead}</p>{article.cover_credit && <small>Фото: <a href={article.cover_source ?? undefined} target="_blank" rel="noopener noreferrer">{article.cover_credit}, Unsplash</a></small>}</div></header>
        <div className="story-grid">
          <aside>
            <PageLink view="author" params={{ slug: article.author_slug }}><b>{article.author}</b><span>{article.author_position}</span></PageLink>
            <p>{longDate(article.published_at)}<br />{plural(article.reading_minutes, "хвилина", "хвилини", "хвилин")} читання<br />{plural(article.views_count, "перегляд", "перегляди", "переглядів")}</p>
            <nav aria-label="Зміст">{headingsOf(article.body).map((item) => <a key={item.id} href={`#${item.id}`}>{item.title}</a>)}</nav>
            <div className="actions"><BookmarkButton id={article.id} /><button className="button" onClick={() => void share()}>Скопіювати посилання</button></div>
          </aside>
          <div className="story-main"><Prose body={article.body} /><div className="tags">{article.tags.map((tag) => <PageLink key={tag.slug} view="feed" params={{ tag: tag.slug }}>#{tag.name}</PageLink>)}</div><section className="author-note"><h2>{article.author}</h2><p>{article.author_bio}</p><div className="actions"><FollowButton kind="author" id={article.author_id} /></div></section><Comments slug={article.slug} /></div>
        </div>
      </article>
      <section className="wrap related"><header className="section-head"><h2>Читати далі</h2></header><div className="grid">{article.related.map((item) => <Card key={item.id} article={item} />)}</div></section>
      <Footer />
    </>}</Load>
  );
}

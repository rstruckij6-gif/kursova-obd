import { plural, shortDate } from "../../shared/lib";
import { Cover, PageLink } from "../../shared/ui";
import type { ArticleCard } from "./model";

export function Headline({ article, thumb = false }: { article: ArticleCard; thumb?: boolean }) {
  return (
    <article className={thumb ? "headline with-thumb" : "headline"}>
      {thumb && <PageLink view="article" params={{ slug: article.slug }} tabIndex={-1} aria-hidden="true"><Cover seed={article.cover_seed} photo={article.cover} sizes="140px" /></PageLink>}
      <div><span className="chip">{article.category}</span><h3><PageLink view="article" params={{ slug: article.slug }}>{article.title}</PageLink></h3><small>{article.author}, {shortDate(article.published_at)}{article.comments_count > 0 && `, ${plural(article.comments_count, "коментар", "коментарі", "коментарів")}`}</small></div>
    </article>
  );
}
export function Card({ article, size = "normal" }: { article: ArticleCard; size?: "normal" | "wide" | "row" }) {
  return (
    <article className={`card card-${size}`}>
      <PageLink view="article" params={{ slug: article.slug }} className="card-cover" tabIndex={-1} aria-hidden="true"><Cover seed={article.cover_seed} photo={article.cover} alt={article.cover_alt} sizes={size === "wide" ? "(max-width: 1000px) 100vw, 60vw" : undefined} /></PageLink>
      <div className="card-text">
        <PageLink view="feed" params={{ category: article.category_slug }} className="chip">{article.category}</PageLink>
        <h3><PageLink view="article" params={{ slug: article.slug }}>{article.title}</PageLink></h3>
        <p>{article.lead}</p>
        <footer><PageLink view="author" params={{ slug: article.author_slug }}>{article.author}</PageLink><span>{shortDate(article.published_at)}</span><span>{plural(article.reading_minutes, "хвилина", "хвилини", "хвилин")}</span>{article.comments_count > 0 && <span>{plural(article.comments_count, "коментар", "коментарі", "коментарів")}</span>}</footer>
      </div>
    </article>
  );
}

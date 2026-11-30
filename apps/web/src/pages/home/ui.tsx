import { useState } from "react";
import type { CSSProperties } from "react";
import type { ArticleCard, Category, Page } from "../../entities/article";
import { Newsletter } from "../../features/newsletter";
import { useResource } from "../../shared/api";
import { plural, shortDate } from "../../shared/lib";
import { Cover, Load, PageLink } from "../../shared/ui";
import { Footer } from "../../widgets/footer";
import "./home.css";

interface HomeData { categories: Category[] }
const longest = 12;
const subjects: Record<string, string> = { misto: "місто", tekhnolohii: "технології", kultura: "культуру", nauka: "науку", ekonomika: "економіку" };

function compose(pool: ArticleCard[], minutes: number, turn: number) {
  const result: ArticleCard[] = [];
  let left = minutes;
  for (let index = 0; index < pool.length; index += 1) {
    const article = pool[(index + turn) % pool.length];
    if (!article || article.reading_minutes > left) continue;
    result.push(article);
    left -= article.reading_minutes;
  }
  return result;
}
function Shelf({ articles, categories }: { articles: ArticleCard[]; categories: Category[] }) {
  const [minutes, setMinutes] = useState(8);
  const [topic, setTopic] = useState("");
  const [turn, setTurn] = useState(0);
  const pool = topic ? articles.filter((item) => item.category_slug === topic) : articles;
  const stories = compose(pool, minutes, turn);
  const total = stories.reduce((sum, item) => sum + item.reading_minutes, 0);
  const first = stories[0];
  const choose = (value: string) => {
    setTopic(value);
    setTurn(0);
  };
  return (
    <section className="shelf" style={{ "--part": minutes / longest } as CSSProperties}>
      <div className="shelf-say">
        <h1>Маю <output htmlFor="shelf-time">{plural(minutes, "хвилину", "хвилини", "хвилин")}</output>, хочу зрозуміти <select aria-label="Тема" value={topic} onChange={(event) => choose(event.target.value)}><option value="">усе потроху</option>{categories.filter((item) => item.total > 0).map((item) => <option key={item.id} value={item.slug}>{subjects[item.slug] ?? item.name.toLowerCase()}</option>)}</select></h1>
        <div className="shelf-answer">
          <p role="status">{first ? <>Ось {plural(stories.length, "історія", "історії", "історій")}. Прочитаєте за {plural(total, "хвилину", "хвилини", "хвилин")}, безкоштовно й без реєстрації.</> : "За цей час нічого не встигнути. Додайте хвилину."}</p>
          <div className="actions">{first && <PageLink view="article" params={{ slug: first.slug }} className="button shelf-go">Читати першу</PageLink>}{pool.length > stories.length && first && <button className="button shelf-mix" onClick={() => setTurn(turn + stories.length)}>Інші історії</button>}</div>
        </div>
      </div>
      <div className="shelf-board">
        <ol className="shelf-books">{stories.map((article) => (
          <li key={article.id} style={{ "--minutes": article.reading_minutes } as CSSProperties}>
            <PageLink view="article" params={{ slug: article.slug }}>
              <Cover seed={article.cover_seed} photo={article.cover} sizes="(max-width: 820px) 100vw, 40vw" />
              <span className="book-spine"><strong>{article.title}</strong><small>{article.reading_minutes} хв</small></span>
              <span className="book-face"><strong>{article.title}</strong><span>{article.lead}</span></span>
            </PageLink>
          </li>
        ))}</ol>
        <p className="shelf-empty" aria-hidden="true">Потягніть край: більше часу, більше історій</p>
      </div>
      <div className="shelf-rule">
        <div aria-hidden="true">{Array.from({ length: longest }, (_, index) => <i key={index}>{index + 1}</i>)}</div>
        <input id="shelf-time" type="range" min={0} max={longest} value={minutes} aria-label="Скільки у вас хвилин" aria-valuetext={plural(minutes, "хвилина", "хвилини", "хвилин")} onChange={(event) => setMinutes(Math.max(1, Number(event.target.value)))} />
      </div>
    </section>
  );
}
function Contents({ articles, categories }: { articles: ArticleCard[]; categories: Category[] }) {
  const [shown, setShown] = useState<ArticleCard | null>(null);
  const picture = shown ?? articles[0];
  return (
    <section className="contents" aria-labelledby="contents-title">
      <header><h2 id="contents-title">Зміст</h2><PageLink view="feed" className="underlined">Пошук і весь архів</PageLink></header>
      <div className="contents-body">
        <div>{categories.map((category) => {
          const rows = articles.filter((item) => item.category_slug === category.slug);
          return rows.length > 0 && <section key={category.id}><h3><PageLink view="feed" params={{ category: category.slug }}>{category.name}</PageLink></h3><ul>{rows.map((article) => <li key={article.id}><PageLink view="article" params={{ slug: article.slug }} onPointerEnter={() => setShown(article)} onFocus={() => setShown(article)}><span>{article.title}</span><i aria-hidden="true" /><small>{shortDate(article.published_at)}</small><b>{article.reading_minutes} хв</b></PageLink></li>)}</ul></section>;
        })}</div>
        {picture && <aside aria-hidden="true"><Cover key={picture.id} seed={picture.cover_seed} photo={picture.cover} sizes="32vw" /><p>{picture.lead}</p></aside>}
      </div>
    </section>
  );
}
export function HomePage() {
  const home = useResource<HomeData>("/home");
  const first = useResource<Page<ArticleCard>>("/articles");
  const more = (first.data?.pages ?? 1) > 1, most = (first.data?.pages ?? 1) > 2;
  const second = useResource<Page<ArticleCard>>(more ? "/articles?page=2" : null);
  const third = useResource<Page<ArticleCard>>(most ? "/articles?page=3" : null);
  return (
    <Load resource={home}>{(data) => <Load resource={first}>{(page) => {
      const articles = [...page.items, ...(second.data?.items ?? []), ...(third.data?.items ?? [])];
      return <><Shelf articles={articles} categories={data.categories} /><Contents articles={articles} categories={data.categories} /><Newsletter /><Footer /></>;
    }}</Load>}</Load>
  );
}

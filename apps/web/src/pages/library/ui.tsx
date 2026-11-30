import { useState } from "react";
import { Card } from "../../entities/article";
import type { ArticleCard, Taxonomy } from "../../entities/article";
import { useReader } from "../../entities/reader";
import { useSession } from "../../entities/session";
import { api, useResource } from "../../shared/api";
import { Empty, Load, PageLink, useSubmit } from "../../shared/ui";
import { Footer } from "../../widgets/footer";

interface Recommended extends ArticleCard { reason: string }
interface Library { saved: ArticleCard[]; history: ArticleCard[]; feed: ArticleCard[]; recommended: Recommended[] }
const tabs = { feed: "Для вас", saved: "Збережене", history: "Історія" };
type Tab = keyof typeof tabs;
const hints: Record<Exclude<Tab, "feed">, string> = { saved: "Ви ще нічого не зберегли", history: "Тут з'являться прочитані матеріали" };

function Topics() {
  const taxonomy = useResource<Taxonomy>("/taxonomy");
  const { categories, follow } = useReader();
  if (!taxonomy.data) return null;
  return (
    <section className="topics" aria-labelledby="topics-title">
      <div><h2 id="topics-title">Ваші рубрики</h2><p className="muted">Оберіть, за чим стежити. Решту підкажуть прочитане, збережене й ваші коментарі.</p></div>
      <div className="tag-picker">{taxonomy.data.categories.map((item) => <button key={item.id} aria-pressed={categories.includes(item.id)} onClick={() => follow("category", item.id)}>{item.name}</button>)}</div>
    </section>
  );
}
function ForYou({ data }: { data: Library }) {
  return (
    <>
      <Topics />
      {data.feed.length > 0 && <section className="for-you"><h2>Нове у ваших підписках</h2><div className="grid">{data.feed.map((article) => <Card key={article.id} article={article} />)}</div></section>}
      {data.recommended.length > 0 && <section className="for-you"><h2>Радимо прочитати</h2><div className="grid">{data.recommended.map((article) => <div key={article.id} className="recommended"><p>{article.reason}</p><Card article={article} /></div>)}</div></section>}
      {!data.feed.length && !data.recommended.length && <Empty title="Ви прочитали все. Нові матеріали з'являться тут"><PageLink view="feed" className="button primary">До матеріалів</PageLink></Empty>}
    </>
  );
}
export function LibraryPage() {
  const { user } = useSession();
  const [tab, setTab] = useState<Tab>("feed");
  const resource = useResource<Library>("/me/library");
  const form = useSubmit();
  return (
    <>
      <section className="page-head compact"><h1>{user?.display_name}</h1><p>{user?.bio || user?.email}</p></section>
      <div className="wrap feed">
        <div className="tabs" role="group" aria-label="Розділи бібліотеки">{(Object.keys(tabs) as Tab[]).map((value) => <button key={value} aria-pressed={tab === value} onClick={() => setTab(value)}>{tabs[value]}</button>)}</div>
        <Load resource={resource}>{(data) => tab === "feed" ? <ForYou data={data} /> : data[tab].length ? <>{tab === "history" && <button className="text-button" disabled={form.busy} onClick={() => void form.run(async () => { await api.write("/me/history", "DELETE", {}); })}>Очистити історію</button>}<div className="grid">{data[tab].map((article) => <Card key={article.id} article={article} />)}</div></> : <Empty title={hints[tab]}><PageLink view="feed" className="button primary">До матеріалів</PageLink></Empty>}</Load>
      </div>
      <Footer />
    </>
  );
}

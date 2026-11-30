import type { Category } from "../../entities/article";
import { useResource } from "../../shared/api";
import { PageLink } from "../../shared/ui";

export function Footer() {
  const taxonomy = useResource<{ categories: Category[] }>("/taxonomy");
  return (
    <footer className="site-footer">
      <div><p>Медіа про простір, рішення та людей, які їх ухвалюють.</p><nav aria-label="Рубрики">{taxonomy.data?.categories.map((item) => <PageLink key={item.id} view="feed" params={{ category: item.slug }}>{item.name}</PageLink>)}</nav><nav aria-label="Про сайт"><PageLink view="about">Про редакцію</PageLink><PageLink view="rules">Правила спільноти</PageLink><PageLink view="privacy">Конфіденційність</PageLink><a href="/rss.xml">RSS</a></nav><small>Курсовий проєкт з організації баз даних. Усі матеріали та імена навчальні.</small></div>
      <p className="wordmark" aria-hidden="true">Контур</p>
    </footer>
  );
}

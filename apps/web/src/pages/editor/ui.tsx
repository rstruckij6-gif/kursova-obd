import type { Taxonomy } from "../../entities/article";
import { ArticleEditor } from "../../features/article-editor";
import type { EditableArticle } from "../../features/article-editor";
import { useResource } from "../../shared/api";
import { Load } from "../../shared/ui";

export function EditorPage({ id }: { id: number | null }) {
  const taxonomy = useResource<Taxonomy>("/taxonomy");
  const article = useResource<EditableArticle>(id ? `/manage/articles/${id}` : null);
  return <Load resource={taxonomy}>{(data) => id ? <Load resource={article}>{(item) => <ArticleEditor key={item.id} article={item} taxonomy={data} />}</Load> : <ArticleEditor key="new" taxonomy={data} />}</Load>;
}

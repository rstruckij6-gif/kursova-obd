import { Component, lazy, Suspense, useEffect } from "react";
import type { ReactNode } from "react";
import { ReaderProvider } from "../entities/reader";
import { SessionProvider, useSession } from "../entities/session";
import { AccountPage, InvitePage, ResetPage, VerifyPage } from "../pages/account";
import { ArticlePage } from "../pages/article";
import { AuthorPage, AuthorsPage } from "../pages/author";
import { FeedPage } from "../pages/feed";
import { InfoPage } from "../pages/info";
import { NewsletterPage } from "../pages/newsletter";
import { HomePage } from "../pages/home";
import { useLocationParams } from "../shared/lib";
import { Empty, Notifications, PageLink } from "../shared/ui";
import { manageLinks, Shell } from "../widgets/shell";

const AnalyticsPage = lazy(async () => ({ default: (await import("../pages/analytics")).AnalyticsPage }));
const ArticlesPage = lazy(async () => ({ default: (await import("../pages/articles")).ArticlesPage }));
const AuditPage = lazy(async () => ({ default: (await import("../pages/users")).AuditPage }));
const CalendarPage = lazy(async () => ({ default: (await import("../pages/calendar")).CalendarPage }));
const EditorPage = lazy(async () => ({ default: (await import("../pages/editor")).EditorPage }));
const LabsPage = lazy(async () => ({ default: (await import("../pages/labs")).LabsPage }));
const LibraryPage = lazy(async () => ({ default: (await import("../pages/library")).LibraryPage }));
const ModerationPage = lazy(async () => ({ default: (await import("../pages/moderation")).ModerationPage }));
const OverviewPage = lazy(async () => ({ default: (await import("../pages/overview")).OverviewPage }));
const SettingsPage = lazy(async () => ({ default: (await import("../pages/settings")).SettingsPage }));
const TaxonomyPage = lazy(async () => ({ default: (await import("../pages/taxonomy")).TaxonomyPage }));
const UsersPage = lazy(async () => ({ default: (await import("../pages/users")).UsersPage }));
const titles: Record<string, string> = { home: "Медіа про зміни", feed: "Матеріали", article: "Стаття", author: "Автор", authors: "Автори", account: "Акаунт", editor: "Редактор", me: "Бібліотека", about: "Про редакцію", rules: "Правила спільноти", privacy: "Конфіденційність", settings: "Налаштування акаунта", verify: "Підтвердження пошти", invite: "Запрошення", reset: "Новий пароль", newsletter: "Підписка", ...Object.fromEntries(manageLinks.map((item) => [item.view, item.label])) };

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <Empty title="Не вдалося показати сторінку"><button className="button" onClick={() => window.location.reload()}>Оновити сторінку</button></Empty> : this.props.children;
  }
}
function Content() {
  const params = useLocationParams();
  const { user, loading } = useSession();
  const view = params.get("view") ?? "home", slug = params.get("slug") ?? "", rawId = Number(params.get("id"));
  const id = Number.isSafeInteger(rawId) && rawId > 0 ? rawId : null;
  const link = manageLinks.find((item) => item.view === view);
  const managing = Boolean(link) || view === "editor";
  const allowed = !managing || (user && (user.role === "admin" || (user.role === "author" && !link?.admin)));
  useEffect(() => { document.title = `${titles[view] ?? "Сторінку не знайдено"} | Контур`; }, [view]);
  const page = () => {
    if ((view === "me" || view === "settings") && !user) return loading ? <div className="loading" role="status"><span>Перевірка входу</span></div> : <AccountPage stay reason={view === "me" ? "Увійдіть, щоб відкрити бібліотеку." : "Увійдіть, щоб змінити налаштування."} />;
    if (managing && loading) return <div className="loading" role="status"><span>Перевірка входу</span></div>;
    if (managing && !user) return <AccountPage stay reason="Розділ керування доступний авторам і редакторам." />;
    if (!allowed) return <Empty title="Цей розділ доступний лише редакції"><PageLink view="home" className="button">На головну</PageLink></Empty>;
    switch (view) {
      case "home": return <HomePage />;
      case "feed": return <FeedPage />;
      case "article": return <ArticlePage slug={slug} />;
      case "author": return <AuthorPage slug={slug} />;
      case "authors": return <AuthorsPage />;
      case "account": return <AccountPage next={params.get("next")} />;
      case "me": return <LibraryPage />;
      case "settings": return <SettingsPage section={slug} />;
      case "verify": return <VerifyPage />;
      case "invite": return <InvitePage />;
      case "about": case "rules": case "privacy": return <InfoPage view={view} />;
      case "reset": return <ResetPage />;
      case "newsletter": return <NewsletterPage />;
      case "users": return <UsersPage />;
      case "audit": return <AuditPage />;
      case "overview": return <OverviewPage />;
      case "articles": return <ArticlesPage />;
      case "editor": return <EditorPage id={id} />;
      case "calendar": return <CalendarPage />;
      case "moderation": return <ModerationPage />;
      case "taxonomy": return <TaxonomyPage />;
      case "analytics": return <AnalyticsPage />;
      case "labs": return <LabsPage />;
      default: return <Empty title="Сторінку не знайдено"><PageLink view="home" className="button">На головну</PageLink></Empty>;
    }
  };
  return <><p className="sr" role="status">{titles[view] ?? "Сторінку не знайдено"}</p><Shell view={view} managing={managing && Boolean(allowed)}><Boundary key={`${view}${slug}${id ?? ""}`}><Suspense fallback={<div className="loading" role="status"><span>Завантаження</span></div>}>{page()}</Suspense></Boundary></Shell></>;
}
function SignedContent() {
  const { user } = useSession();
  return <ReaderProvider signedIn={Boolean(user)}><Content /></ReaderProvider>;
}
export function App() {
  return <Notifications><SessionProvider><SignedContent /></SessionProvider></Notifications>;
}

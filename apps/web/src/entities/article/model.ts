export interface ArticleCard {
  id: number;
  slug: string;
  title: string;
  lead: string;
  published_at: string;
  reading_minutes: number;
  views_count: number;
  cover_seed: number;
  cover: string | null;
  cover_alt: string | null;
  cover_credit: string | null;
  cover_source: string | null;
  comments_count: number;
  is_featured: boolean;
  category: string;
  category_slug: string;
  hue: number;
  author: string;
  author_slug: string;
}
export interface PopularArticle extends ArticleCard {
  week_views: number;
}
export interface Category { id: number; name: string; slug: string; description: string; hue: number; total: number }
export interface Tag { id: number; name: string; slug: string; total: number }
export interface Author { id: number; full_name: string; slug: string; position: string; bio: string; is_active: boolean; total: number; views: number }
export interface Brief { id: number; title: string; body: string; published_at: string }
export interface Media { id: number; key: string; alt: string; credit: string }
export interface Taxonomy { categories: Category[]; tags: Tag[]; authors: Author[]; briefs: Brief[] }
export interface Page<T> { items: T[]; total: number; page: number; pages: number; size: number }
export interface StatusChange { id: number; old_status: string | null; new_status: string; changed_at: string; display_name: string | null }

import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type { Article } from "@/types/database";

export function slugifyArticleTitle(title: string): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 64);
  return base || "race-story";
}

export function getArticleExcerpt(body: string, maxLength = 140): string {
  const compact = body.replace(/\s+/g, " ").trim();
  if (compact.length <= maxLength) return compact;
  return `${compact.slice(0, maxLength - 1).trimEnd()}…`;
}

export function formatArticleDate(iso: string | null | undefined): string {
  if (!iso) return "Draft";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "Recently";
  return parsed.toLocaleDateString("en-PH", {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

export async function fetchPublishedArticles(limit?: number): Promise<Article[]> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return [];

  let query = supabase
    .from("articles")
    .select("*")
    .eq("status", "published")
    .order("published_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });

  if (typeof limit === "number" && limit > 0) {
    query = query.limit(limit);
  }

  const { data, error } = await query;
  if (error || !data) return [];
  return data as Article[];
}

export async function fetchAllArticlesAdmin(): Promise<{
  articles: Article[];
  needsMigration: boolean;
  error: string | null;
}> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) {
    return { articles: [], needsMigration: false, error: null };
  }

  const { data, error } = await supabase
    .from("articles")
    .select("*")
    .order("updated_at", { ascending: false });

  if (error) {
    const missingTable =
      error.code === "42P01" ||
      error.message.toLowerCase().includes("articles") &&
        error.message.toLowerCase().includes("does not exist");
    return {
      articles: [],
      needsMigration: missingTable,
      error: error.message
    };
  }

  return {
    articles: (data as Article[] | null) ?? [],
    needsMigration: false,
    error: null
  };
}

export async function fetchPublishedArticleBySlug(slug: string): Promise<Article | null> {
  const cleanSlug = slug.trim();
  if (!cleanSlug) return null;
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("articles")
    .select("*")
    .eq("slug", cleanSlug)
    .eq("status", "published")
    .maybeSingle();

  if (error || !data) return null;
  return data as Article;
}

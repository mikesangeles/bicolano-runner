import React from "react";
import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import { ArticleDetailClient } from "@/components/ArticleDetailClient";
import { getArticleExcerpt } from "@/lib/articles";
import type { Article } from "@/types/database";

export const dynamic = "force-dynamic";

async function loadArticleServer(slug: string): Promise<Article | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;

  try {
    const supabase = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data, error } = await supabase
      .from("articles")
      .select("*")
      .eq("slug", slug)
      .eq("status", "published")
      .maybeSingle();
    if (error || !data) return null;
    return data as Article;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await loadArticleServer(decodeURIComponent(slug));
  if (!article) {
    return {
      title: "Race Story | Team Bicolano Runner"
    };
  }

  const description = getArticleExcerpt(article.body, 155);
  return {
    title: `${article.title} | Team Bicolano Runner`,
    description,
    openGraph: {
      title: article.title,
      description,
      type: "article",
      images: article.cover_image_url ? [{ url: article.cover_image_url }] : undefined
    },
    twitter: {
      card: article.cover_image_url ? "summary_large_image" : "summary",
      title: article.title,
      description,
      images: article.cover_image_url ? [article.cover_image_url] : undefined
    }
  };
}

export default async function ArticleDetailPage({
  params
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const decodedSlug = decodeURIComponent(slug);
  const initialArticle = await loadArticleServer(decodedSlug);

  return <ArticleDetailClient slug={decodedSlug} initialArticle={initialArticle} />;
}

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  fetchPublishedArticles,
  formatArticleDate,
  getArticleExcerpt
} from "@/lib/articles";
import type { Article } from "@/types/database";

export function LatestArticlesStrip() {
  const { isLiveSupabase } = useApp();
  const [articles, setArticles] = useState<Article[]>([]);

  useEffect(() => {
    if (!isLiveSupabase) return;
    let cancelled = false;
    void fetchPublishedArticles(3).then((rows) => {
      if (!cancelled) {
        setArticles(rows);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isLiveSupabase]);

  // Auto-hide completely until at least 1 article is published
  if (!articles.length) return null;

  return (
    <section className="rounded-2xl border p-4 sm:p-5 space-y-3 br-surface-flat">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="w-4 h-4 shrink-0" style={{ color: "var(--br-orange)" }} />
          <h2 className="text-sm sm:text-base font-extrabold truncate">Latest Race Stories</h2>
        </div>
        <Link
          href="/articles"
          className="inline-flex items-center gap-1 text-xs font-bold shrink-0 hover:underline"
          style={{ color: "var(--br-orange)" }}
        >
          <span>View all</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {articles.map((article) => (
          <Link
            key={article.id}
            href={`/articles/${encodeURIComponent(article.slug)}`}
            className="rounded-xl border overflow-hidden flex flex-col hover:opacity-95 transition-opacity"
            style={{
              backgroundColor: "var(--br-surface-2)",
              borderColor: "var(--br-border)"
            }}
          >
            {article.cover_image_url && (
              <div className="aspect-[16/9] w-full bg-black overflow-hidden">
                <img
                  src={article.cover_image_url}
                  alt={article.title}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            <div className="p-3 space-y-1 flex-1 flex flex-col">
              <div className="text-[11px] font-semibold br-muted">
                {formatArticleDate(article.published_at ?? article.created_at)}
              </div>
              <div className="text-sm font-bold leading-snug line-clamp-2">{article.title}</div>
              <p className="text-xs br-muted line-clamp-2 flex-1">
                {getArticleExcerpt(article.body, 110)}
              </p>
              <div
                className="pt-1 text-xs font-bold inline-flex items-center gap-1"
                style={{ color: "var(--br-orange)" }}
              >
                <span>Read story</span>
                <ArrowRight className="w-3 h-3" />
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

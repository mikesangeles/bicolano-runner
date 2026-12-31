"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen } from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  fetchPublishedArticles,
  formatArticleDate,
  getArticleExcerpt
} from "@/lib/articles";
import type { Article } from "@/types/database";

export default function ArticlesPage() {
  const { isLiveSupabase } = useApp();
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState<boolean>(isLiveSupabase);

  useEffect(() => {
    if (!isLiveSupabase) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    void fetchPublishedArticles()
      .then((rows) => {
        if (!cancelled) setArticles(rows);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isLiveSupabase]);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold hover:underline"
            style={{ color: "var(--br-muted)" }}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Race Photos</span>
          </Link>
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5" style={{ color: "var(--br-orange)" }} />
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              Race Stories &amp; Updates
            </h1>
          </div>
          <p className="text-sm br-muted">
            Post-race recaps, event highlights, and community stories from Team Bicolano Runner.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border p-8 text-center text-sm br-muted br-surface-flat">
          Loading stories...
        </div>
      ) : articles.length === 0 ? (
        <div className="rounded-2xl border p-8 text-center space-y-2 br-surface-flat">
          <div className="text-sm font-bold">No race stories published yet</div>
          <p className="text-sm br-muted">
            Check back soon for post-race recaps and upcoming event stories from Team Bicolano
            Runner.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {articles.map((article) => (
            <Link
              key={article.id}
              href={`/articles/${encodeURIComponent(article.slug)}`}
              className="rounded-2xl border overflow-hidden flex flex-col br-surface-flat hover:opacity-95 transition-opacity"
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
              <div className="p-4 space-y-2 flex-1 flex flex-col">
                <div className="text-xs font-semibold br-muted">
                  {formatArticleDate(article.published_at ?? article.created_at)}
                  {article.author_name ? ` · ${article.author_name}` : ""}
                </div>
                <h2 className="text-base font-extrabold leading-snug">{article.title}</h2>
                <p className="text-sm br-muted flex-1 line-clamp-3">
                  {getArticleExcerpt(article.body, 160)}
                </p>
                <div
                  className="pt-2 text-xs font-bold inline-flex items-center gap-1"
                  style={{ color: "var(--br-orange)" }}
                >
                  <span>Read full story</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

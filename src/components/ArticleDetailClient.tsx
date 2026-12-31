"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Share2, Calendar, User } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { fetchPublishedArticleBySlug, formatArticleDate } from "@/lib/articles";
import type { Article } from "@/types/database";

export function ArticleDetailClient({
  slug,
  initialArticle
}: {
  slug: string;
  initialArticle: Article | null;
}) {
  const { showToast, isLiveSupabase } = useApp();
  const [article, setArticle] = useState<Article | null>(initialArticle);
  const [loading, setLoading] = useState<boolean>(!initialArticle && isLiveSupabase);

  useEffect(() => {
    if (initialArticle || !isLiveSupabase) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    void fetchPublishedArticleBySlug(slug)
      .then((row) => {
        if (!cancelled) setArticle(row);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, initialArticle, isLiveSupabase]);

  function handleShare() {
    if (typeof window === "undefined") return;
    const url = window.location.href;
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(url);
      showToast("Story link copied! Share it on Facebook or Messenger.");
    }
  }

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto rounded-2xl border p-8 text-center text-sm br-muted br-surface-flat">
        Loading story...
      </div>
    );
  }

  if (!article) {
    return (
      <div className="max-w-3xl mx-auto rounded-2xl border p-8 text-center space-y-3 br-surface-flat">
        <div className="text-base font-bold">Story not found</div>
        <p className="text-sm br-muted">
          This article may have been moved back to draft or removed.
        </p>
        <Link
          href="/articles"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-bold br-btn-primary"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Race Stories</span>
        </Link>
      </div>
    );
  }

  const paragraphs = article.body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <article className="max-w-3xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/articles"
          className="inline-flex items-center gap-1.5 text-sm font-semibold hover:underline"
          style={{ color: "var(--br-muted)" }}
        >
          <ArrowLeft className="w-4 h-4" />
          <span>All Race Stories</span>
        </Link>
        <button
          type="button"
          onClick={handleShare}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold"
          style={{
            backgroundColor: "var(--br-surface-2)",
            borderColor: "var(--br-border)",
            color: "var(--br-text)"
          }}
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>Share Link</span>
        </button>
      </div>

      <div className="rounded-2xl border overflow-hidden br-surface-flat">
        {article.cover_image_url && (
          <div className="w-full max-h-[460px] bg-black overflow-hidden">
            <img
              src={article.cover_image_url}
              alt={article.title}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <div className="p-6 sm:p-8 space-y-5">
          <div className="space-y-2.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
              {article.title}
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm br-muted">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                <span>{formatArticleDate(article.published_at ?? article.created_at)}</span>
              </span>
              {article.author_name && (
                <span className="inline-flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" />
                  <span>{article.author_name}</span>
                </span>
              )}
            </div>
          </div>

          <div
            className="space-y-4 text-sm sm:text-base leading-relaxed whitespace-pre-line"
            style={{ color: "var(--br-text)" }}
          >
            {paragraphs.map((para, idx) => (
              <p key={idx}>{para}</p>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}

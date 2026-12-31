"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { uploadFileToBucket } from "@/lib/data";
import {
  fetchAllArticlesAdmin,
  formatArticleDate,
  slugifyArticleTitle
} from "@/lib/articles";
import { generateWatermarkedBlob } from "@/lib/image-tools";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type { Article, ArticleStatus, Photographer } from "@/types/database";

export function ArticlesTab({ currentCrew }: { currentCrew: Photographer }) {
  const { isLiveSupabase, showToast } = useApp();

  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState<boolean>(isLiveSupabase);
  const [needsMigration, setNeedsMigration] = useState<boolean>(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState<string>("");
  const [authorName, setAuthorName] = useState<string>(currentCrew.name || "Team Bicolano Runner");
  const [body, setBody] = useState<string>("");
  const [status, setStatus] = useState<ArticleStatus>("published");
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [existingCoverUrl, setExistingCoverUrl] = useState<string | null>(null);
  const [removeCover, setRemoveCover] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isLiveSupabase) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    void fetchAllArticlesAdmin()
      .then((res) => {
        if (cancelled) return;
        setArticles(res.articles);
        setNeedsMigration(res.needsMigration);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isLiveSupabase]);

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setAuthorName(currentCrew.name || "Team Bicolano Runner");
    setBody("");
    setStatus("published");
    setCoverFile(null);
    setExistingCoverUrl(null);
    setRemoveCover(false);
  }

  function startEdit(article: Article) {
    setEditingId(article.id);
    setTitle(article.title);
    setAuthorName(article.author_name || currentCrew.name);
    setBody(article.body);
    setStatus(article.status);
    setCoverFile(null);
    setExistingCoverUrl(article.cover_image_url);
    setRemoveCover(false);
  }

  async function deleteCoverBestEffort(url: string | null | undefined) {
    if (!url || !isLiveSupabase) return;
    try {
      const supabase = createBrowserSupabaseClient();
      const accessToken = supabase
        ? (await supabase.auth.getSession()).data.session?.access_token
        : null;
      if (!accessToken) return;
      await fetch("/api/storage/delete", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`
        },
        body: JSON.stringify({ previewUrl: url, originalPath: null })
      });
    } catch {
      // Best-effort cover image cleanup
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !body.trim() || saving) return;
    setSaving(true);

    try {
      const supabase = createBrowserSupabaseClient();
      if (!supabase || !isLiveSupabase) {
        throw new Error("Connect to live Supabase to publish race stories.");
      }

      const existing = editingId ? articles.find((a) => a.id === editingId) ?? null : null;
      let nextCoverUrl: string | null = removeCover ? null : existingCoverUrl;

      if (coverFile) {
        const compressedBlob = await generateWatermarkedBlob(coverFile, currentCrew.name, {
          withWatermark: false,
          maxWidth: 1400,
          quality: 0.8
        });
        const baseSlug = existing?.slug || slugifyArticleTitle(title);
        const path = `articles/${baseSlug}-${Date.now()}.jpg`;
        const uploaded = await uploadFileToBucket("race-photos", path, compressedBlob);
        if (!uploaded) {
          throw new Error("Failed to upload cover image.");
        }
        nextCoverUrl = `${uploaded}?v=${Date.now()}`;
        if (existing?.cover_image_url && existing.cover_image_url !== nextCoverUrl) {
          await deleteCoverBestEffort(existing.cover_image_url);
        }
      } else if (removeCover && existing?.cover_image_url) {
        await deleteCoverBestEffort(existing.cover_image_url);
      }

      const nowIso = new Date().toISOString();
      if (editingId && existing) {
        const nextPublishedAt =
          status === "published" ? existing.published_at ?? nowIso : existing.published_at;
        const { data: updated, error } = await supabase
          .from("articles")
          .update({
            title: title.trim(),
            author_name: authorName.trim() || currentCrew.name,
            body: body.trim(),
            cover_image_url: nextCoverUrl,
            status,
            published_at: nextPublishedAt,
            updated_at: nowIso
          })
          .eq("id", editingId)
          .select("*")
          .single();

        if (error) throw new Error(error.message);
        setArticles((prev) =>
          prev.map((row) => (row.id === editingId ? (updated as Article) : row))
        );
        showToast(
          status === "published"
            ? `Updated & published "${title.trim()}"!`
            : `Saved draft "${title.trim()}".`
        );
      } else {
        const uniqueSlug = `${slugifyArticleTitle(title)}-${Date.now().toString().slice(-4)}`;
        const { data: created, error } = await supabase
          .from("articles")
          .insert({
            slug: uniqueSlug,
            title: title.trim(),
            author_name: authorName.trim() || currentCrew.name,
            body: body.trim(),
            cover_image_url: nextCoverUrl,
            status,
            published_at: status === "published" ? nowIso : null,
            updated_at: nowIso
          })
          .select("*")
          .single();

        if (error) throw new Error(error.message);
        setArticles((prev) => [created as Article, ...prev]);
        showToast(
          status === "published"
            ? `Published "${title.trim()}" to Race Stories!`
            : `Saved draft "${title.trim()}".`
        );
      }

      resetForm();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save article.");
    } finally {
      setSaving(false);
    }
  }

  async function togglePublishStatus(article: Article) {
    try {
      const supabase = createBrowserSupabaseClient();
      if (!supabase || !isLiveSupabase) return;
      const nextStatus: ArticleStatus =
        article.status === "published" ? "draft" : "published";
      const nowIso = new Date().toISOString();
      const { data: updated, error } = await supabase
        .from("articles")
        .update({
          status: nextStatus,
          published_at: nextStatus === "published" ? article.published_at ?? nowIso : article.published_at,
          updated_at: nowIso
        })
        .eq("id", article.id)
        .select("*")
        .single();

      if (error) throw new Error(error.message);
      setArticles((prev) =>
        prev.map((row) => (row.id === article.id ? (updated as Article) : row))
      );
      showToast(
        nextStatus === "published"
          ? `Published "${article.title}"!`
          : `Moved "${article.title}" to Draft.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update status.");
    }
  }

  async function handleDeleteArticle(article: Article) {
    if (deletingId) return;
    setDeletingId(article.id);
    try {
      const supabase = createBrowserSupabaseClient();
      if (!supabase || !isLiveSupabase) return;
      await deleteCoverBestEffort(article.cover_image_url);
      const { error } = await supabase.from("articles").delete().eq("id", article.id);
      if (error) throw new Error(error.message);

      setArticles((prev) => prev.filter((row) => row.id !== article.id));
      if (editingId === article.id) resetForm();
      setConfirmDeleteId(null);
      showToast(`Deleted "${article.title}".`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete article.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="rounded-2xl border p-5 space-y-5 br-surface-flat">
      <div>
        <h2 className="text-base font-bold">Race Stories &amp; Articles (Super Admin)</h2>
        <p className="text-sm br-muted mt-0.5">
          Share post-race recaps, event previews, and running stories. Published articles appear in
          the <strong>Latest Race Stories</strong> strip on the home page and on{" "}
          <Link href="/articles" className="underline font-semibold">
            /articles
          </Link>
          .
        </p>
      </div>

      {needsMigration && (
        <div
          className="rounded-xl border p-4 text-xs space-y-1"
          style={{
            backgroundColor: "rgba(245, 158, 11, 0.12)",
            borderColor: "var(--br-gold-text, #d97706)",
            color: "var(--br-text)"
          }}
        >
          <div className="font-bold">Database migration required</div>
          <p className="br-muted">
            Run <code>supabase/migrations/006_articles.sql</code> in Supabase SQL Editor to enable
            Race Stories &amp; Articles.
          </p>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-3 rounded-xl border p-4"
        style={{ backgroundColor: "var(--br-bg)", borderColor: "var(--br-border)" }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-bold">
            {editingId ? "Edit Race Story" : "+ Write New Race Story"}
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs font-semibold br-muted hover:underline"
            >
              Cancel edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="sm:col-span-2">
            <label htmlFor="art-title" className="block text-[11px] font-semibold br-muted mb-1">
              Title
            </label>
            <input
              id="art-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Mayon 360 Post-Race Recap"
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--br-surface)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            />
          </div>
          <div>
            <label htmlFor="art-author" className="block text-[11px] font-semibold br-muted mb-1">
              Author
            </label>
            <input
              id="art-author"
              type="text"
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              placeholder="Mike (Team Bicolano Runner)"
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--br-surface)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            />
          </div>
        </div>

        <div>
          <label htmlFor="art-body" className="block text-[11px] font-semibold br-muted mb-1">
            Article Body (leave a blank line between paragraphs)
          </label>
          <textarea
            id="art-body"
            rows={7}
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write your post-race recap, highlights, shoutouts, or event update here..."
            className="w-full rounded-xl border px-3 py-2 text-sm leading-relaxed"
            style={{
              backgroundColor: "var(--br-surface)",
              borderColor: "var(--br-border)",
              color: "var(--br-text)"
            }}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <div>
            <label htmlFor="art-cover" className="block text-[11px] font-semibold br-muted mb-1">
              Cover Image (Optional — auto-compressed to save R2 storage)
            </label>
            <input
              id="art-cover"
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                setCoverFile(file);
                if (file) setRemoveCover(false);
              }}
              className="w-full text-xs br-muted"
            />
            {existingCoverUrl && !removeCover && !coverFile && (
              <div className="mt-1.5 flex items-center gap-2 text-xs">
                <img
                  src={existingCoverUrl}
                  alt="Current cover"
                  className="w-12 h-8 rounded object-cover border"
                  style={{ borderColor: "var(--br-border)" }}
                />
                <button
                  type="button"
                  onClick={() => setRemoveCover(true)}
                  className="text-xs font-semibold hover:underline"
                  style={{ color: "var(--br-primary)" }}
                >
                  Remove cover
                </button>
              </div>
            )}
            {removeCover && (
              <div className="mt-1 text-[11px] br-muted">Cover image will be removed on save.</div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <select
              aria-label="Article status"
              value={status}
              onChange={(e) => setStatus(e.target.value as ArticleStatus)}
              className="rounded-xl border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--br-surface)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            >
              <option value="published">Published (Live)</option>
              <option value="draft">Draft (Hidden)</option>
            </select>
            <button
              type="submit"
              disabled={saving || needsMigration}
              className="rounded-xl px-4 py-2 text-sm font-bold br-btn-primary disabled:opacity-60"
            >
              {saving
                ? "Saving..."
                : editingId
                ? "Save Changes"
                : status === "published"
                ? "Publish Story"
                : "Save Draft"}
            </button>
          </div>
        </div>
      </form>

      {/* Existing Articles List */}
      {loading ? (
        <div className="text-sm br-muted">Loading articles...</div>
      ) : articles.length === 0 ? (
        <div
          className="rounded-xl border p-6 text-center text-sm br-muted"
          style={{ borderColor: "var(--br-border)" }}
        >
          No articles yet. Write your first post-race recap above!
        </div>
      ) : (
        <div className="divide-y" style={{ borderColor: "var(--br-border)" }}>
          {articles.map((article) => (
            <div key={article.id} className="py-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {article.cover_image_url && (
                    <img
                      src={article.cover_image_url}
                      alt={article.title}
                      className="w-16 h-11 rounded-lg object-cover border shrink-0 bg-black"
                      style={{ borderColor: "var(--br-border)" }}
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold truncate">{article.title}</span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-bold"
                        style={{
                          backgroundColor:
                            article.status === "published"
                              ? "var(--br-green)"
                              : "var(--br-surface-2)",
                          color: article.status === "published" ? "#FFFFFF" : "var(--br-muted)"
                        }}
                      >
                        {article.status === "published" ? "Published" : "Draft"}
                      </span>
                    </div>
                    <div className="text-xs br-muted">
                      {formatArticleDate(article.published_at ?? article.created_at)} ·{" "}
                      {article.author_name}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {article.status === "published" && (
                    <Link
                      href={`/articles/${encodeURIComponent(article.slug)}`}
                      className="px-2.5 py-1 rounded-lg border text-xs font-semibold"
                      style={{
                        backgroundColor: "var(--br-surface-2)",
                        borderColor: "var(--br-border)",
                        color: "var(--br-text)"
                      }}
                    >
                      View
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => void togglePublishStatus(article)}
                    className="px-2.5 py-1 rounded-lg border text-xs font-semibold"
                    style={{
                      backgroundColor: "var(--br-surface-2)",
                      borderColor: "var(--br-border)",
                      color: "var(--br-text)"
                    }}
                  >
                    {article.status === "published" ? "Unpublish" : "Publish"}
                  </button>
                  <button
                    type="button"
                    onClick={() => startEdit(article)}
                    className="px-2.5 py-1 rounded-lg border text-xs font-semibold"
                    style={{
                      backgroundColor: "var(--br-surface-2)",
                      borderColor: "var(--br-border)",
                      color: "var(--br-text)"
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === article.id}
                    onClick={() =>
                      setConfirmDeleteId((prev) => (prev === article.id ? null : article.id))
                    }
                    className="px-2.5 py-1 rounded-lg border text-xs font-semibold disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--br-surface-2)",
                      borderColor: "var(--br-border)",
                      color: "var(--br-primary)"
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>

              {confirmDeleteId === article.id && (
                <div
                  className="rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  style={{
                    backgroundColor: "var(--br-bg)",
                    borderColor: "var(--br-border)"
                  }}
                >
                  <span className="font-semibold" style={{ color: "var(--br-primary)" }}>
                    Permanently delete &ldquo;{article.title}&rdquo;?
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={deletingId === article.id}
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2.5 py-1 rounded-lg border font-semibold"
                      style={{ borderColor: "var(--br-border)", color: "var(--br-text)" }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === article.id}
                      onClick={() => void handleDeleteArticle(article)}
                      className="px-3 py-1 rounded-lg font-bold text-white disabled:opacity-50"
                      style={{ backgroundColor: "var(--br-primary)" }}
                    >
                      {deletingId === article.id ? "Deleting..." : "Confirm Delete"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

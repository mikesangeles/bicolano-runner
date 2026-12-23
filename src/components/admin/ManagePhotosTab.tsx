"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/context/AppContext";
import { getThumbUrl, searchPhotosInDatabase } from "@/lib/data";
import { extractFaceDescriptors, preloadFaceModels } from "@/lib/face-recognition";
import { detectBibNumbersSmart } from "@/lib/image-tools";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type { Photographer, RacePhoto } from "@/types/database";

interface DraftEdit {
  bibsText: string;
  kmMarker: string;
  shotTime: string;
}

export function ManagePhotosTab({ currentCrew }: { currentCrew: Photographer }) {
  const {
    photos,
    setPhotos,
    setPhotoStats,
    totalPhotosCount,
    hasMorePhotos,
    loadingMorePhotos,
    loadMorePhotos,
    mergePhotos,
    events,
    photographers,
    isLiveSupabase,
    showToast
  } = useApp();

  const isSuperAdmin = currentCrew.role === "super_admin";

  const [eventFilter, setEventFilter] = useState<string>("all");
  const [pgFilter, setPgFilter] = useState<string>("all");
  const [searchText, setSearchText] = useState<string>("");
  const [untaggedOnly, setUntaggedOnly] = useState<boolean>(false);

  const [drafts, setDrafts] = useState<Record<string, DraftEdit>>({});
  const [scanningId, setScanningId] = useState<string | null>(null);
  const [scanningFaceId, setScanningFaceId] = useState<string | null>(null);
  const [batchFaceScanning, setBatchFaceScanning] = useState<boolean>(false);
  const [batchFaceProgress, setBatchFaceProgress] = useState<{
    done: number;
    total: number;
    indexed: number;
  }>({ done: 0, total: 0, indexed: 0 });
  const cancelBatchFaceRef = useRef<boolean>(false);
  const [batchOcrScanning, setBatchOcrScanning] = useState<boolean>(false);
  const [batchOcrProgress, setBatchOcrProgress] = useState<{
    done: number;
    total: number;
    tagged: number;
  }>({ done: 0, total: 0, tagged: 0 });
  const cancelBatchOcrRef = useRef<boolean>(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [cleanupDays, setCleanupDays] = useState<number>(90);
  const [cleanupCount, setCleanupCount] = useState<number | null>(null);
  const [cleanupLoading, setCleanupLoading] = useState<boolean>(false);
  const [confirmingCleanup, setConfirmingCleanup] = useState<boolean>(false);
  const [cleaningUp, setCleaningUp] = useState<boolean>(false);

  useEffect(() => {
    if (!isSuperAdmin || !isLiveSupabase) return;
    let cancelled = false;
    setCleanupLoading(true);
    setConfirmingCleanup(false);

    void (async () => {
      try {
        const supabase = createBrowserSupabaseClient();
        const accessToken = supabase
          ? (await supabase.auth.getSession()).data.session?.access_token
          : null;
        if (!accessToken || cancelled) return;

        const res = await fetch(`/api/storage/cleanup-hires?days=${cleanupDays}`, {
          headers: { Authorization: `Bearer ${accessToken}` }
        });
        const payload = (await res.json().catch(() => null)) as {
          ok?: boolean;
          count?: number;
        } | null;

        if (!cancelled && res.ok && payload?.ok && typeof payload.count === "number") {
          setCleanupCount(payload.count);
        }
      } catch {
        // Leave count unknown on network errors
      } finally {
        if (!cancelled) setCleanupLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isSuperAdmin, isLiveSupabase, cleanupDays]);

  async function handleCleanupOldHiRes() {
    if (cleaningUp || !isSuperAdmin || !isLiveSupabase) return;
    setCleaningUp(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const accessToken = supabase
        ? (await supabase.auth.getSession()).data.session?.access_token
        : null;
      if (!accessToken) {
        throw new Error("Please log in again to run storage cleanup.");
      }

      const res = await fetch("/api/storage/cleanup-hires", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`
        },
        body: JSON.stringify({ days: cleanupDays })
      });

      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        clearedIds?: string[];
        deletedCount?: number;
        failedCount?: number;
        remainingCount?: number;
        error?: string;
      } | null;

      if (!res.ok || !payload) {
        throw new Error(payload?.error || "Cleanup failed.");
      }

      const clearedSet = new Set(payload.clearedIds ?? []);
      if (clearedSet.size > 0) {
        setPhotos((prev) =>
          prev.map((row) =>
            clearedSet.has(row.id) ? { ...row, original_path: null } : row
          )
        );
      }

      setCleanupCount(
        typeof payload.remainingCount === "number" ? payload.remainingCount : 0
      );
      setConfirmingCleanup(false);

      const deleted = payload.deletedCount ?? 0;
      const failed = payload.failedCount ?? 0;
      if (deleted === 0 && failed === 0) {
        showToast(`No clean Hi-Res originals older than ${cleanupDays} days.`);
      } else if (failed > 0) {
        showToast(
          `Cleared ${deleted} Hi-Res original(s); ${failed} failed (try again later).`
        );
      } else {
        showToast(
          `Cleared ${deleted} old Hi-Res original(s). Gallery previews kept online.`
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not clear old Hi-Res files");
    } finally {
      setCleaningUp(false);
    }
  }

  // Per-event cleanup state (Super Admin)
  const [eventCleanupId, setEventCleanupId] = useState<string>("");
  const [eventCleanupCounts, setEventCleanupCounts] = useState<{
    photoCount: number;
    hiResCount: number;
  } | null>(null);
  const [eventCleanupLoading, setEventCleanupLoading] = useState<boolean>(false);
  const [confirmingEventMode, setConfirmingEventMode] = useState<
    "hires_only" | "delete_all" | null
  >(null);
  const [cleaningEvent, setCleaningEvent] = useState<boolean>(false);

  // Keep per-event cleanup dropdown synced when admin filters by a specific event above.
  useEffect(() => {
    if (eventFilter !== "all") {
      setEventCleanupId(eventFilter);
    }
  }, [eventFilter]);

  useEffect(() => {
    if (!isSuperAdmin || !isLiveSupabase || !eventCleanupId) {
      setEventCleanupCounts(null);
      setConfirmingEventMode(null);
      return;
    }

    let cancelled = false;
    setEventCleanupLoading(true);
    setConfirmingEventMode(null);

    void (async () => {
      try {
        const supabase = createBrowserSupabaseClient();
        const accessToken = supabase
          ? (await supabase.auth.getSession()).data.session?.access_token
          : null;
        if (!accessToken || cancelled) return;

        const res = await fetch(
          `/api/storage/cleanup-event?eventId=${encodeURIComponent(eventCleanupId)}`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        const payload = (await res.json().catch(() => null)) as {
          ok?: boolean;
          photoCount?: number;
          hiResCount?: number;
        } | null;

        if (!cancelled && res.ok && payload?.ok) {
          setEventCleanupCounts({
            photoCount: typeof payload.photoCount === "number" ? payload.photoCount : 0,
            hiResCount: typeof payload.hiResCount === "number" ? payload.hiResCount : 0
          });
        }
      } catch {
        // Leave counts unknown on network errors
      } finally {
        if (!cancelled) setEventCleanupLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isSuperAdmin, isLiveSupabase, eventCleanupId]);

  async function handleEventCleanup(mode: "hires_only" | "delete_all") {
    if (cleaningEvent || !isSuperAdmin || !isLiveSupabase || !eventCleanupId) return;
    setCleaningEvent(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const accessToken = supabase
        ? (await supabase.auth.getSession()).data.session?.access_token
        : null;
      if (!accessToken) {
        throw new Error("Please log in again to run event cleanup.");
      }

      const res = await fetch("/api/storage/cleanup-event", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`
        },
        body: JSON.stringify({ eventId: eventCleanupId, mode })
      });

      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        clearedIds?: string[];
        deletedCount?: number;
        failedCount?: number;
        remainingCount?: number;
        error?: string;
      } | null;

      if (!res.ok || !payload) {
        throw new Error(payload?.error || "Event cleanup failed.");
      }

      const affectedSet = new Set(payload.clearedIds ?? []);
      const evLabel = eventMap.get(eventCleanupId) ?? "selected event";
      const deleted = payload.deletedCount ?? 0;
      const remaining = typeof payload.remainingCount === "number" ? payload.remainingCount : 0;
      const failed = payload.failedCount ?? 0;

      if (mode === "hires_only") {
        if (affectedSet.size > 0) {
          setPhotos((prev) =>
            prev.map((row) =>
              affectedSet.has(row.id) ? { ...row, original_path: null } : row
            )
          );
        }
        setEventCleanupCounts((prev) =>
          prev ? { ...prev, hiResCount: remaining } : { photoCount: 0, hiResCount: remaining }
        );
        showToast(
          deleted === 0 && failed === 0
            ? `No clean Hi-Res originals left for ${evLabel}.`
            : remaining > 0
            ? `Cleared ${deleted} Hi-Res original(s) for ${evLabel} (${remaining} remaining — click again).`
            : failed > 0
            ? `Cleared ${deleted} Hi-Res original(s) for ${evLabel}; ${failed} failed.`
            : `Cleared ${deleted} Hi-Res original(s) for ${evLabel}. Previews kept online.`
        );
      } else {
        if (affectedSet.size > 0) {
          setPhotos((prev) => prev.filter((row) => !affectedSet.has(row.id)));
          setPhotoStats((prev) => prev.filter((row) => !affectedSet.has(row.id)));
        }
        setEventCleanupCounts({
          photoCount: remaining,
          hiResCount: remaining === 0 ? 0 : Math.min(eventCleanupCounts?.hiResCount ?? 0, remaining)
        });
        showToast(
          deleted === 0
            ? `No photos left for ${evLabel}.`
            : remaining > 0
            ? `Deleted ${deleted} photo(s) from ${evLabel} (${remaining} remaining — click again).`
            : failed > 0
            ? `Deleted ${deleted} photo(s) from ${evLabel} (${failed} storage file(s) failed to remove).`
            : `Deleted all ${deleted} photo(s) for ${evLabel}.`
        );
      }

      setConfirmingEventMode(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not clean up event photos");
    } finally {
      setCleaningEvent(false);
    }
  }

  useEffect(() => {
    if (!isLiveSupabase || !hasMorePhotos) return;
    const cleanBib = searchText.trim().replace(/^#/, "");
    const effectivePg = isSuperAdmin ? pgFilter : currentCrew.id;
    const shouldQuery =
      /^(?:\d+|\d{1,5}-\d{1,5})$/.test(cleanBib) ||
      eventFilter !== "all" ||
      pgFilter !== "all";
    if (!shouldQuery) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      void searchPhotosInDatabase({
        bib: cleanBib,
        eventId: eventFilter,
        photographerId: effectivePg
      }).then((rows) => {
        if (!cancelled && rows.length) {
          mergePhotos(rows);
        }
      });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    isLiveSupabase,
    hasMorePhotos,
    searchText,
    eventFilter,
    pgFilter,
    isSuperAdmin,
    currentCrew.id,
    mergePhotos
  ]);

  const crewVisiblePhotos = useMemo(() => {
    if (isSuperAdmin) return photos;
    return photos.filter((p) => p.photographer_id === currentCrew.id);
  }, [photos, isSuperAdmin, currentCrew.id]);

  const untaggedCount = useMemo(
    () => crewVisiblePhotos.filter((p) => p.bib_numbers.length === 0).length,
    [crewVisiblePhotos]
  );

  const eventMap = useMemo(() => {
    const map = new Map<string, string>();
    events.forEach((e) => map.set(e.id, e.name));
    return map;
  }, [events]);

  const photographerMap = useMemo(() => {
    const map = new Map<string, string>();
    photographers.forEach((p) => map.set(p.id, p.name));
    return map;
  }, [photographers]);

  const filteredPhotos = useMemo(() => {
    const q = searchText.trim().replace(/^#/, "").toLowerCase();
    return crewVisiblePhotos.filter((p) => {
      if (untaggedOnly && p.bib_numbers.length > 0) return false;
      if (eventFilter !== "all" && p.event_id !== eventFilter) return false;
      if (isSuperAdmin && pgFilter !== "all" && p.photographer_id !== pgFilter)
        return false;
      if (!q) return true;
      const evName = (eventMap.get(p.event_id) ?? "").toLowerCase();
      return (
        p.bib_numbers.some((b) => b.toLowerCase().includes(q)) ||
        p.km_marker.toLowerCase().includes(q) ||
        evName.includes(q)
      );
    });
  }, [
    crewVisiblePhotos,
    untaggedOnly,
    eventFilter,
    isSuperAdmin,
    pgFilter,
    searchText,
    eventMap
  ]);

  function getDraft(p: RacePhoto): DraftEdit {
    return (
      drafts[p.id] ?? {
        bibsText: p.bib_numbers.join(", "),
        kmMarker: p.km_marker,
        shotTime: p.shot_time
      }
    );
  }

  function updateDraft(p: RacePhoto, patch: Partial<DraftEdit>) {
    const current = getDraft(p);
    setDrafts((prev) => ({
      ...prev,
      [p.id]: { ...current, ...patch }
    }));
  }

  async function handleRescan(p: RacePhoto) {
    if (scanningId || batchOcrScanning) return;
    setScanningId(p.id);
    try {
      const supabase = createBrowserSupabaseClient();
      const sessionToken = supabase
        ? (await supabase.auth.getSession()).data.session?.access_token ?? null
        : null;
      const detected = await detectBibNumbersSmart(p.preview_url, sessionToken);
      if (detected.bibs.length > 0) {
        updateDraft(p, { bibsText: detected.bibs.join(", ") });
        showToast(
          `Detected bib(s)${
            detected.engine === "gemini" ? " via AI" : ""
          }: #${detected.bibs.join(", #")} — click Save Changes`
        );
      } else {
        showToast("No bib detected automatically — enter bib manually");
      }
    } finally {
      setScanningId(null);
    }
  }

  const untaggedFilteredPhotos = useMemo(
    () => filteredPhotos.filter((p) => (p.bib_numbers?.length ?? 0) === 0),
    [filteredPhotos]
  );

  async function handleBatchScanBibs() {
    if (batchOcrScanning || batchFaceScanning || scanningId || untaggedFilteredPhotos.length === 0) {
      return;
    }

    const targets = [...untaggedFilteredPhotos];
    cancelBatchOcrRef.current = false;
    setBatchOcrScanning(true);
    setBatchOcrProgress({ done: 0, total: targets.length, tagged: 0 });

    const supabase = createBrowserSupabaseClient();
    const sessionToken = supabase
      ? (await supabase.auth.getSession()).data.session?.access_token ?? null
      : null;

    let taggedCount = 0;
    let doneCount = 0;

    try {
      for (const p of targets) {
        if (cancelBatchOcrRef.current) break;
        setScanningId(p.id);
        const detected = await detectBibNumbersSmart(p.preview_url, sessionToken);

        if (detected.bibs.length > 0) {
          taggedCount += 1;
          if (supabase && isLiveSupabase) {
            const { error } = await supabase
              .from("photos")
              .update({ bib_numbers: detected.bibs })
              .eq("id", p.id);
            if (error) {
              console.error("Failed saving detected bibs", error);
            }
          }
          setPhotos((prev) =>
            prev.map((row) =>
              row.id === p.id ? { ...row, bib_numbers: detected.bibs } : row
            )
          );
          setDrafts((prev) => {
            if (!prev[p.id]) return prev;
            return {
              ...prev,
              [p.id]: { ...prev[p.id], bibsText: detected.bibs.join(", ") }
            };
          });
        }

        doneCount += 1;
        setBatchOcrProgress({ done: doneCount, total: targets.length, tagged: taggedCount });
      }

      if (cancelBatchOcrRef.current) {
        showToast(
          `Stopped bib scan after ${doneCount} of ${targets.length} photos (${taggedCount} tagged).`
        );
      } else {
        showToast(
          `Finished scanning ${doneCount} photo(s) — tagged bibs in ${taggedCount}.`
        );
      }
    } finally {
      setScanningId(null);
      setBatchOcrScanning(false);
    }
  }

  async function handleScanFaces(p: RacePhoto) {
    if (scanningFaceId || batchFaceScanning) return;
    setScanningFaceId(p.id);
    try {
      const loaded = await preloadFaceModels();
      if (!loaded) {
        showToast("Face detection model could not load from CDN. Check your connection and try again.");
        return;
      }
      const descriptors = await extractFaceDescriptors(p.preview_url);
      const supabase = createBrowserSupabaseClient();
      if (supabase && isLiveSupabase) {
        const { error } = await supabase
          .from("photos")
          .update({ face_descriptors: descriptors })
          .eq("id", p.id);
        if (error) throw new Error(error.message);
      }
      setPhotos((prev) =>
        prev.map((row) =>
          row.id === p.id ? { ...row, face_descriptors: descriptors } : row
        )
      );
      showToast(
        descriptors.length > 0
          ? `Indexed ${descriptors.length} face(s) for Selfie Search!`
          : "No clear faces detected in this photo."
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to index faces");
    } finally {
      setScanningFaceId(null);
    }
  }

  const unindexedFilteredPhotos = useMemo(
    () => filteredPhotos.filter((p) => (p.face_descriptors?.length ?? 0) === 0),
    [filteredPhotos]
  );

  async function handleBatchScanFaces() {
    if (batchFaceScanning || scanningFaceId || unindexedFilteredPhotos.length === 0) return;

    const loaded = await preloadFaceModels();
    if (!loaded) {
      showToast("Face detection model could not load from CDN. Check your connection and try again.");
      return;
    }

    const targets = [...unindexedFilteredPhotos];
    cancelBatchFaceRef.current = false;
    setBatchFaceScanning(true);
    setBatchFaceProgress({ done: 0, total: targets.length, indexed: 0 });

    const supabase = createBrowserSupabaseClient();
    let indexedCount = 0;
    let doneCount = 0;

    try {
      for (const p of targets) {
        if (cancelBatchFaceRef.current) break;
        setScanningFaceId(p.id);
        const descriptors = await extractFaceDescriptors(p.preview_url);

        if (descriptors.length > 0) {
          indexedCount += 1;
          if (supabase && isLiveSupabase) {
            const { error } = await supabase
              .from("photos")
              .update({ face_descriptors: descriptors })
              .eq("id", p.id);
            if (error) {
              console.error("Failed saving face descriptors", error);
            }
          }
          setPhotos((prev) =>
            prev.map((row) =>
              row.id === p.id ? { ...row, face_descriptors: descriptors } : row
            )
          );
        }

        doneCount += 1;
        setBatchFaceProgress({ done: doneCount, total: targets.length, indexed: indexedCount });
      }

      if (cancelBatchFaceRef.current) {
        showToast(`Stopped face scan after ${doneCount} of ${targets.length} photos (${indexedCount} indexed).`);
      } else {
        showToast(`Finished scanning ${doneCount} photo(s) — indexed faces in ${indexedCount}.`);
      }
    } finally {
      setScanningFaceId(null);
      setBatchFaceScanning(false);
    }
  }

  async function handleSave(p: RacePhoto) {
    if (savingId) return;
    const draft = getDraft(p);
    const bibs = Array.from(
      new Set(
        draft.bibsText
          .split(/[\s,]+/)
          .map((s) => s.replace(/^#/, "").trim())
          .filter(Boolean)
      )
    );
    const km = draft.kmMarker.trim() || "Finish Line";
    const time = draft.shotTime.trim() || "06:30 AM";

    setSavingId(p.id);
    try {
      const supabase = createBrowserSupabaseClient();
      if (supabase && isLiveSupabase) {
        const { error } = await supabase
          .from("photos")
          .update({
            bib_numbers: bibs,
            km_marker: km,
            shot_time: time
          })
          .eq("id", p.id);
        if (error) throw new Error(error.message);
      }

      setPhotos((prev) =>
        prev.map((row) =>
          row.id === p.id
            ? { ...row, bib_numbers: bibs, km_marker: km, shot_time: time }
            : row
        )
      );
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[p.id];
        return next;
      });
      showToast(
        bibs.length
          ? `Saved bibs (#${bibs.join(", #")})`
          : "Saved photo details (untagged)"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not update photo");
    } finally {
      setSavingId(null);
    }
  }

  async function handleDelete(p: RacePhoto) {
    if (deletingId) return;
    setDeletingId(p.id);
    try {
      const supabase = createBrowserSupabaseClient();
      if (supabase && isLiveSupabase) {
        if (p.original_path && !p.original_path.startsWith("r2:")) {
          try {
            await supabase.storage.from("originals").remove([p.original_path]);
          } catch {
            // Best-effort cleanup of original vault file
          }
        }
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          const accessToken = sessionData.session?.access_token;
          if (accessToken) {
            await fetch("/api/storage/delete", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${accessToken}`
              },
              body: JSON.stringify({
                previewUrl: p.preview_url,
                originalPath: p.original_path
              })
            });
          }
        } catch {
          // Best-effort cleanup of Cloudflare R2 objects
        }
        const { error } = await supabase.from("photos").delete().eq("id", p.id);
        if (error) throw new Error(error.message);
      }
      setPhotos((prev) => prev.filter((row) => row.id !== p.id));
      setConfirmDeleteId(null);
      showToast("Photo removed from gallery");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not delete photo");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="rounded-2xl border p-4 sm:p-5 space-y-4 br-surface-flat">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">Post-Upload Bib Editor</h2>
            <p className="text-sm br-muted mt-0.5 br-tabular">
              Fix missed bibs, re-run upgraded OCR, or update KM markers after publishing ·{" "}
              <strong className="font-semibold" style={{ color: "var(--br-text)" }}>
                {filteredPhotos.length} {filteredPhotos.length === 1 ? "photo" : "photos"}
              </strong>{" "}
              ·{" "}
              <strong className="font-semibold" style={{ color: "var(--br-green-text)" }}>
                {filteredPhotos.reduce((sum, p) => sum + p.free_downloads, 0)} total downloads
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setUntaggedOnly((v) => !v)}
            className="px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold br-tabular transition-colors"
            style={{
              backgroundColor: untaggedOnly ? "var(--br-primary)" : "var(--br-bg)",
              borderColor: untaggedOnly ? "var(--br-primary)" : "var(--br-border)",
              color: untaggedOnly ? "#FFFFFF" : "var(--br-text)"
            }}
          >
            Untagged Only ({untaggedCount})
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="mp-search" className="block text-xs font-semibold mb-1">
              Search Bib, Location, or Event
            </label>
            <input
              id="mp-search"
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="e.g. 10196 or Finish..."
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            />
          </div>

          <div>
            <label htmlFor="mp-event" className="block text-xs font-semibold mb-1">
              Filter by Event
            </label>
            <select
              id="mp-event"
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value)}
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            >
              <option value="all">All Events</option>
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}
                </option>
              ))}
            </select>
          </div>

          {isSuperAdmin && (
            <div>
              <label htmlFor="mp-pg" className="block text-xs font-semibold mb-1">
                Filter by Photographer
              </label>
              <select
                id="mp-pg"
                value={pgFilter}
                onChange={(e) => setPgFilter(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-sm"
                style={{
                  backgroundColor: "var(--br-bg)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
              >
                <option value="all">All Photographers</option>
                {photographers.map((pg) => (
                  <option key={pg.id} value={pg.id}>
                    {pg.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {(untaggedFilteredPhotos.length > 0 ||
          unindexedFilteredPhotos.length > 0 ||
          batchOcrScanning ||
          batchFaceScanning) && (
          <div
            className="mt-3 pt-3 border-t flex flex-wrap items-center justify-between gap-2"
            style={{ borderColor: "var(--br-border)" }}
          >
            <div className="text-xs br-muted br-tabular">
              {batchOcrScanning
                ? `Scanning bibs: ${batchOcrProgress.done} / ${batchOcrProgress.total} (${batchOcrProgress.tagged} tagged)...`
                : batchFaceScanning
                ? `Scanning faces: ${batchFaceProgress.done} / ${batchFaceProgress.total} (${batchFaceProgress.indexed} indexed)...`
                : `${untaggedFilteredPhotos.length} untagged bib${
                    untaggedFilteredPhotos.length === 1 ? "" : "s"
                  } · ${unindexedFilteredPhotos.length} unindexed face${
                    unindexedFilteredPhotos.length === 1 ? "" : "s"
                  } in view.`}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {batchOcrScanning ? (
                <button
                  type="button"
                  onClick={() => {
                    cancelBatchOcrRef.current = true;
                  }}
                  className="px-3 py-1.5 rounded-xl border text-xs font-bold"
                  style={{ borderColor: "var(--br-border)", color: "var(--br-text)" }}
                >
                  Stop Bib Scan
                </button>
              ) : batchFaceScanning ? (
                <button
                  type="button"
                  onClick={() => {
                    cancelBatchFaceRef.current = true;
                  }}
                  className="px-3 py-1.5 rounded-xl border text-xs font-bold"
                  style={{ borderColor: "var(--br-border)", color: "var(--br-text)" }}
                >
                  Stop Face Scan
                </button>
              ) : (
                <>
                  {untaggedFilteredPhotos.length > 0 && (
                    <button
                      type="button"
                      disabled={Boolean(scanningId || scanningFaceId)}
                      onClick={() => void handleBatchScanBibs()}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-bold br-btn-primary disabled:opacity-50"
                    >
                      Scan Untagged Bibs ({untaggedFilteredPhotos.length})
                    </button>
                  )}
                  {unindexedFilteredPhotos.length > 0 && (
                    <button
                      type="button"
                      disabled={Boolean(scanningId || scanningFaceId)}
                      onClick={() => void handleBatchScanFaces()}
                      className="px-3.5 py-1.5 rounded-xl border text-xs font-bold disabled:opacity-50"
                      style={{
                        backgroundColor: "var(--br-surface-2)",
                        borderColor: "var(--br-border)",
                        color: "var(--br-text)"
                      }}
                    >
                      Scan Unindexed Faces ({unindexedFilteredPhotos.length})
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {isSuperAdmin && isLiveSupabase && (
        <div className="rounded-2xl border p-4 space-y-4 br-surface-flat">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="text-sm font-bold">Hi-Res Storage Cleanup (By Age)</div>
              <p className="text-xs br-muted br-tabular">
                {cleanupLoading
                  ? "Checking old clean Hi-Res originals..."
                  : cleanupCount === null
                  ? "Clears heavy unwatermarked originals while keeping gallery previews online."
                  : cleanupCount === 0
                  ? `No clean Hi-Res originals older than ${cleanupDays} days.`
                  : `${cleanupCount} clean Hi-Res original${cleanupCount === 1 ? "" : "s"} older than ${cleanupDays} days (gallery previews stay online).`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                aria-label="Clean Hi-Res originals older than"
                value={cleanupDays}
                disabled={cleaningUp || cleaningEvent}
                onChange={(e) => setCleanupDays(Number(e.target.value))}
                className="rounded-xl border px-3 py-2 text-xs sm:text-sm"
                style={{
                  backgroundColor: "var(--br-bg)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
              >
                <option value={30}>Older than 30 days</option>
                <option value={60}>Older than 60 days</option>
                <option value={90}>Older than 90 days</option>
                <option value={180}>Older than 180 days</option>
              </select>

              {confirmingCleanup ? (
                <>
                  <button
                    type="button"
                    disabled={cleaningUp}
                    onClick={() => setConfirmingCleanup(false)}
                    className="px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold disabled:opacity-60"
                    style={{ borderColor: "var(--br-border)" }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={cleaningUp}
                    onClick={() => void handleCleanupOldHiRes()}
                    className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-white disabled:opacity-60"
                    style={{ backgroundColor: "var(--br-primary)" }}
                  >
                    {cleaningUp ? "Clearing..." : "Confirm Clear"}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={
                    cleaningUp ||
                    cleaningEvent ||
                    cleanupLoading ||
                    (cleanupCount !== null && cleanupCount === 0)
                  }
                  onClick={() => setConfirmingCleanup(true)}
                  className="px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold disabled:opacity-50 transition-colors"
                  style={{
                    backgroundColor: "var(--br-surface-2)",
                    borderColor: "var(--br-border)",
                    color: "var(--br-text)"
                  }}
                >
                  Clear Old Hi-Res
                </button>
              )}
            </div>
          </div>

          <div
            className="pt-4 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            style={{ borderColor: "var(--br-border)" }}
          >
            <div className="space-y-0.5 min-w-0">
              <div className="text-sm font-bold">Per-Event Cleanup</div>
              <p className="text-xs br-muted br-tabular">
                {!eventCleanupId
                  ? "Pick an event to clear its Hi-Res originals or delete all photos for that event."
                  : eventCleanupLoading
                  ? "Counting photos for this event..."
                  : eventCleanupCounts === null
                  ? "Ready to clean up this event."
                  : `${eventCleanupCounts.photoCount} photo${eventCleanupCounts.photoCount === 1 ? "" : "s"} · ${eventCleanupCounts.hiResCount} clean Hi-Res original${eventCleanupCounts.hiResCount === 1 ? "" : "s"}`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <select
                aria-label="Select event for cleanup"
                value={eventCleanupId}
                disabled={cleaningEvent || cleaningUp}
                onChange={(e) => setEventCleanupId(e.target.value)}
                className="rounded-xl border px-3 py-2 text-xs sm:text-sm max-w-[220px]"
                style={{
                  backgroundColor: "var(--br-bg)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
              >
                <option value="">Select event...</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name}
                  </option>
                ))}
              </select>

              {confirmingEventMode ? (
                <>
                  <button
                    type="button"
                    disabled={cleaningEvent}
                    onClick={() => setConfirmingEventMode(null)}
                    className="px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold disabled:opacity-60"
                    style={{ borderColor: "var(--br-border)" }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={cleaningEvent}
                    onClick={() => void handleEventCleanup(confirmingEventMode)}
                    className="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold text-white disabled:opacity-60"
                    style={{ backgroundColor: "var(--br-primary)" }}
                  >
                    {cleaningEvent
                      ? "Working..."
                      : confirmingEventMode === "hires_only"
                      ? "Confirm Clear Hi-Res"
                      : "Confirm Delete All"}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={
                      !eventCleanupId ||
                      cleaningEvent ||
                      cleaningUp ||
                      eventCleanupLoading ||
                      (eventCleanupCounts !== null && eventCleanupCounts.hiResCount === 0)
                    }
                    onClick={() => setConfirmingEventMode("hires_only")}
                    className="px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold disabled:opacity-50 transition-colors"
                    style={{
                      backgroundColor: "var(--br-surface-2)",
                      borderColor: "var(--br-border)",
                      color: "var(--br-text)"
                    }}
                  >
                    Clear Event Hi-Res
                  </button>
                  <button
                    type="button"
                    disabled={
                      !eventCleanupId ||
                      cleaningEvent ||
                      cleaningUp ||
                      eventCleanupLoading ||
                      (eventCleanupCounts !== null && eventCleanupCounts.photoCount === 0)
                    }
                    onClick={() => setConfirmingEventMode("delete_all")}
                    className="px-3 py-2 rounded-xl text-xs sm:text-sm font-bold text-white disabled:opacity-50 transition-colors"
                    style={{ backgroundColor: "var(--br-primary)" }}
                  >
                    Delete All Photos
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Photo Grid */}
      {filteredPhotos.length === 0 ? (
        <div className="rounded-2xl border p-8 text-center text-sm br-muted br-surface-flat">
          No photos match your current filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPhotos.map((photo) => {
            const draft = getDraft(photo);
            const evName = eventMap.get(photo.event_id) ?? "Race Event";
            const pgName = photographerMap.get(photo.photographer_id) ?? "Crew";
            const isUntagged = photo.bib_numbers.length === 0;
            const isConfirming = confirmDeleteId === photo.id;

            return (
              <article
                key={photo.id}
                className="rounded-2xl border overflow-hidden flex flex-col br-surface-flat"
              >
                <div className="relative aspect-[3/4] bg-black">
                  <img
                    src={getThumbUrl(photo.preview_url)}
                    alt={`${evName} photo`}
                    loading="lazy"
                    className="w-full h-full object-cover object-top"
                  />
                </div>

                <div className="p-3.5 space-y-3 flex-1 flex flex-col justify-between">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold truncate">{evName}</span>
                      <span
                        className="font-semibold shrink-0"
                        style={{
                          color: isUntagged ? "var(--br-orange)" : "var(--br-green-text)"
                        }}
                      >
                        {isUntagged ? "Untagged" : `${photo.bib_numbers.length} bib(s)`}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] br-tabular">
                      <span
                        className="px-2 py-0.5 rounded-full font-semibold"
                        style={{
                          backgroundColor: "var(--br-bg)",
                          color:
                            (photo.face_descriptors?.length ?? 0) > 0
                              ? "var(--br-green-text)"
                              : "var(--br-muted)"
                        }}
                      >
                        {(photo.face_descriptors?.length ?? 0) > 0
                          ? `${photo.face_descriptors?.length} face(s) indexed`
                          : "No faces indexed"}
                      </span>
                      {photo.original_path ? (
                        <span
                          className="px-2 py-0.5 rounded-full font-semibold"
                          style={{
                            backgroundColor: "rgba(22, 163, 74, 0.14)",
                            color: "var(--br-green-text)"
                          }}
                        >
                          Clean Hi-Res ✓
                        </span>
                      ) : (
                        <span
                          className="px-2 py-0.5 rounded-full font-semibold"
                          style={{
                            backgroundColor: "var(--br-bg)",
                            color: "var(--br-muted)"
                          }}
                        >
                          No Hi-Res
                        </span>
                      )}
                    </div>

                    <div className="text-xs br-muted br-tabular">
                      Shot by {pgName} · {photo.votes} votes · {photo.free_downloads} downloads
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        Bib Numbers (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={draft.bibsText}
                        onChange={(e) => updateDraft(photo, { bibsText: e.target.value })}
                        placeholder="e.g. 10196, 5605"
                        className="w-full rounded-lg border px-2.5 py-1.5 text-xs br-tabular"
                        style={{
                          backgroundColor: "var(--br-bg)",
                          borderColor: "var(--br-border)",
                          color: "var(--br-text)"
                        }}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs br-muted mb-1">KM / Spot</label>
                        <input
                          type="text"
                          value={draft.kmMarker}
                          onChange={(e) => updateDraft(photo, { kmMarker: e.target.value })}
                          className="w-full rounded-lg border px-2 py-1 text-xs"
                          style={{
                            backgroundColor: "var(--br-bg)",
                            borderColor: "var(--br-border)",
                            color: "var(--br-text)"
                          }}
                        />
                      </div>
                      <div>
                        <label className="block text-xs br-muted mb-1">Shot Time</label>
                        <input
                          type="text"
                          value={draft.shotTime}
                          onChange={(e) => updateDraft(photo, { shotTime: e.target.value })}
                          className="w-full rounded-lg border px-2 py-1 text-xs"
                          style={{
                            backgroundColor: "var(--br-bg)",
                            borderColor: "var(--br-border)",
                            color: "var(--br-text)"
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t" style={{ borderColor: "var(--br-border)" }}>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={scanningId === photo.id}
                        onClick={() => handleRescan(photo)}
                        className="py-1.5 px-2.5 rounded-lg border text-xs font-semibold disabled:opacity-60"
                        style={{
                          backgroundColor: "var(--br-surface-2)",
                          borderColor: "var(--br-border)",
                          color: "var(--br-text)"
                        }}
                      >
                        {scanningId === photo.id ? "Scanning..." : "Re-Scan OCR"}
                      </button>
                      <button
                        type="button"
                        disabled={scanningFaceId === photo.id}
                        onClick={() => handleScanFaces(photo)}
                        className="py-1.5 px-2.5 rounded-lg border text-xs font-semibold disabled:opacity-60"
                        style={{
                          backgroundColor: "var(--br-surface-2)",
                          borderColor: "var(--br-border)",
                          color: "var(--br-text)"
                        }}
                      >
                        {scanningFaceId === photo.id ? "Indexing..." : "Scan Faces"}
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={savingId === photo.id}
                      onClick={() => handleSave(photo)}
                      className="w-full py-1.5 px-2.5 rounded-lg text-xs font-bold br-btn-primary disabled:opacity-60"
                    >
                      {savingId === photo.id ? "Saving..." : "Save Changes"}
                    </button>

                    {isConfirming ? (
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="br-muted">Delete this photo?</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 rounded border"
                            style={{ borderColor: "var(--br-border)" }}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === photo.id}
                            onClick={() => handleDelete(photo)}
                            className="px-2 py-1 rounded font-bold text-white"
                            style={{ backgroundColor: "var(--br-primary)" }}
                          >
                            {deletingId === photo.id ? "Deleting..." : "Confirm"}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(photo.id)}
                        className="text-xs br-muted hover:underline"
                      >
                        Delete photo
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {hasMorePhotos && (
        <div className="flex flex-col items-center gap-2 pt-2">
          <button
            type="button"
            disabled={loadingMorePhotos}
            onClick={() => void loadMorePhotos()}
            className="px-5 py-2.5 rounded-xl border text-sm font-bold disabled:opacity-60 transition-colors"
            style={{
              backgroundColor: "var(--br-surface-2)",
              borderColor: "var(--br-border)",
              color: "var(--br-text)"
            }}
          >
            {loadingMorePhotos ? "Loading more photos..." : "Load More Photos"}
          </button>
          <span className="text-xs br-muted br-tabular">
            Loaded {photos.length}
            {totalPhotosCount !== null ? ` of ${totalPhotosCount}` : "+"} total photos
          </span>
        </div>
      )}
    </div>
  );
}

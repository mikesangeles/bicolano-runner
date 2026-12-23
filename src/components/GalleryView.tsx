"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Camera, ChevronDown, ChevronUp, Download, Trophy, Upload, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  fetchAllFaceIndexedPhotos,
  fetchPhotoById,
  fetchPhotosByIds,
  formatPeso,
  getThumbUrl,
  isBakedPreviewUrl,
  recordPhotoDownload,
  searchPhotosInDatabase
} from "@/lib/data";
import {
  extractPrimarySelfieDescriptor,
  matchFaceDescriptorIds,
  matchPhotosByFace,
  type FaceMatchResult
} from "@/lib/face-recognition";
import { downloadWatermarkedImage, triggerDirectDownload } from "@/lib/image-tools";
import { PhotoModal } from "@/components/PhotoModal";
import type { RacePhoto } from "@/types/database";

export function GalleryView() {
  const {
    settings,
    photographers,
    events,
    photos,
    setPhotos,
    photoStats,
    setPhotoStats,
    totalPhotosCount,
    hasMorePhotos,
    loadingMorePhotos,
    loadMorePhotos,
    mergePhotos,
    isLiveSupabase,
    unlockedPhotoIds,
    showToast
  } = useApp();

  const [search, setSearch] = useState<string>("");
  const [selectedEventId, setSelectedEventId] = useState<string>("all");
  const [selectedPhotographerId, setSelectedPhotographerId] = useState<string>("all");
  const [activePhoto, setActivePhoto] = useState<RacePhoto | null>(null);
  const [modalInitialPaymentMode, setModalInitialPaymentMode] = useState<
    "tip" | "single_high_res" | "bib_bundle" | null
  >(null);

  // Download All + Tip Crew modal state
  const [downloadAllOpen, setDownloadAllOpen] = useState<boolean>(false);
  const [bulkDownloading, setBulkDownloading] = useState<boolean>(false);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0
  });
  const cancelBulkRef = useRef<boolean>(false);

  // Private on-device Selfie Face Search state
  const [selfiePreviewUrl, setSelfiePreviewUrl] = useState<string | null>(null);
  const [selfieScanning, setSelfieScanning] = useState<boolean>(false);
  const [selfieMatches, setSelfieMatches] = useState<FaceMatchResult[] | null>(null);
  const [bibSearching, setBibSearching] = useState<boolean>(false);

  const [officialWinner, setOfficialWinner] = useState<{
    id: string;
    week_start: string;
    week_end: string;
    photo_id: string;
    bib_number: string;
    verified_votes: number;
    validated_by: string | null;
    validated_at: string | null;
    photo_preview_url: string | null;
    event_name: string | null;
    photographer_name: string | null;
    photographer_handle: string | null;
  } | null>(null);
  const [leaderboardOpen, setLeaderboardOpen] = useState<boolean>(false);
  const [serverLeaderboard, setServerLeaderboard] = useState<
    Array<{
      id: string;
      event_id: string;
      photographer_id: string;
      bib_number: string;
      preview_url: string;
      legacy_votes: number;
      verified_votes: number;
      display_votes: number;
      event_name: string | null;
      photographer_name: string | null;
      photographer_handle: string | null;
      created_at: string;
    }>
  >([]);

  useEffect(() => {
    if (!isLiveSupabase) return;
    let cancelled = false;
    fetch("/api/rotw/winners", { cache: "no-store" })
      .then((res) => res.json())
      .then(
        (payload: {
          ok?: boolean;
          officialWinner?: typeof officialWinner;
          leaderboard?: typeof serverLeaderboard;
        }) => {
          if (cancelled || !payload?.ok) return;
          if (payload.officialWinner) {
            setOfficialWinner(payload.officialWinner);
          }
          if (Array.isArray(payload.leaderboard)) {
            setServerLeaderboard(payload.leaderboard);
          }
        }
      )
      .catch(() => {
        // Silently ignore if migration 005 has not been applied yet
      });
    return () => {
      cancelled = true;
    };
  }, [isLiveSupabase]);

  const handledDeepLinkRef = useRef<boolean>(false);

  useEffect(() => {
    if (handledDeepLinkRef.current || !photos.length || typeof window === "undefined") return;
    const photoParam = new URLSearchParams(window.location.search).get("photo")?.trim();
    if (!photoParam) {
      handledDeepLinkRef.current = true;
      return;
    }
    const found = photos.find((p) => p.id === photoParam);
    if (found) {
      handledDeepLinkRef.current = true;
      setModalInitialPaymentMode(null);
      setActivePhoto(found);
      return;
    }
    handledDeepLinkRef.current = true;
    void fetchPhotoById(photoParam).then((fetched) => {
      if (fetched) {
        mergePhotos([fetched]);
        setModalInitialPaymentMode(null);
        setActivePhoto(fetched);
      }
    });
  }, [photos, mergePhotos]);

  useEffect(() => {
    return () => {
      if (selfiePreviewUrl) {
        URL.revokeObjectURL(selfiePreviewUrl);
      }
    };
  }, [selfiePreviewUrl]);

  useEffect(() => {
    if (!isLiveSupabase || !hasMorePhotos) {
      setBibSearching(false);
      return;
    }
    const cleanBib = search.trim().replace(/^#/, "");
    const shouldQuery =
      /^(?:\d+|\d{1,5}-\d{1,5})$/.test(cleanBib) ||
      selectedEventId !== "all" ||
      selectedPhotographerId !== "all";
    if (!shouldQuery) {
      setBibSearching(false);
      return;
    }

    let cancelled = false;
    setBibSearching(true);
    const timer = setTimeout(() => {
      void searchPhotosInDatabase({
        bib: cleanBib,
        eventId: selectedEventId,
        photographerId: selectedPhotographerId
      })
        .then((rows) => {
          if (!cancelled && rows.length) {
            mergePhotos(rows);
          }
        })
        .finally(() => {
          if (!cancelled) setBibSearching(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    isLiveSupabase,
    hasMorePhotos,
    search,
    selectedEventId,
    selectedPhotographerId,
    mergePhotos
  ]);

  const publishedEvents = useMemo(
    () => events.filter((e) => e.status === "published"),
    [events]
  );

  const activeCrew = useMemo(
    () => photographers.filter((p) => p.is_active),
    [photographers]
  );

  const eventById = useMemo(() => {
    const map = new Map<string, (typeof events)[number]>();
    events.forEach((e) => map.set(e.id, e));
    return map;
  }, [events]);

  const photographerById = useMemo(() => {
    const map = new Map<string, (typeof photographers)[number]>();
    photographers.forEach((p) => map.set(p.id, p));
    return map;
  }, [photographers]);

  const quickBibs = useMemo(() => {
    const seen = new Set<string>();
    for (const p of photos) {
      if (eventById.get(p.event_id)?.status === "archived") continue;
      for (const b of p.bib_numbers) {
        seen.add(b);
        if (seen.size >= 4) break;
      }
      if (seen.size >= 4) break;
    }
    return Array.from(seen);
  }, [photos, eventById]);

  const baseFilteredPhotos = useMemo(() => {
    const q = search.trim().replace(/^#/, "").toLowerCase();
    return photos.filter((p) => {
      const ev = eventById.get(p.event_id);
      if (ev?.status === "archived") return false;
      if (selectedEventId !== "all" && p.event_id !== selectedEventId) return false;
      if (selectedPhotographerId !== "all" && p.photographer_id !== selectedPhotographerId)
        return false;
      if (!q) return true;
      const pg = photographerById.get(p.photographer_id);
      return (
        p.bib_numbers.some((b) => b.toLowerCase().includes(q)) ||
        (ev?.name.toLowerCase().includes(q) ?? false) ||
        (pg?.name.toLowerCase().includes(q) ?? false) ||
        p.km_marker.toLowerCase().includes(q)
      );
    });
  }, [photos, search, selectedEventId, selectedPhotographerId, eventById, photographerById]);

  const similarityById = useMemo(() => {
    const map = new Map<string, number>();
    if (selfieMatches) {
      for (const m of selfieMatches) {
        map.set(m.photo.id, m.similarity);
      }
    }
    return map;
  }, [selfieMatches]);

  const filteredPhotos = useMemo(() => {
    if (!selfieMatches) return baseFilteredPhotos;
    const allowed = new Set(baseFilteredPhotos.map((p) => p.id));
    return selfieMatches
      .map((m) => m.photo)
      .filter((p) => allowed.has(p.id));
  }, [baseFilteredPhotos, selfieMatches]);

  async function handleSelfieUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || selfieScanning) return;

    const preview = URL.createObjectURL(file);
    setSelfiePreviewUrl(preview);
    setSelfieScanning(true);

    try {
      const descriptor = await extractPrimarySelfieDescriptor(file);
      if (!descriptor) {
        setSelfieMatches(null);
        setSelfiePreviewUrl(null);
        showToast("No clear face found in your selfie. Try a clear front-facing photo.");
        return;
      }

      if (isLiveSupabase && hasMorePhotos) {
        const allIndexed = await fetchAllFaceIndexedPhotos({
          eventId: selectedEventId,
          photographerId: selectedPhotographerId
        });
        const nonArchived = allIndexed.filter(
          (row) => eventById.get(row.event_id)?.status !== "archived"
        );

        if (nonArchived.length === 0) {
          setSelfieMatches(null);
          setSelfiePreviewUrl(null);
          showToast("No race photos have been face-indexed yet — try searching by bib #!");
          return;
        }

        const idMatches = matchFaceDescriptorIds(descriptor, nonArchived);
        if (idMatches.length === 0) {
          setSelfieMatches([]);
          showToast("No face matches found across all indexed photos. Try another selfie or search by bib #.");
          return;
        }

        const localById = new Map(photos.map((p) => [p.id, p]));
        const missingIds = idMatches
          .map((m) => m.id)
          .filter((id) => !localById.has(id));

        if (missingIds.length > 0) {
          const fetchedRows = await fetchPhotosByIds(missingIds);
          if (fetchedRows.length > 0) {
            mergePhotos(fetchedRows);
            for (const row of fetchedRows) {
              localById.set(row.id, row);
            }
          }
        }

        const fullMatches: FaceMatchResult[] = [];
        for (const m of idMatches) {
          const photo = localById.get(m.id);
          if (photo) {
            fullMatches.push({ photo, distance: m.distance, similarity: m.similarity });
          }
        }

        setSelfieMatches(fullMatches);
        showToast(
          fullMatches.length > 0
            ? `Found ${fullMatches.length} match${fullMatches.length === 1 ? "" : "es"} across all indexed photos!`
            : "No face matches found. Try another selfie or search by bib #."
        );
        return;
      }

      const hasIndexedPhotos = baseFilteredPhotos.some(
        (p) => Array.isArray(p.face_descriptors) && p.face_descriptors.length > 0
      );
      if (!hasIndexedPhotos) {
        setSelfieMatches(null);
        setSelfiePreviewUrl(null);
        showToast("No race photos have been face-indexed yet — try searching by bib #!");
        return;
      }

      const matches = matchPhotosByFace(descriptor, baseFilteredPhotos);
      setSelfieMatches(matches);
      showToast(
        matches.length > 0
          ? `Found ${matches.length} matching photo(s) from your selfie!`
          : "No close face matches found. Try another selfie or search by bib #."
      );
    } finally {
      setSelfieScanning(false);
    }
  }

  function clearSelfieFilter() {
    setSelfieMatches(null);
    setSelfiePreviewUrl(null);
  }

  async function openPhotoById(photoId: string) {
    const existing = photos.find((p) => p.id === photoId);
    if (existing) {
      setModalInitialPaymentMode(null);
      setActivePhoto(existing);
      return;
    }
    const fetched = await fetchPhotoById(photoId);
    if (fetched) {
      mergePhotos([fetched]);
      setModalInitialPaymentMode(null);
      setActivePhoto(fetched);
    } else {
      showToast("Photo could not be found (it may have been deleted).");
    }
  }

  const runnerOfWeekInfo = useMemo(() => {
    const active = photos.filter((p) => eventById.get(p.event_id)?.status !== "archived");
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const recent = active.filter((p) => {
      const ts = p.created_at ? Date.parse(p.created_at) : NaN;
      return Number.isFinite(ts) && ts >= sevenDaysAgo;
    });

    const isWeekly = serverLeaderboard.length > 0 || recent.length > 0;
    const pool = recent.length > 0 ? recent : active;
    const inMemoryById = new Map(photos.map((p) => [p.id, p]));

    const candidateMap = new Map<
      string,
      {
        id: string;
        event_id: string;
        photographer_id: string;
        bib_number: string;
        preview_url: string;
        event_name: string | null;
        photographer_name: string | null;
        photographer_handle: string | null;
        votes: number;
        created_at: string;
      }
    >();

    for (const row of serverLeaderboard) {
      const localPhoto = inMemoryById.get(row.id);
      const localVotes = localPhoto?.votes ?? 0;
      candidateMap.set(row.id, {
        id: row.id,
        event_id: row.event_id,
        photographer_id: row.photographer_id,
        bib_number: row.bib_number,
        preview_url: row.preview_url,
        event_name: row.event_name,
        photographer_name: row.photographer_name,
        photographer_handle: row.photographer_handle,
        votes: Math.max(row.display_votes, localVotes),
        created_at: row.created_at
      });
    }

    for (const p of pool) {
      if (p.votes <= 0) continue;
      const existing = candidateMap.get(p.id);
      if (existing) {
        if (p.votes > existing.votes) {
          existing.votes = p.votes;
        }
        continue;
      }
      const pg = photographerById.get(p.photographer_id);
      candidateMap.set(p.id, {
        id: p.id,
        event_id: p.event_id,
        photographer_id: p.photographer_id,
        bib_number: p.bib_numbers[0] ?? "0000",
        preview_url: p.preview_url,
        event_name: eventById.get(p.event_id)?.name ?? null,
        photographer_name: pg?.name ?? null,
        photographer_handle: pg?.handle ?? null,
        votes: p.votes,
        created_at: p.created_at ?? ""
      });
    }

    const sortedVoted = Array.from(candidateMap.values())
      .filter((item) => item.votes > 0)
      .sort((a, b) => {
        if (b.votes !== a.votes) return b.votes - a.votes;
        const aTs = a.created_at ? Date.parse(a.created_at) : 0;
        const bTs = b.created_at ? Date.parse(b.created_at) : 0;
        return bTs - aTs;
      })
      .slice(0, 5);

    const fallbackTop = [...pool].sort((a, b) => {
      if (b.votes !== a.votes) return b.votes - a.votes;
      const aTs = a.created_at ? Date.parse(a.created_at) : 0;
      const bTs = b.created_at ? Date.parse(b.created_at) : 0;
      return bTs - aTs;
    })[0];

    const spotlight =
      sortedVoted[0] ??
      (fallbackTop
        ? {
            id: fallbackTop.id,
            event_id: fallbackTop.event_id,
            photographer_id: fallbackTop.photographer_id,
            bib_number: fallbackTop.bib_numbers[0] ?? "0000",
            preview_url: fallbackTop.preview_url,
            event_name: eventById.get(fallbackTop.event_id)?.name ?? null,
            photographer_name: photographerById.get(fallbackTop.photographer_id)?.name ?? null,
            photographer_handle: photographerById.get(fallbackTop.photographer_id)?.handle ?? null,
            votes: fallbackTop.votes,
            created_at: fallbackTop.created_at ?? ""
          }
        : null);

    if (!spotlight) return null;

    const topVotes = sortedVoted[0]?.votes ?? 0;
    const firstPlaceCount = sortedVoted.filter((p) => p.votes === topVotes).length;

    const leaderboard = sortedVoted.map((entry, index) => {
      const rank =
        index > 0 && sortedVoted[index - 1].votes === entry.votes
          ? sortedVoted.findIndex((p) => p.votes === entry.votes) + 1
          : index + 1;
      const gapToFirst = Math.max(0, topVotes - entry.votes);
      return {
        entry,
        rank,
        gapToFirst,
        isTiedForFirst: topVotes > 0 && entry.votes === topVotes && firstPlaceCount > 1
      };
    });

    return { spotlight, isWeekly, leaderboard };
  }, [photos, eventById, photographerById, serverLeaderboard]);

  const runnerOfWeek = runnerOfWeekInfo?.spotlight ?? null;

  const exactBibMatches = useMemo(() => {
    const q = search.trim().replace(/^#/, "").toLowerCase();
    if (!q) return [];
    return photos.filter(
      (p) =>
        eventById.get(p.event_id)?.status !== "archived" &&
        p.bib_numbers.some((b) => b.toLowerCase() === q)
    );
  }, [photos, search, eventById]);

  const paidBundleMatches = useMemo(
    () =>
      exactBibMatches.filter((p) => {
        const ev = eventById.get(p.event_id);
        return (
          (ev?.allow_paid_unlocks ?? true) &&
          !ev?.free_hires_download &&
          !unlockedPhotoIds.includes(p.id)
        );
      }),
    [exactBibMatches, eventById, unlockedPhotoIds]
  );

  const hasActiveFilter = Boolean(
    search.trim() ||
      selectedEventId !== "all" ||
      selectedPhotographerId !== "all" ||
      selfieMatches !== null
  );

  const resultPhotographers = useMemo(() => {
    const seen = new Set<string>();
    const list: (typeof photographers)[number][] = [];
    for (const p of filteredPhotos) {
      if (seen.has(p.photographer_id)) continue;
      seen.add(p.photographer_id);
      const pg = photographerById.get(p.photographer_id);
      if (pg) list.push(pg);
    }
    return list;
  }, [filteredPhotos, photographerById]);

  const activePhotoIndex = useMemo(() => {
    if (!activePhoto) return -1;
    return filteredPhotos.findIndex((p) => p.id === activePhoto.id);
  }, [activePhoto, filteredPhotos]);

  const totalUploadedPhotos = useMemo(() => {
    if (photoStats.length > 0) {
      return photoStats.filter(
        (p) => eventById.get(p.event_id)?.status !== "archived"
      ).length;
    }
    return totalPhotosCount ?? filteredPhotos.length;
  }, [photoStats, eventById, totalPhotosCount, filteredPhotos.length]);

  async function handleDownloadAll() {
    if (bulkDownloading || !filteredPhotos.length) return;
    cancelBulkRef.current = false;
    setBulkDownloading(true);
    setBulkProgress({ done: 0, total: filteredPhotos.length });

    let succeeded = 0;
    try {
      for (let i = 0; i < filteredPhotos.length; i += 1) {
        if (cancelBulkRef.current) break;
        const p = filteredPhotos[i];
        const ev = eventById.get(p.event_id);
        const pgName = photographerById.get(p.photographer_id)?.name ?? "Crew";
        const primaryBib = p.bib_numbers[0] ?? "Photo";
        const safeBib = primaryBib.replace(/[^a-zA-Z0-9_-]/g, "");
        const unlocked = unlockedPhotoIds.includes(p.id);
        const canFreeHiRes = Boolean(ev?.free_hires_download && p.original_path);
        const isBaked = isBakedPreviewUrl(p.preview_url);
        const diagonalLabel =
          settings.brand_name.replace(/^team\s+/i, "").trim().toUpperCase() ||
          "BICOLANO RUNNER";

        try {
          if (isLiveSupabase && (canFreeHiRes || (unlocked && p.original_path))) {
            await triggerDirectDownload(
              `/api/hires/download?photoId=${encodeURIComponent(p.id)}`,
              `BicolanoRunner_Bib${safeBib}_HiRes_${i + 1}.jpg`
            );
          } else {
            await downloadWatermarkedImage(
              p.preview_url,
              pgName,
              `BicolanoRunner_Bib${safeBib}_${i + 1}.jpg`,
              !unlocked && settings.watermark_enabled,
              {
                withDiagonalWatermark: true,
                diagonalText: diagonalLabel,
                eventName: ev?.watermark_text || ev?.name,
                eventLogoUrl: ev?.watermark_logo_url,
                alreadyBaked: isBaked
              }
            );
          }
          if (!unlocked) {
            setPhotos((prev) =>
              prev.map((item) =>
                item.id === p.id
                  ? { ...item, free_downloads: item.free_downloads + 1 }
                  : item
              )
            );
            setPhotoStats((prev) =>
              prev.map((item) =>
                item.id === p.id
                  ? { ...item, free_downloads: item.free_downloads + 1 }
                  : item
              )
            );
            void recordPhotoDownload(p.id);
          }
          succeeded += 1;
        } catch {
          // Continue downloading remaining photos
        }

        setBulkProgress({ done: i + 1, total: filteredPhotos.length });
        // Slight pause so mobile browsers don't drop back-to-back downloads
        if (i < filteredPhotos.length - 1 && !cancelBulkRef.current) {
          await new Promise((resolve) => setTimeout(resolve, 450));
        }
      }

      if (cancelBulkRef.current) {
        showToast(`Stopped after ${succeeded} photo(s).`);
      } else {
        showToast(
          `Downloaded ${succeeded} photo${succeeded === 1 ? "" : "s"}! Support the crew via GCash below.`
        );
      }
    } finally {
      setBulkDownloading(false);
    }
  }

  const selectedEventObj =
    selectedEventId !== "all" ? eventById.get(selectedEventId) : undefined;

  return (
    <div className="space-y-6">
      {/* Official Hero Banner */}
      <section className="rounded-2xl border overflow-hidden br-surface">
        <div className="relative overflow-hidden" style={{ backgroundColor: "#070709" }}>
          <img
            src="/images/banner.jpg"
            alt="Team Bicolano Runner official banner"
            className="w-full h-36 sm:h-48 object-cover object-center opacity-90"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(180deg, rgba(9,9,11,0.12) 0%, rgba(9,9,11,0.58) 60%, rgba(9,9,11,0.96) 100%)"
            }}
          />
          <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6">
            <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-white">
              Find your finish-line photos in seconds
            </h1>
            <p className="text-sm text-zinc-200 mt-1">
              Search by bib number or selfie — free downloads or support our crew via GCash.
            </p>
          </div>
        </div>
      </section>

      {/* Frozen (Sticky) Bib Search & Selfie Bar */}
      <div
        className="sticky top-[104px] sm:top-[68px] z-20 rounded-2xl border p-2.5 sm:p-3.5 br-surface-flat backdrop-blur-md shadow-md"
        style={{ borderColor: "var(--br-border)" }}
      >
        <div className="flex items-end gap-2 md:grid md:grid-cols-12 md:gap-3">
          <div className="flex-1 min-w-0 md:col-span-4">
            <label
              htmlFor="bib-search-input"
              className="hidden md:block text-sm font-semibold mb-1.5"
            >
              AI Bib Number or Photographer Search
            </label>
            <div className="relative flex items-center">
              <input
                id="bib-search-input"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search bib #, event, or crew..."
                className="w-full rounded-xl border px-3 py-2 sm:px-3.5 sm:py-2.5 pr-14 text-sm focus:outline-none focus:ring-2"
                style={{
                  backgroundColor: "var(--br-bg)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2 px-2 py-1 rounded-lg text-xs font-semibold"
                  style={{
                    backgroundColor: "var(--br-surface-2)",
                    color: "var(--br-muted)"
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="hidden md:block md:col-span-3">
            <label htmlFor="event-filter" className="block text-sm font-semibold mb-1.5">
              Event
            </label>
            <select
              id="event-filter"
              value={selectedEventId}
              onChange={(e) => setSelectedEventId(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5 text-sm"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            >
              <option value="all">All Events</option>
              {publishedEvents.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}
                </option>
              ))}
            </select>
          </div>

          <div className="hidden md:block md:col-span-2">
            <label htmlFor="pg-filter" className="block text-sm font-semibold mb-1.5">
              Photographer
            </label>
            <select
              id="pg-filter"
              value={selectedPhotographerId}
              onChange={(e) => setSelectedPhotographerId(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5 text-sm"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            >
              <option value="all">All Photographers</option>
              {activeCrew.map((pg) => (
                <option key={pg.id} value={pg.id}>
                  {pg.name}
                </option>
              ))}
            </select>
          </div>

          <div className="shrink-0 md:col-span-3">
            <span className="hidden md:block text-sm font-semibold mb-1.5">
              Selfie Match (Private)
            </span>
            {selfieScanning ? (
              <div
                className="inline-flex md:w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 sm:py-2.5 text-xs sm:text-sm font-bold opacity-70"
                style={{
                  backgroundColor: "var(--br-surface-2)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline">Scanning Face...</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 md:grid md:grid-cols-2 md:gap-2">
                <label
                  title="Take Selfie"
                  aria-label="Take Selfie"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 sm:py-2.5 text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap transition-colors"
                  style={{
                    backgroundColor:
                      selfieMatches !== null ? "var(--br-green)" : "var(--br-surface-2)",
                    borderColor:
                      selfieMatches !== null ? "var(--br-green)" : "var(--br-border)",
                    color: selfieMatches !== null ? "#FFFFFF" : "var(--br-text)"
                  }}
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span className="hidden md:inline">Take Selfie</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="user"
                    className="hidden"
                    onChange={handleSelfieUpload}
                    disabled={selfieScanning}
                  />
                </label>

                <label
                  title="Upload Selfie Photo"
                  aria-label="Upload Selfie Photo"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 sm:py-2.5 text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap transition-colors"
                  style={{
                    backgroundColor: "var(--br-surface-2)",
                    borderColor: "var(--br-border)",
                    color: "var(--br-text)"
                  }}
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span className="hidden md:inline">Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleSelfieUpload}
                    disabled={selfieScanning}
                  />
                </label>
              </div>
            )}
          </div>
        </div>

        {bibSearching && !selfieScanning && (
          <div className="mt-2 text-[11px] br-muted">
            Searching all uploaded photos...
          </div>
        )}

        {(selfiePreviewUrl || selfieMatches !== null) && (
          <div
            className="mt-2.5 rounded-xl border px-3 py-2 flex items-center justify-between gap-2.5"
            style={{
              backgroundColor: "var(--br-bg)",
              borderColor: "var(--br-green)"
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {selfiePreviewUrl && (
                <img
                  src={selfiePreviewUrl}
                  alt="Your selfie"
                  className="w-8 h-8 rounded-full object-cover border shrink-0"
                  style={{ borderColor: "var(--br-border)" }}
                />
              )}
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold truncate">
                  {selfieScanning
                    ? "Scanning all race photos..."
                    : `Found ${filteredPhotos.length} face match${filteredPhotos.length === 1 ? "" : "es"}`}
                </div>
                <div className="hidden sm:block text-[11px] br-muted truncate">
                  Private on-device scan &mdash; your selfie is never uploaded.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={clearSelfieFilter}
              className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold shrink-0"
              style={{
                backgroundColor: "var(--br-surface-2)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            >
              Clear Selfie
            </button>
          </div>
        )}
      </div>

      {/* Filters & Quick-Tap Bib Card */}
      <div className="rounded-2xl border p-3.5 sm:p-4 space-y-3 br-surface-flat">
        <div className="grid grid-cols-2 gap-2.5 md:hidden">
          <div>
            <label htmlFor="event-filter-mobile" className="block text-xs font-semibold mb-1">
              Event
            </label>
            <select
              id="event-filter-mobile"
              value={selectedEventId}
              onChange={(e) => setSelectedEventId(e.target.value)}
              className="w-full rounded-xl border px-2.5 py-2 text-xs"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            >
              <option value="all">All Events</option>
              {publishedEvents.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="pg-filter-mobile" className="block text-xs font-semibold mb-1">
              Photographer
            </label>
            <select
              id="pg-filter-mobile"
              value={selectedPhotographerId}
              onChange={(e) => setSelectedPhotographerId(e.target.value)}
              className="w-full rounded-xl border px-2.5 py-2 text-xs"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            >
              <option value="all">All Photographers</option>
              {activeCrew.map((pg) => (
                <option key={pg.id} value={pg.id}>
                  {pg.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs sm:text-sm font-medium br-muted">Quick-tap bib:</span>
          {quickBibs.map((bib) => (
            <button
              key={bib}
              type="button"
              onClick={() => {
                setSearch(bib);
                setSelectedEventId("all");
                setSelectedPhotographerId("all");
                clearSelfieFilter();
              }}
              className="px-3 py-1 rounded-lg border text-xs sm:text-sm font-bold br-tabular transition-colors"
              style={{
                backgroundColor: "var(--br-surface-2)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            >
              #{bib}
            </button>
          ))}
        </div>

        {selectedEventObj?.co_sponsor_logo_url && (
          <div
            className="flex items-center gap-3 pt-3 border-t text-xs br-muted"
            style={{ borderColor: "var(--br-border)" }}
          >
            <span>Event Co-Organizer / Partner:</span>
            <img
              src={selectedEventObj.co_sponsor_logo_url}
              alt={`${selectedEventObj.name} partner logo`}
              className="h-8 object-contain rounded"
            />
          </div>
        )}
      </div>

      {/* Dynamic Bib Race Bundle Callout (only for paid, non-free-Hi-Res events) */}
      {paidBundleMatches.length >= 2 && (
        <div
          className="rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          style={{
            backgroundColor: "var(--br-card)",
            borderColor: "var(--br-gold)"
          }}
        >
          <div>
            <div className="text-sm sm:text-base font-bold">
              Found {paidBundleMatches.length} shots for Bib #{search.replace(/^#/, "")}
            </div>
            <p className="text-sm br-muted">
              Unlock all {paidBundleMatches.length} clean High-Res originals for{" "}
              {formatPeso(settings.bundle_price)}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setModalInitialPaymentMode("bib_bundle");
              setActivePhoto(paidBundleMatches[0]);
            }}
            className="px-4 py-2.5 rounded-xl text-sm font-bold shrink-0 br-btn-gold br-tabular"
          >
            Unlock Bundle ({formatPeso(settings.bundle_price)})
          </button>
        </div>
      )}

      {/* Official Validated Runner of the Week Winner Announcement */}
      {officialWinner && (
        <div
          className="rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          style={{
            backgroundColor: "var(--br-card)",
            borderColor: "var(--br-gold)"
          }}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            {officialWinner.photo_preview_url && (
              <img
                src={getThumbUrl(officialWinner.photo_preview_url)}
                alt={`Official Runner of the Week Bib ${officialWinner.bib_number}`}
                className="w-16 h-20 rounded-xl object-cover object-top shrink-0 border"
                style={{ borderColor: "var(--br-gold)" }}
              />
            )}
            <div className="min-w-0 space-y-0.5">
              <div
                className="text-xs font-extrabold tracking-wide uppercase"
                style={{ color: "var(--br-gold-text)" }}
              >
                Official Runner of the Week · Verified ✓
              </div>
              <div className="text-base sm:text-lg font-extrabold truncate">
                Bib #{officialWinner.bib_number}
                {officialWinner.event_name ? ` · ${officialWinner.event_name}` : ""}
              </div>
              <div className="text-xs sm:text-sm br-muted br-tabular">
                <strong className="font-bold" style={{ color: "var(--br-green-text)" }}>
                  {officialWinner.verified_votes} verified{" "}
                  {officialWinner.verified_votes === 1 ? "vote" : "votes"}
                </strong>
                {officialWinner.photographer_name
                  ? ` · Shot by ${officialWinner.photographer_name}${
                      officialWinner.photographer_handle
                        ? ` (${officialWinner.photographer_handle})`
                        : ""
                    }`
                  : ""}
              </div>
              <div className="text-[11px] br-muted">
                Week {officialWinner.week_start} to {officialWinner.week_end}
                {officialWinner.validated_by
                  ? ` · Validated by ${officialWinner.validated_by}`
                  : ""}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              const target = photos.find((p) => p.id === officialWinner.photo_id);
              if (target) {
                setModalInitialPaymentMode(null);
                setActivePhoto(target);
                return;
              }
              const fetched = await fetchPhotoById(officialWinner.photo_id);
              if (fetched) {
                mergePhotos([fetched]);
                setModalInitialPaymentMode(null);
                setActivePhoto(fetched);
              } else {
                showToast("Winning photo could not be found (it may have been deleted).");
              }
            }}
            className="px-4 py-2.5 rounded-xl text-sm font-bold shrink-0 br-btn-gold"
          >
            View Winner
          </button>
        </div>
      )}

      {/* Sponsor + Runner of the Week Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {settings.sponsor_active && (
          <div className="rounded-2xl border p-4 flex items-center justify-between gap-4 br-surface-flat">
            <div className="space-y-1 min-w-0">
              <div className="text-xs font-semibold br-muted">Featured Bicol Race Partner</div>
              <div className="text-sm sm:text-base font-bold">{settings.sponsor_title}</div>
              <p className="text-sm br-muted">{settings.sponsor_body}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (typeof navigator !== "undefined" && navigator.clipboard) {
                  void navigator.clipboard.writeText(settings.sponsor_code);
                }
                showToast(`Promo code ${settings.sponsor_code} copied!`);
              }}
              className="px-3.5 py-2 rounded-xl border text-sm font-semibold shrink-0 transition-colors"
              style={{
                backgroundColor: "var(--br-surface-2)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            >
              Claim Perk
            </button>
          </div>
        )}

        {runnerOfWeek && runnerOfWeekInfo && (() => {
          const spotlightPg = photographerById.get(runnerOfWeek.photographer_id);
          const leaderboard = runnerOfWeekInfo.leaderboard;
          const showLeaderboardToggle = leaderboard.length >= 2;
          const spotlightName = runnerOfWeek.photographer_name ?? spotlightPg?.name ?? "Crew";
          const spotlightHandle = runnerOfWeek.photographer_handle ?? spotlightPg?.handle ?? null;
          const spotlightEvent =
            runnerOfWeek.event_name ?? eventById.get(runnerOfWeek.event_id)?.name ?? "Race Event";
          return (
            <div className="rounded-2xl border p-4 space-y-3 br-surface-flat">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <img
                    src={getThumbUrl(runnerOfWeek.preview_url)}
                    alt={`Runner of the Week Bib ${runnerOfWeek.bib_number}`}
                    loading="lazy"
                    className="w-14 h-16 rounded-xl object-cover object-top shrink-0 border"
                    style={{ borderColor: "var(--br-border)" }}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold" style={{ color: "var(--br-gold-text)" }}>
                      {runnerOfWeekInfo.isWeekly
                        ? "Runner of the Week · Last 7 Days"
                        : "Top Voted Photo"}{" "}
                      · <span className="br-tabular">{runnerOfWeek.votes}</span>{" "}
                      {runnerOfWeek.votes === 1 ? "vote" : "votes"}
                    </div>
                    <div className="text-sm sm:text-base font-bold truncate">
                      Bib #{runnerOfWeek.bib_number} at {spotlightEvent}
                    </div>
                    <div className="text-xs sm:text-sm br-muted truncate">
                      Shot by{" "}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPhotographerId(runnerOfWeek.photographer_id);
                          setSelectedEventId("all");
                          setSearch("");
                          clearSelfieFilter();
                          showToast(`Showing photos by ${spotlightName}`);
                        }}
                        className="font-semibold hover:underline"
                        style={{ color: "var(--br-text)" }}
                      >
                        {spotlightName}
                        {spotlightHandle ? ` (${spotlightHandle})` : ""}
                      </button>
                    </div>
                    <div className="text-[11px] br-muted mt-0.5">
                      Weekly cutoff: <span className="font-semibold">Sunday, 8:00 PM PHT</span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void openPhotoById(runnerOfWeek.id);
                  }}
                  className="px-3.5 py-2 rounded-xl text-sm font-bold shrink-0 br-btn-primary"
                >
                  View &amp; Vote
                </button>
              </div>

              {showLeaderboardToggle && (
                <div className="pt-2 border-t" style={{ borderColor: "var(--br-border)" }}>
                  <button
                    type="button"
                    onClick={() => setLeaderboardOpen((prev) => !prev)}
                    aria-expanded={leaderboardOpen}
                    className="w-full flex items-center justify-between gap-2 text-xs font-semibold py-1 hover:opacity-80 transition-opacity"
                    style={{ color: "var(--br-text)" }}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Trophy className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--br-gold-text)" }} />
                      <span>
                        Live Leaderboard (Top {leaderboard.length})
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 br-muted">
                      <span>{leaderboardOpen ? "Hide" : "View standings"}</span>
                      {leaderboardOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </span>
                  </button>

                  {leaderboardOpen && (
                    <div className="mt-2 space-y-1.5">
                      {leaderboard.map((item) => {
                        const row = item.entry;
                        const pg = photographerById.get(row.photographer_id);
                        const pgName = row.photographer_name ?? pg?.name ?? "Crew";
                        const pgHandle = row.photographer_handle ?? pg?.handle ?? null;
                        const gapLabel = item.isTiedForFirst
                          ? "Tied for #1"
                          : item.gapToFirst === 0
                            ? "Leading"
                            : item.gapToFirst === 1
                              ? "1 vote to #1"
                              : `${item.gapToFirst} votes to #1`;

                        return (
                          <div
                            key={row.id}
                            className="flex items-center justify-between gap-2.5 rounded-xl border px-2.5 py-2"
                            style={{
                              backgroundColor: "var(--br-surface-2)",
                              borderColor: "var(--br-border)"
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                void openPhotoById(row.id);
                              }}
                              className="flex items-center gap-2.5 min-w-0 text-left flex-1 hover:opacity-90 transition-opacity"
                            >
                              <span
                                className="w-6 text-xs font-bold shrink-0 br-tabular"
                                style={{
                                  color: item.rank === 1 ? "var(--br-gold-text)" : "var(--br-muted)"
                                }}
                              >
                                #{item.rank}
                              </span>
                              <img
                                src={getThumbUrl(row.preview_url)}
                                alt={`Bib ${row.bib_number}`}
                                loading="lazy"
                                className="w-8 h-9 rounded-lg object-cover object-top shrink-0 border"
                                style={{ borderColor: "var(--br-border)" }}
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-bold truncate">
                                  Bib #{row.bib_number}
                                </div>
                                <div className="text-[11px] br-muted truncate">
                                  {pgName}
                                  {pgHandle ? ` (${pgHandle})` : ""}
                                </div>
                              </div>
                            </button>

                            <div className="text-right shrink-0">
                              <div className="text-xs font-bold br-tabular">
                                {row.votes} {row.votes === 1 ? "vote" : "votes"}
                              </div>
                              <div
                                className="text-[11px] font-medium br-tabular"
                                style={{
                                  color:
                                    item.gapToFirst === 0
                                      ? "var(--br-gold-text)"
                                      : "var(--br-muted)"
                                }}
                              >
                                {gapLabel}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      <p className="text-[11px] br-muted pt-1">
                        Preliminary live standings · Cutoff every Sunday 8:00 PM PHT · Final winner
                        verified by Team Bicolano Runner before announcement.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* Gallery Grid */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-base sm:text-lg font-bold">Race Gallery</h2>
          <span className="text-sm br-muted br-tabular">
            {totalUploadedPhotos > 0
              ? `${filteredPhotos.length} / ${totalUploadedPhotos} photos`
              : `${filteredPhotos.length} ${filteredPhotos.length === 1 ? "photo" : "photos"}`}
          </span>
        </div>

        {hasActiveFilter && filteredPhotos.length >= 2 && (
          <button
            type="button"
            onClick={() => setDownloadAllOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold br-btn-primary shrink-0 br-tabular"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Download All ({filteredPhotos.length})</span>
          </button>
        )}
      </div>

      {filteredPhotos.length === 0 ? (
        <div className="rounded-2xl border p-8 text-center space-y-2 br-surface-flat">
          <div className="text-sm font-bold">No photos matched that search</div>
          <p className="text-sm br-muted">
            {quickBibs.length
              ? `Try searching bib ${quickBibs.map((b) => `#${b}`).join(", ")}, or clear your filters.`
              : "Try a different bib number, photographer, or clear your filters."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredPhotos.map((p) => {
            const ev = eventById.get(p.event_id);
            const pgName = photographerById.get(p.photographer_id)?.name ?? "Crew";
            const unlocked = unlockedPhotoIds.includes(p.id);
            const bibLabel = p.bib_numbers.map((b) => `#${b}`).join(", ") || "Untagged";
            const isBaked = isBakedPreviewUrl(p.preview_url);
            const evWmLabel = ev?.watermark_text || ev?.name;
            const matchSimilarity = similarityById.get(p.id);
            const diagonalLabel =
              settings.brand_name.replace(/^team\s+/i, "").trim().toUpperCase() ||
              "BICOLANO RUNNER";

            return (
              <article
                key={p.id}
                onClick={() => setActivePhoto(p)}
                className="cursor-pointer rounded-2xl border overflow-hidden br-surface-flat br-card-hover"
              >
                <div className="relative overflow-hidden bg-black sm:aspect-[4/5] sm:flex sm:items-center sm:justify-center">
                  <img
                    src={getThumbUrl(p.preview_url)}
                    alt={`${ev?.name ?? "Race"} Bib ${bibLabel}`}
                    loading="lazy"
                    className="w-full h-auto block sm:h-full sm:object-contain"
                  />
                  {typeof matchSimilarity === "number" && (
                    <span
                      className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full text-xs font-bold text-white"
                      style={{ backgroundColor: "var(--br-green)" }}
                    >
                      {matchSimilarity}% Face Match
                    </span>
                  )}
                  {!unlocked && settings.watermark_enabled && !isBaked && (
                    <>
                      <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden">
                        <span
                          className="-rotate-[35deg] whitespace-nowrap font-extrabold tracking-widest uppercase text-white/40 text-lg sm:text-xl md:text-2xl"
                          style={{ textShadow: "0 2px 6px rgba(0, 0, 0, 0.32)" }}
                        >
                          {diagonalLabel}
                        </span>
                      </div>
                      <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 rounded-lg px-2 py-1 bg-black/75 backdrop-blur-sm border border-white/15 max-w-[85%]">
                        <img
                          src="/images/mascot.jpg"
                          alt="Bicolano Runner mascot"
                          className="w-5 h-5 rounded object-cover shrink-0"
                        />
                        <div className="text-[11px] leading-tight text-white truncate">
                          <div className="font-bold truncate">
                            Bicolano Runner{evWmLabel ? ` · ${evWmLabel}` : ""}
                          </div>
                          <div className="text-zinc-200 truncate">Shot by {pgName}</div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
                <div className="p-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold br-tabular">Bib {bibLabel}</span>
                    <span
                      className="text-xs font-semibold"
                      style={{ color: unlocked ? "var(--br-green-text)" : "var(--br-muted)" }}
                    >
                      {unlocked
                        ? "High-Res Unlocked"
                        : ev?.free_hires_download && p.original_path
                        ? "Free Hi-Res"
                        : "Free Preview"}
                    </span>
                  </div>
                  <div className="text-sm font-semibold truncate">{ev?.name ?? "Race Event"}</div>
                  <div className="text-xs br-muted truncate">
                    {p.km_marker} · {p.shot_time} · Shot by {pgName}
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
            Showing {photos.length}
            {totalPhotosCount !== null ? ` of ${totalPhotosCount}` : "+"} loaded photos
          </span>
        </div>
      )}

      {downloadAllOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="download-all-title"
        >
          <div className="rounded-2xl border max-w-lg w-full overflow-hidden br-surface my-auto">
            <div
              className="p-4 border-b flex items-center justify-between gap-3"
              style={{ borderColor: "var(--br-border)" }}
            >
              <div>
                <h2 id="download-all-title" className="text-base font-bold">
                  Download All {filteredPhotos.length} Photos
                </h2>
                <p className="text-xs br-muted mt-0.5">
                  Saves matching photos one by one (Clean Hi-Res when free/unlocked).
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (bulkDownloading) {
                    cancelBulkRef.current = true;
                  }
                  setDownloadAllOpen(false);
                }}
                className="p-2 rounded-lg border shrink-0"
                style={{
                  backgroundColor: "var(--br-surface-2)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
                aria-label="Close download dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              {bulkDownloading ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-sm font-bold br-tabular">
                    <span>
                      Downloading {bulkProgress.done} of {bulkProgress.total}...
                    </span>
                    <span className="text-xs br-muted">
                      {Math.round(
                        (bulkProgress.done / Math.max(1, bulkProgress.total)) * 100
                      )}
                      %
                    </span>
                  </div>
                  <div
                    className="w-full h-2.5 rounded-full overflow-hidden"
                    style={{ backgroundColor: "var(--br-surface-2)" }}
                  >
                    <div
                      className="h-full transition-all duration-300"
                      style={{
                        width: `${Math.round(
                          (bulkProgress.done / Math.max(1, bulkProgress.total)) * 100
                        )}%`,
                        backgroundColor: "var(--br-green)"
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      cancelBulkRef.current = true;
                    }}
                    className="w-full py-2 rounded-xl border text-xs font-bold"
                    style={{
                      backgroundColor: "var(--br-surface-2)",
                      borderColor: "var(--br-border)",
                      color: "var(--br-text)"
                    }}
                  >
                    Stop Downloads
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleDownloadAll()}
                  className="w-full py-2.5 px-4 rounded-xl text-sm font-bold br-btn-primary inline-flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Start Downloading All ({filteredPhotos.length})</span>
                </button>
              )}

              {/* Tip Photographer Option */}
              {resultPhotographers.length > 0 && (
                <div
                  className="rounded-xl border p-3.5 space-y-3"
                  style={{
                    backgroundColor: "var(--br-bg)",
                    borderColor: "var(--br-border)"
                  }}
                >
                  <div>
                    <div className="text-sm font-bold">
                      Tip {resultPhotographers.length === 1 ? resultPhotographers[0].name : "the Crew"} via GCash
                    </div>
                    <p className="text-xs br-muted mt-0.5">
                      Love your race shots? 100% of tips go directly to the photographer(s).
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    {resultPhotographers.map((pg) => {
                      const pgFirstPhoto = filteredPhotos.find(
                        (p) => p.photographer_id === pg.id
                      );
                      return (
                        <div
                          key={pg.id}
                          className="rounded-lg border p-3 flex items-center justify-between gap-3"
                          style={{
                            backgroundColor: "var(--br-card)",
                            borderColor: "var(--br-border)"
                          }}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-bold truncate">{pg.name}</div>
                            <div className="text-xs br-muted truncate">
                              GCash: {pg.gcash_number || settings.team_gcash_number}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                const num = pg.gcash_number || settings.team_gcash_number;
                                if (typeof navigator !== "undefined" && navigator.clipboard) {
                                  void navigator.clipboard.writeText(num);
                                }
                                showToast(`Copied ${pg.name}'s GCash #: ${num}`);
                              }}
                              className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold"
                              style={{
                                backgroundColor: "var(--br-surface-2)",
                                borderColor: "var(--br-border)",
                                color: "var(--br-text)"
                              }}
                            >
                              Copy #
                            </button>
                            {pgFirstPhoto && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDownloadAllOpen(false);
                                  setModalInitialPaymentMode("tip");
                                  setActivePhoto(pgFirstPhoto);
                                }}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-white"
                                style={{ backgroundColor: "var(--br-green)" }}
                              >
                                Send Tip
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <p className="text-[11px] br-muted">
                Tip: If your browser asks permission to download multiple files, tap{" "}
                <strong className="font-semibold">Allow</strong>.
              </p>
            </div>
          </div>
        </div>
      )}

      <PhotoModal
        photo={activePhoto}
        event={activePhoto ? eventById.get(activePhoto.event_id) : undefined}
        photographerName={
          activePhoto
            ? photographerById.get(activePhoto.photographer_id)?.name ?? "Crew"
            : "Crew"
        }
        initialPaymentMode={modalInitialPaymentMode}
        currentIndex={activePhotoIndex >= 0 ? activePhotoIndex : undefined}
        totalCount={filteredPhotos.length}
        onPrev={
          activePhotoIndex > 0
            ? () => {
                setModalInitialPaymentMode(null);
                setActivePhoto(filteredPhotos[activePhotoIndex - 1]);
              }
            : undefined
        }
        onNext={
          activePhotoIndex >= 0 && activePhotoIndex < filteredPhotos.length - 1
            ? () => {
                setModalInitialPaymentMode(null);
                setActivePhoto(filteredPhotos[activePhotoIndex + 1]);
              }
            : undefined
        }
        onClose={() => {
          setModalInitialPaymentMode(null);
          setActivePhoto(null);
        }}
      />
    </div>
  );
}

"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Camera, Upload } from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  formatPeso,
  getThumbUrl,
  isBakedPreviewUrl,
  searchPhotosInDatabase
} from "@/lib/data";
import {
  extractPrimarySelfieDescriptor,
  matchPhotosByFace,
  type FaceMatchResult
} from "@/lib/face-recognition";
import { PhotoModal } from "@/components/PhotoModal";
import type { RacePhoto } from "@/types/database";

export function GalleryView() {
  const {
    settings,
    photographers,
    events,
    photos,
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

  // Private on-device Selfie Face Search state
  const [selfiePreviewUrl, setSelfiePreviewUrl] = useState<string | null>(null);
  const [selfieScanning, setSelfieScanning] = useState<boolean>(false);
  const [selfieMatches, setSelfieMatches] = useState<FaceMatchResult[] | null>(null);

  useEffect(() => {
    return () => {
      if (selfiePreviewUrl) {
        URL.revokeObjectURL(selfiePreviewUrl);
      }
    };
  }, [selfiePreviewUrl]);

  useEffect(() => {
    if (!isLiveSupabase || !hasMorePhotos) return;
    const cleanBib = search.trim().replace(/^#/, "");
    const shouldQuery =
      /^\d+$/.test(cleanBib) ||
      selectedEventId !== "all" ||
      selectedPhotographerId !== "all";
    if (!shouldQuery) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      void searchPhotosInDatabase({
        bib: cleanBib,
        eventId: selectedEventId,
        photographerId: selectedPhotographerId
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

  const runnerOfWeek = useMemo(() => {
    const active = photos.filter((p) => eventById.get(p.event_id)?.status !== "archived");
    if (!active.length) return null;
    return [...active].sort((a, b) => b.votes - a.votes)[0];
  }, [photos, eventById]);

  const exactBibMatches = useMemo(() => {
    const q = search.trim().replace(/^#/, "").toLowerCase();
    if (!q) return [];
    return photos.filter(
      (p) =>
        eventById.get(p.event_id)?.status !== "archived" &&
        p.bib_numbers.some((b) => b.toLowerCase() === q)
    );
  }, [photos, search, eventById]);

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

        {(selfiePreviewUrl || selfieMatches !== null) && (
          <div
            className="rounded-xl border p-3 flex flex-wrap items-center justify-between gap-3"
            style={{
              backgroundColor: "var(--br-bg)",
              borderColor: "var(--br-green)"
            }}
          >
            <div className="flex items-center gap-3 min-w-0">
              {selfiePreviewUrl && (
                <img
                  src={selfiePreviewUrl}
                  alt="Your selfie"
                  className="w-10 h-10 rounded-full object-cover border shrink-0"
                  style={{ borderColor: "var(--br-border)" }}
                />
              )}
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold">
                  {selfieScanning
                    ? "Scanning race photos on your device..."
                    : `Found ${filteredPhotos.length} face match(es)`}
                </div>
                <div className="text-xs br-muted">
                  Private on-device scan &mdash; your selfie is never uploaded.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={clearSelfieFilter}
              className="px-3 py-1.5 rounded-lg border text-xs font-semibold shrink-0"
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

      {/* Dynamic Bib Race Bundle Callout */}
      {exactBibMatches.length >= 2 && (
        <div
          className="rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          style={{
            backgroundColor: "var(--br-card)",
            borderColor: "var(--br-gold)"
          }}
        >
          <div>
            <div className="text-sm sm:text-base font-bold">
              Found {exactBibMatches.length} shots for Bib #{search.replace(/^#/, "")}
            </div>
            <p className="text-sm br-muted">
              Open any matching photo to unlock all {exactBibMatches.length} High-Res originals for{" "}
              {formatPeso(settings.bundle_price)}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActivePhoto(exactBibMatches[0])}
            className="px-4 py-2.5 rounded-xl text-sm font-bold shrink-0 br-btn-gold br-tabular"
          >
            Unlock Bundle ({formatPeso(settings.bundle_price)})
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

        {runnerOfWeek && (
          <div className="rounded-2xl border p-4 flex items-center justify-between gap-4 br-surface-flat">
            <div className="flex items-center gap-3.5 min-w-0">
              <img
                src={getThumbUrl(runnerOfWeek.preview_url)}
                alt={`Runner of the Week Bib ${runnerOfWeek.bib_numbers[0] ?? ""}`}
                loading="lazy"
                className="w-14 h-16 rounded-xl object-cover object-top shrink-0 border"
                style={{ borderColor: "var(--br-border)" }}
              />
              <div className="min-w-0">
                <div className="text-xs font-bold" style={{ color: "var(--br-gold-text)" }}>
                  Runner of the Week · <span className="br-tabular">{runnerOfWeek.votes}</span> votes
                </div>
                <div className="text-sm sm:text-base font-bold truncate">
                  Bib #{runnerOfWeek.bib_numbers[0] ?? "0000"} at{" "}
                  {eventById.get(runnerOfWeek.event_id)?.name ?? "Race Event"}
                </div>
                <div className="text-sm br-muted truncate">
                  Shot by {photographerById.get(runnerOfWeek.photographer_id)?.name ?? "Crew"}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActivePhoto(runnerOfWeek)}
              className="px-3.5 py-2 rounded-xl text-sm font-bold shrink-0 br-btn-primary"
            >
              View &amp; Vote
            </button>
          </div>
        )}
      </div>

      {/* Gallery Grid */}
      <div className="flex items-center justify-between">
        <h2 className="text-base sm:text-lg font-bold">Race Gallery</h2>
        <span className="text-sm br-muted br-tabular">
          {filteredPhotos.length} {filteredPhotos.length === 1 ? "photo" : "photos"}
        </span>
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

      <PhotoModal
        photo={activePhoto}
        event={activePhoto ? eventById.get(activePhoto.event_id) : undefined}
        photographerName={
          activePhoto
            ? photographerById.get(activePhoto.photographer_id)?.name ?? "Crew"
            : "Crew"
        }
        onClose={() => setActivePhoto(null)}
      />
    </div>
  );
}

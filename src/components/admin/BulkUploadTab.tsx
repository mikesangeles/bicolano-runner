"use client";

import React, { useEffect, useState } from "react";
import { useApp } from "@/context/AppContext";
import { uploadFileToBucket } from "@/lib/data";
import { extractFaceDescriptors, preloadFaceModels } from "@/lib/face-recognition";
import {
  detectBibNumbersSmart,
  generateCleanHiResBlob,
  generateWatermarkedBlob
} from "@/lib/image-tools";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type { Photographer, RacePhoto } from "@/types/database";

interface StagedItem {
  id: string;
  file: File;
  previewSrc: string;
  bibsText: string;
  ocrStatus: "pending" | "scanning" | "done";
  ocrEngine?: "gemini" | "browser";
  faceDescriptors: number[][];
  faceStatus: "pending" | "scanning" | "done";
}

export function BulkUploadTab({ currentCrew }: { currentCrew: Photographer }) {
  const {
    events,
    photographers,
    settings,
    setPhotos,
    isLiveSupabase,
    showToast
  } = useApp();

  const isSuperAdmin = currentCrew.role === "super_admin";
  const publishedOrUpcoming = events.filter((e) => e.status !== "archived");

  const [selectedEventId, setSelectedEventId] = useState<string>(
    publishedOrUpcoming[0]?.id ?? ""
  );
  const [selectedPgId, setSelectedPgId] = useState<string>(currentCrew.id);
  const [kmMarker, setKmMarker] = useState<string>("Finish Line");
  const [shotTime, setShotTime] = useState<string>("06:30 AM");
  const [runOcr, setRunOcr] = useState<boolean>(true);
  const [runFaceIndex, setRunFaceIndex] = useState<boolean>(true);
  const [saveCleanHiRes, setSaveCleanHiRes] = useState<boolean>(false);
  const [includeDiagonalWm, setIncludeDiagonalWm] = useState<boolean>(true);
  const [staged, setStaged] = useState<StagedItem[]>([]);
  const [publishing, setPublishing] = useState<boolean>(false);
  const [faceModelFailed, setFaceModelFailed] = useState<boolean>(false);

  const diagonalLabel =
    settings.brand_name.replace(/^team\s+/i, "").trim().toUpperCase() ||
    "BICOLANO RUNNER";

  const effectiveEventId =
    selectedEventId && publishedOrUpcoming.some((e) => e.id === selectedEventId)
      ? selectedEventId
      : publishedOrUpcoming[0]?.id ?? "";

  const effectiveEvent = publishedOrUpcoming.find((e) => e.id === effectiveEventId);
  const effectivePgId = isSuperAdmin ? selectedPgId : currentCrew.id;
  const effectivePg =
    photographers.find((p) => p.id === effectivePgId) ?? currentCrew;

  useEffect(() => {
    if (!effectiveEvent) return;
    const needsCleanHiRes = Boolean(
      effectiveEvent.free_hires_download || effectiveEvent.allow_paid_unlocks
    );
    setSaveCleanHiRes(needsCleanHiRes);
  }, [
    effectiveEvent?.id,
    effectiveEvent?.free_hires_download,
    effectiveEvent?.allow_paid_unlocks
  ]);

  async function handleFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;

    const initial: StagedItem[] = files.map((file, idx) => ({
      id: `${Date.now()}-${idx}`,
      file,
      previewSrc: URL.createObjectURL(file),
      bibsText: "",
      ocrStatus: runOcr ? "scanning" : "done",
      faceDescriptors: [],
      faceStatus: runFaceIndex ? "scanning" : "done"
    }));

    setStaged((prev) => [...prev, ...initial]);
    e.target.value = "";

    const supabase = createBrowserSupabaseClient();
    const sessionToken = supabase
      ? (await supabase.auth.getSession()).data.session?.access_token ?? null
      : null;

    let canScanFaces = runFaceIndex;
    if (runFaceIndex) {
      const loaded = await preloadFaceModels();
      if (!loaded) {
        canScanFaces = false;
        setFaceModelFailed(true);
        const ids = new Set(initial.map((item) => item.id));
        setStaged((prev) =>
          prev.map((row) => (ids.has(row.id) ? { ...row, faceStatus: "done" } : row))
        );
        showToast(
          "Face detection model could not load. Check your connection or scan later in Manage Photos."
        );
      } else {
        setFaceModelFailed(false);
      }
    }

    if (runOcr || canScanFaces) {
      for (const item of initial) {
        const [ocrResult, facesResult] = await Promise.all([
          runOcr
            ? detectBibNumbersSmart(item.file, sessionToken)
            : Promise.resolve(null),
          canScanFaces
            ? extractFaceDescriptors(item.file)
            : Promise.resolve(null)
        ]);

        setStaged((prev) =>
          prev.map((row) =>
            row.id === item.id
              ? {
                  ...row,
                  bibsText: ocrResult ? ocrResult.bibs.join(", ") : row.bibsText,
                  ocrEngine: ocrResult?.engine,
                  ocrStatus: "done",
                  faceDescriptors: facesResult ?? row.faceDescriptors,
                  faceStatus: "done"
                }
              : row
          )
        );
      }
    }
  }

  function updateStagedBibs(id: string, value: string) {
    setStaged((prev) =>
      prev.map((row) => (row.id === id ? { ...row, bibsText: value } : row))
    );
  }

  async function rescanStagedBib(id: string) {
    const target = staged.find((row) => row.id === id);
    if (!target) return;

    setStaged((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ocrStatus: "scanning" } : row))
    );

    const supabase = createBrowserSupabaseClient();
    const sessionToken = supabase
      ? (await supabase.auth.getSession()).data.session?.access_token ?? null
      : null;

    const detected = await detectBibNumbersSmart(target.file, sessionToken);
    setStaged((prev) =>
      prev.map((row) =>
        row.id === id
          ? {
              ...row,
              bibsText: detected.bibs.length ? detected.bibs.join(", ") : row.bibsText,
              ocrEngine: detected.engine,
              ocrStatus: "done"
            }
          : row
      )
    );
    showToast(
      detected.bibs.length
        ? `Detected bib(s)${
            detected.engine === "gemini" ? " via AI" : ""
          }: #${detected.bibs.join(", #")}`
        : "No bib detected — enter manually"
    );
  }

  function removeStaged(id: string) {
    setStaged((prev) => prev.filter((row) => row.id !== id));
  }

  async function handlePublishBatch() {
    if (!staged.length || !effectiveEventId || publishing) return;
    const stillScanning = staged.filter(
      (item) => item.ocrStatus === "scanning" || item.faceStatus === "scanning"
    ).length;
    if (stillScanning > 0 && typeof window !== "undefined") {
      const proceed = window.confirm(
        `${stillScanning} photo(s) are still scanning for bibs or faces. Publishing now will skip unfinished scans for those photos. Publish anyway?`
      );
      if (!proceed) return;
    }
    setPublishing(true);

    try {
      const supabase = createBrowserSupabaseClient();
      const createdRows: RacePhoto[] = [];
      const eventWmText = effectiveEvent?.watermark_text || effectiveEvent?.name;
      const eventWmLogo = effectiveEvent?.watermark_logo_url ?? null;

      for (const item of staged) {
        const bibs = item.bibsText
          .split(/[\s,]+/)
          .map((s) => s.replace(/^#/, "").trim())
          .filter(Boolean);

        const wmOptions = {
          withWatermark: settings.watermark_enabled,
          withDiagonalWatermark: settings.watermark_enabled && includeDiagonalWm,
          diagonalText: diagonalLabel,
          eventName: eventWmText,
          eventLogoUrl: eventWmLogo
        };

        const [watermarkedBlob, thumbBlob] = await Promise.all([
          generateWatermarkedBlob(item.file, effectivePg.name, {
            ...wmOptions,
            maxWidth: 1200,
            quality: 0.76
          }),
          generateWatermarkedBlob(item.file, effectivePg.name, {
            ...wmOptions,
            maxWidth: 480,
            quality: 0.72
          })
        ]);

        const safeName = `${Date.now()}_${item.file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
        let previewUrl = URL.createObjectURL(watermarkedBlob);
        let originalPath: string | null = saveCleanHiRes ? `local-hires/${safeName}` : null;

        if (supabase && isLiveSupabase) {
          const previewPath = `events/${effectiveEventId}/${effectivePg.id}/${safeName}`;
          const [uploadedUrl, uploadedThumbUrl] = await Promise.all([
            uploadFileToBucket("race-photos", previewPath, watermarkedBlob),
            uploadFileToBucket("race-photos", `thumbs/${previewPath}`, thumbBlob).catch(
              () => null
            )
          ]);
          if (uploadedUrl) {
            previewUrl = uploadedThumbUrl
              ? `${uploadedUrl}${uploadedUrl.includes("?") ? "&" : "?"}thumb=1`
              : uploadedUrl;
          }

          originalPath = null;
          if (saveCleanHiRes) {
            const cleanBlob = await generateCleanHiResBlob(item.file);
            originalPath = await uploadFileToBucket(
              "originals",
              previewPath,
              cleanBlob
            );
          }
        }

        const payload = {
          event_id: effectiveEventId,
          photographer_id: effectivePg.id,
          bib_numbers: bibs,
          km_marker: kmMarker.trim() || "Finish Line",
          shot_time: shotTime.trim() || "06:30 AM",
          preview_url: previewUrl,
          original_path: originalPath,
          face_descriptors: item.faceDescriptors,
          votes: 0,
          free_downloads: 0
        };

        if (supabase && isLiveSupabase) {
          const { data, error } = await supabase
            .from("photos")
            .insert(payload)
            .select("*")
            .single();
          if (error) throw new Error(error.message);
          if (data) createdRows.push(data as RacePhoto);
        } else {
          createdRows.push({
            ...payload,
            id: `local-photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            created_at: new Date().toISOString()
          });
        }
      }

      setPhotos((prev) => [...createdRows, ...prev]);
      setStaged([]);
      showToast(`Published ${createdRows.length} photo(s) by ${effectivePg.name}!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="rounded-2xl border p-5 space-y-5 br-surface-flat">
      <div>
        <h2 className="text-base font-bold">
          Bulk Race Upload + Event Watermark + Bib &amp; Face AI
        </h2>
        <p className="text-sm br-muted mt-0.5">
          Watermarked previews are stamped with the event name/logo, faces are indexed privately in your browser, and clean Hi-Res originals are stored safely in the private vault.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label htmlFor="up-event" className="block text-xs font-semibold mb-1">
            Race Event
          </label>
          <select
            id="up-event"
            value={effectiveEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
            className="w-full rounded-xl border px-3 py-2 text-sm"
            style={{
              backgroundColor: "var(--br-bg)",
              borderColor: "var(--br-border)",
              color: "var(--br-text)"
            }}
          >
            {publishedOrUpcoming.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.name}
              </option>
            ))}
          </select>
          {effectiveEvent && (
            <div className="text-[11px] br-muted mt-1 truncate">
              WM: {effectiveEvent.watermark_text || effectiveEvent.name}
              {effectiveEvent.watermark_logo_url ? " + Logo" : ""}
              {effectiveEvent.free_hires_download ? " · Free Hi-Res On" : ""}
            </div>
          )}
        </div>

        <div>
          <label htmlFor="up-pg" className="block text-xs font-semibold mb-1">
            Photographer Credit
          </label>
          <select
            id="up-pg"
            disabled={!isSuperAdmin}
            value={effectivePgId}
            onChange={(e) => setSelectedPgId(e.target.value)}
            className="w-full rounded-xl border px-3 py-2 text-sm disabled:opacity-70"
            style={{
              backgroundColor: "var(--br-bg)",
              borderColor: "var(--br-border)",
              color: "var(--br-text)"
            }}
          >
            {photographers
              .filter((p) => p.is_active)
              .map((pg) => (
                <option key={pg.id} value={pg.id}>
                  {pg.name} ({pg.handle})
                </option>
              ))}
          </select>
        </div>

        <div>
          <label htmlFor="up-km" className="block text-xs font-semibold mb-1">
            Location / KM Marker
          </label>
          <input
            id="up-km"
            type="text"
            value={kmMarker}
            onChange={(e) => setKmMarker(e.target.value)}
            className="w-full rounded-xl border px-3 py-2 text-sm"
            style={{
              backgroundColor: "var(--br-bg)",
              borderColor: "var(--br-border)",
              color: "var(--br-text)"
            }}
          />
        </div>

        <div>
          <label htmlFor="up-time" className="block text-xs font-semibold mb-1">
            Shot Time
          </label>
          <input
            id="up-time"
            type="text"
            value={shotTime}
            onChange={(e) => setShotTime(e.target.value)}
            className="w-full rounded-xl border px-3 py-2 text-sm"
            style={{
              backgroundColor: "var(--br-bg)",
              borderColor: "var(--br-border)",
              color: "var(--br-text)"
            }}
          />
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 sm:gap-5">
        <label className="inline-flex items-center gap-2 text-xs sm:text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={runOcr}
            onChange={(e) => setRunOcr(e.target.checked)}
            className="accent-[#D1161B]"
          />
          <span>Auto-detect Bib Numbers (Gemini AI / ₱0 browser OCR)</span>
        </label>

        <label className="inline-flex items-center gap-2 text-xs sm:text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={runFaceIndex}
            onChange={(e) => setRunFaceIndex(e.target.checked)}
            className="accent-[#D1161B]"
          />
          <span>Index runner faces for Selfie Search (₱0 browser AI)</span>
        </label>

        <label className="inline-flex items-center gap-2 text-xs sm:text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={saveCleanHiRes}
            onChange={(e) => setSaveCleanHiRes(e.target.checked)}
            className="accent-[#D1161B]"
          />
          <span>Save clean Hi-Res copy (needed for Free/Paid unwatermarked downloads)</span>
        </label>

        {settings.watermark_enabled && (
          <label className="inline-flex items-center gap-2 text-xs sm:text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={includeDiagonalWm}
              onChange={(e) => setIncludeDiagonalWm(e.target.checked)}
              className="accent-[#D1161B]"
            />
            <span>Stamp diagonal &ldquo;{diagonalLabel}&rdquo; watermark across photo</span>
          </label>
        )}
      </div>

      <div
        className="rounded-2xl border-2 border-dashed p-6 text-center space-y-3"
        style={{
          backgroundColor: "var(--br-bg)",
          borderColor: "var(--br-border)"
        }}
      >
        <div className="text-sm font-bold">Select Lightroom JPEG exports to process</div>
        <p className="text-xs br-muted">
          Event watermark ({settings.watermark_enabled ? "Enabled" : "Disabled"}), face index, and bib tags can be reviewed before publishing.
        </p>
        <label className="inline-block px-4 py-2.5 rounded-xl text-sm font-bold cursor-pointer br-btn-primary">
          Choose Race Photos
          <input
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={handleFilesSelected}
          />
        </label>
      </div>

      {staged.length > 0 && (() => {
        const scanningFacesCount = staged.filter((item) => item.faceStatus === "scanning").length;
        const scanningBibsCount = staged.filter((item) => item.ocrStatus === "scanning").length;
        const stillScanningCount = staged.filter(
          (item) => item.ocrStatus === "scanning" || item.faceStatus === "scanning"
        ).length;
        return (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">Staged Batch ({staged.length} photos)</h3>
            <button
              type="button"
              disabled={publishing}
              onClick={handlePublishBatch}
              className="px-4 py-2 rounded-xl text-sm font-bold br-btn-primary disabled:opacity-60"
            >
              {publishing
                ? "Uploading & Publishing..."
                : stillScanningCount > 0
                ? `Publish ${staged.length} Photos (${stillScanningCount} scanning...)`
                : `Publish ${staged.length} Photos`}
            </button>
          </div>

          {faceModelFailed && (
            <div
              className="rounded-xl border px-3.5 py-2.5 text-xs font-medium"
              style={{
                backgroundColor: "var(--br-gold-bg, rgba(245, 158, 11, 0.12))",
                borderColor: "var(--br-gold-text, #d97706)",
                color: "var(--br-text)"
              }}
            >
              Face detection model could not load from the CDN (slow/blocked connection). You can
              still publish now and run <strong>Scan Unindexed Faces</strong> later in Manage Photos.
            </div>
          )}

          {stillScanningCount > 0 && (
            <div
              className="rounded-xl border px-3.5 py-2.5 text-xs font-medium"
              style={{
                backgroundColor: "var(--br-surface-2)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            >
              Still scanning {stillScanningCount} photo{stillScanningCount === 1 ? "" : "s"} (
              {scanningBibsCount} bib{scanningBibsCount === 1 ? "" : "s"} · {scanningFacesCount}{" "}
              face{scanningFacesCount === 1 ? "" : "s"}). Wait for scanning to finish before
              publishing so Selfie Search indexes every photo.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {staged.map((item) => {
              const hasBib = item.bibsText.trim().length > 0;
              return (
                <div
                  key={item.id}
                  className="rounded-xl border p-3 space-y-2.5"
                  style={{
                    backgroundColor: "var(--br-bg)",
                    borderColor: "var(--br-border)"
                  }}
                >
                  <div className="aspect-[3/4] rounded-lg overflow-hidden bg-black">
                    <img
                      src={item.previewSrc}
                      alt={item.file.name}
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold truncate">{item.file.name}</span>
                    <span
                      className="shrink-0 font-semibold"
                      style={{
                        color:
                          item.faceStatus === "scanning"
                            ? "var(--br-orange)"
                            : item.faceDescriptors.length > 0
                            ? "var(--br-green-text)"
                            : "var(--br-muted)"
                      }}
                    >
                      {item.faceStatus === "scanning"
                        ? "Indexing faces..."
                        : `${item.faceDescriptors.length} face(s)`}
                    </span>
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="text-xs br-muted">
                        {item.ocrStatus === "scanning"
                          ? "Scanning bib..."
                          : hasBib
                          ? item.ocrEngine === "gemini"
                            ? "Found bib(s) via AI"
                            : "Found bib(s)"
                          : "No bib detected — enter manually"}
                      </label>
                      <button
                        type="button"
                        disabled={item.ocrStatus === "scanning"}
                        onClick={() => rescanStagedBib(item.id)}
                        className="text-xs font-semibold hover:underline disabled:opacity-50"
                        style={{ color: "var(--br-orange)" }}
                      >
                        Re-Scan
                      </button>
                    </div>
                    <input
                      type="text"
                      value={item.bibsText}
                      onChange={(e) => updateStagedBibs(item.id, e.target.value)}
                      placeholder="e.g. 10196, 5605"
                      className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                      style={{
                        backgroundColor: "var(--br-card)",
                        borderColor: "var(--br-border)",
                        color: "var(--br-text)"
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeStaged(item.id)}
                    className="text-xs br-muted hover:underline"
                  >
                    Remove from batch
                  </button>
                </div>
              );
            })}
          </div>
        </div>
        );
      })()}
    </div>
  );
}

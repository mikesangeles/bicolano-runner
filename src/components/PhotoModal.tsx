"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Share2, X, ZoomIn, ZoomOut } from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  formatPeso,
  isBakedPreviewUrl,
  recordPhotoDownload,
  recordPhotoVote,
  uploadFileToBucket
} from "@/lib/data";
import { downloadWatermarkedImage, triggerDirectDownload } from "@/lib/image-tools";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type { RaceEvent, RacePhoto, UnlockRequest } from "@/types/database";

const STORAGE_APPROVED_REFS_KEY = "br_approved_refs_v1";
const STORAGE_VOTER_DEVICE_KEY = "br_voter_device_id_v1";
const STORAGE_VOTED_PHOTOS_KEY = "br_voted_photos_v1";

function getVoterDeviceId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_VOTER_DEVICE_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `br-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(STORAGE_VOTER_DEVICE_KEY, generated);
    return generated;
  } catch {
    return "";
  }
}

function hasVotedPhotoLocal(photoId: string): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_VOTED_PHOTOS_KEY);
    if (!raw) return false;
    const arr = JSON.parse(raw) as string[];
    return Array.isArray(arr) && arr.includes(photoId);
  } catch {
    return false;
  }
}

function markVotedPhotoLocal(photoId: string) {
  try {
    const raw = localStorage.getItem(STORAGE_VOTED_PHOTOS_KEY);
    const arr = raw ? (JSON.parse(raw) as string[]) : [];
    const next = Array.isArray(arr) ? arr : [];
    if (!next.includes(photoId)) {
      next.push(photoId);
      localStorage.setItem(STORAGE_VOTED_PHOTOS_KEY, JSON.stringify(next.slice(-500)));
    }
  } catch {
    // Ignore storage errors
  }
}

function getStoredRefForPhoto(photoId: string): string | undefined {
  try {
    const raw = localStorage.getItem(STORAGE_APPROVED_REFS_KEY);
    if (!raw) return undefined;
    const map = JSON.parse(raw) as Record<string, string>;
    return map[photoId];
  } catch {
    return undefined;
  }
}

function saveStoredRefs(photoIds: string[], refCode: string) {
  try {
    const raw = localStorage.getItem(STORAGE_APPROVED_REFS_KEY);
    const map: Record<string, string> = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    for (const id of photoIds) {
      map[id] = refCode;
    }
    localStorage.setItem(STORAGE_APPROVED_REFS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

interface PhotoModalProps {
  photo: RacePhoto | null;
  event: RaceEvent | undefined;
  photographerName: string;
  onClose: () => void;
  initialPaymentMode?: "tip" | "single_high_res" | "bib_bundle" | null;
  currentIndex?: number;
  totalCount?: number;
  onPrev?: () => void;
  onNext?: () => void;
}

export function PhotoModal({
  photo,
  event,
  photographerName,
  onClose,
  initialPaymentMode = null,
  currentIndex,
  totalCount,
  onPrev,
  onNext
}: PhotoModalProps) {
  const {
    settings,
    photographers,
    photos,
    setPhotos,
    setPhotoStats,
    savedPhotoIds,
    toggleSavedPhoto,
    unlockedPhotoIds,
    markPhotoUnlocked,
    setUnlockRequests,
    isLiveSupabase,
    showToast
  } = useApp();

  const [paymentMode, setPaymentMode] = useState<"tip" | "single_high_res" | "bib_bundle" | null>(
    null
  );
  const [selectedAmount, setSelectedAmount] = useState<number>(settings.tip_presets[1] ?? 50);
  const [runnerName, setRunnerName] = useState<string>("");
  const [runnerContact, setRunnerContact] = useState<string>("");
  const [gcashRef, setGcashRef] = useState<string>("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [downloading, setDownloading] = useState<boolean>(false);

  // Clean Hi-Res Vault Download & Self-Serve GCash Ref Unlock
  const [downloadingHiRes, setDownloadingHiRes] = useState<boolean>(false);
  const [showRefUnlock, setShowRefUnlock] = useState<boolean>(false);
  const [verifyRefInput, setVerifyRefInput] = useState<string>("");

  // Focus / Long-press Zoom state
  const [zoomed, setZoomed] = useState<boolean>(false);
  const [pressZooming, setPressZooming] = useState<boolean>(false);
  const [zoomOrigin, setZoomOrigin] = useState<{ x: number; y: number }>({ x: 50, y: 35 });
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Verified 1-vote-per-device state
  const [voting, setVoting] = useState<boolean>(false);
  const [hasVoted, setHasVoted] = useState<boolean>(false);

  useEffect(() => {
    setZoomed(false);
    setPressZooming(false);
    setZoomOrigin({ x: 50, y: 35 });
    setShowRefUnlock(false);
    setVerifyRefInput("");
    setHasVoted(photo ? hasVotedPhotoLocal(photo.id) : false);
    if (photo && initialPaymentMode) {
      setPaymentMode(initialPaymentMode);
      setSelectedAmount(
        initialPaymentMode === "bib_bundle"
          ? settings.bundle_price
          : initialPaymentMode === "single_high_res"
          ? settings.high_res_price
          : settings.tip_presets[1] ?? 50
      );
    } else {
      setPaymentMode(null);
    }
  }, [photo?.id, initialPaymentMode, settings.bundle_price, settings.high_res_price, settings.tip_presets]);

  useEffect(() => {
    if (!photo) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowLeft" && onPrev) {
        onPrev();
      } else if (e.key === "ArrowRight" && onNext) {
        onNext();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [photo, onClose, onPrev, onNext]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    };
  }, []);

  if (!photo) return null;

  const isUnlocked = unlockedPhotoIds.includes(photo.id);
  const isSaved = savedPhotoIds.includes(photo.id);
  const primaryBib = photo.bib_numbers[0] ?? "0000";
  const photographer = photographers.find((p) => p.id === photo.photographer_id);
  const bibCount = photos.filter((p) => p.bib_numbers.includes(primaryBib)).length;
  const allowPaid = event?.allow_paid_unlocks ?? true;
  const freeHiRes = Boolean(event?.free_hires_download);
  const hasOriginalVault = Boolean(photo.original_path);
  const isBaked = isBakedPreviewUrl(photo.preview_url);
  const eventWmLabel = event?.watermark_text || event?.name;
  const diagonalLabel =
    settings.brand_name.replace(/^team\s+/i, "").trim().toUpperCase() ||
    "BICOLANO RUNNER";

  async function handleDownload() {
    if (!photo || downloading) return;
    setDownloading(true);
    try {
      const filename = isUnlocked
        ? `BicolanoRunner_Bib${primaryBib}_HighRes.jpg`
        : `BicolanoRunner_Bib${primaryBib}_Free.jpg`;
      await downloadWatermarkedImage(
        photo.preview_url,
        photographerName,
        filename,
        !isUnlocked && settings.watermark_enabled,
        {
          withDiagonalWatermark: true,
          diagonalText: diagonalLabel,
          eventName: eventWmLabel,
          eventLogoUrl: event?.watermark_logo_url,
          alreadyBaked: isBaked
        }
      );
      if (!isUnlocked) {
        setPhotos((prev) =>
          prev.map((item) =>
            item.id === photo.id
              ? { ...item, free_downloads: item.free_downloads + 1 }
              : item
          )
        );
        setPhotoStats((prev) =>
          prev.map((item) =>
            item.id === photo.id
              ? { ...item, free_downloads: item.free_downloads + 1 }
              : item
          )
        );
        void recordPhotoDownload(photo.id);
      }
      showToast(
        isUnlocked
          ? `Full-res image downloaded for Bib #${primaryBib}!`
          : `Free watermarked shot downloaded! Tag @BicolanoRunner on FB.`
      );
    } catch {
      const fallbackFilename = isUnlocked
        ? `BicolanoRunner_Bib${primaryBib}_HighRes.jpg`
        : `BicolanoRunner_Bib${primaryBib}_Free.jpg`;
      try {
        await triggerDirectDownload(photo.preview_url, fallbackFilename);
        showToast("Opened photo in a new tab — long-press or right-click to save.");
      } catch {
        showToast("Could not download photo right now. Please try again in Chrome/Safari.");
      }
    } finally {
      setDownloading(false);
    }
  }

  async function handleCleanHiResDownload(gcashRefOverride?: string) {
    if (!photo || downloadingHiRes) return;
    setDownloadingHiRes(true);
    try {
      const effectiveRef = gcashRefOverride?.trim() || getStoredRefForPhoto(photo.id);
      const isFreeCleanDownload = freeHiRes && !isUnlocked && !effectiveRef;

      if (!isLiveSupabase) {
        await downloadWatermarkedImage(
          photo.preview_url,
          photographerName,
          `BicolanoRunner_Bib${primaryBib}_HiRes.jpg`,
          false
        );
        if (isFreeCleanDownload) {
          setPhotos((prev) =>
            prev.map((item) =>
              item.id === photo.id
                ? { ...item, free_downloads: item.free_downloads + 1 }
                : item
            )
          );
          void recordPhotoDownload(photo.id);
        }
        markPhotoUnlocked(photo.id);
        showToast(`Demo: Clean Hi-Res image downloaded for Bib #${primaryBib}!`);
        return;
      }

      const supabase = createBrowserSupabaseClient();
      const token = supabase
        ? (await supabase.auth.getSession()).data.session?.access_token
        : undefined;

      const res = await fetch("/api/hires/download", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          photoId: photo.id,
          gcashRef: effectiveRef
        })
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        downloadUrl?: string;
        filename?: string;
        unlockedPhotoIds?: string[];
        error?: string;
      };

      if (!res.ok || !data.ok || !data.downloadUrl) {
        throw new Error(data.error || "Could not unlock clean Hi-Res download.");
      }

      const unlockedList =
        Array.isArray(data.unlockedPhotoIds) && data.unlockedPhotoIds.length
          ? data.unlockedPhotoIds
          : [photo.id];
      for (const id of unlockedList) {
        markPhotoUnlocked(id);
      }
      if (effectiveRef) {
        saveStoredRefs(unlockedList, effectiveRef);
      }

      await triggerDirectDownload(
        data.downloadUrl,
        data.filename || `BicolanoRunner_Bib${primaryBib}_HiRes.jpg`
      );
      if (isFreeCleanDownload) {
        setPhotos((prev) =>
          prev.map((item) =>
            item.id === photo.id
              ? { ...item, free_downloads: item.free_downloads + 1 }
              : item
          )
        );
        void recordPhotoDownload(photo.id);
      }
      setShowRefUnlock(false);
      setVerifyRefInput("");
      showToast(`Clean Hi-Res original ready for Bib #${primaryBib}!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to prepare Hi-Res download");
    } finally {
      setDownloadingHiRes(false);
    }
  }

  async function handleVote() {
    if (!photo || voting) return;
    if (hasVoted) {
      showToast("You already voted for this photo.");
      return;
    }

    setVoting(true);
    try {
      if (!isLiveSupabase) {
        markVotedPhotoLocal(photo.id);
        setHasVoted(true);
        setPhotos((prev) =>
          prev.map((item) =>
            item.id === photo.id ? { ...item, votes: item.votes + 1 } : item
          )
        );
        setPhotoStats((prev) =>
          prev.map((item) =>
            item.id === photo.id ? { ...item, votes: item.votes + 1 } : item
          )
        );
        showToast(`Demo: Voted for Bib #${primaryBib}!`);
        return;
      }

      const deviceId = getVoterDeviceId();
      const res = await fetch("/api/photos/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoId: photo.id, deviceId })
      });

      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        alreadyVoted?: boolean;
        needsMigration?: boolean;
        votes?: number;
        error?: string;
      } | null;

      if (payload?.needsMigration) {
        // Graceful fallback before migration 005 is run in Supabase
        markVotedPhotoLocal(photo.id);
        setHasVoted(true);
        const updated = await recordPhotoVote(photo.id);
        if (typeof updated === "number") {
          setPhotos((prev) =>
            prev.map((item) =>
              item.id === photo.id ? { ...item, votes: updated } : item
            )
          );
          setPhotoStats((prev) =>
            prev.map((item) =>
              item.id === photo.id ? { ...item, votes: updated } : item
            )
          );
        }
        showToast(`Voted for Bib #${primaryBib}! (1 vote per device)`);
        return;
      }

      if (payload?.alreadyVoted) {
        markVotedPhotoLocal(photo.id);
        setHasVoted(true);
        if (typeof payload.votes === "number") {
          setPhotos((prev) =>
            prev.map((item) =>
              item.id === photo.id ? { ...item, votes: payload.votes as number } : item
            )
          );
          setPhotoStats((prev) =>
            prev.map((item) =>
              item.id === photo.id ? { ...item, votes: payload.votes as number } : item
            )
          );
        }
        showToast("You already voted for this photo.");
        return;
      }

      if (!res.ok || !payload?.ok) {
        showToast(payload?.error || "Could not record vote right now.");
        return;
      }

      markVotedPhotoLocal(photo.id);
      setHasVoted(true);
      const nextVotes = typeof payload.votes === "number" ? payload.votes : photo.votes + 1;
      setPhotos((prev) =>
        prev.map((item) =>
          item.id === photo.id ? { ...item, votes: nextVotes } : item
        )
      );
      setPhotoStats((prev) =>
        prev.map((item) =>
          item.id === photo.id ? { ...item, votes: nextVotes } : item
        )
      );
      showToast(`Verified vote recorded for Bib #${primaryBib}!`);
    } catch {
      showToast("Could not record vote right now. Please try again.");
    } finally {
      setVoting(false);
    }
  }

  function openPayment(mode: "tip" | "single_high_res" | "bib_bundle", amount: number) {
    setPaymentMode(mode);
    setSelectedAmount(amount);
  }

  async function submitGcashRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!photo || !paymentMode || submitting) return;
    setSubmitting(true);
    try {
      const supabase = createBrowserSupabaseClient();
      let receiptPath: string | null = null;

      if (supabase && receiptFile) {
        const ext = receiptFile.name.split(".").pop() || "jpg";
        receiptPath = await uploadFileToBucket(
          "receipts",
          `unlocks/${Date.now()}_${primaryBib}.${ext}`,
          receiptFile
        );
      }

      const payload: Omit<UnlockRequest, "id" | "created_at"> = {
        photo_id: photo.id,
        event_id: photo.event_id,
        bib_number: primaryBib,
        request_type: paymentMode,
        photographer_id: photo.photographer_id,
        amount_php: selectedAmount,
        runner_name: runnerName.trim() || "Runner Supporter",
        runner_contact: runnerContact.trim() || null,
        gcash_ref: gcashRef.trim() || `GC-${Math.floor(100000 + Math.random() * 899999)}`,
        receipt_url: receiptPath,
        status: isLiveSupabase ? "pending" : "approved"
      };

      const created: UnlockRequest = {
        ...payload,
        id: `local-req-${Date.now()}`,
        created_at: new Date().toISOString()
      };

      if (supabase) {
        const { error } = await supabase
          .from("unlock_requests")
          .insert(payload);
        if (error) throw new Error(error.message);
      }

      setUnlockRequests((prev) => [created, ...prev]);

      if (!isLiveSupabase && paymentMode !== "tip") {
        if (paymentMode === "single_high_res") {
          markPhotoUnlocked(photo.id);
        } else {
          photos
            .filter((p) => p.bib_numbers.includes(primaryBib))
            .forEach((p) => markPhotoUnlocked(p.id));
        }
      }

      setPaymentMode(null);
      setGcashRef("");
      setReceiptFile(null);
      showToast(
        paymentMode === "tip"
          ? `GCash tip of ${formatPeso(selectedAmount)} sent to ${photographerName}! Salamat!`
          : isLiveSupabase
          ? "GCash receipt submitted! Once Mike approves it, enter your Ref # below to download Hi-Res."
          : "High-Res unlocked (Demo Mode)! Click Download Full-Res above."
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to submit GCash receipt");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-modal-title"
    >
      <div className="rounded-2xl border max-w-2xl w-full overflow-hidden br-surface my-auto">
        <div
          className="p-4 border-b flex items-center justify-between gap-3"
          style={{ borderColor: "var(--br-border)" }}
        >
          <div className="min-w-0">
            <h2 id="photo-modal-title" className="text-base font-bold truncate">
              {event?.name ?? "Race Event"} · Bib #{primaryBib}
            </h2>
            <p className="text-sm br-muted truncate">
              {photo.km_marker} ({photo.shot_time}) · Shot by {photographerName}
              {typeof currentIndex === "number" && typeof totalCount === "number" && totalCount > 1
                ? ` · ${currentIndex + 1} of ${totalCount}`
                : ""}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {(onPrev || onNext) && (
              <>
                <button
                  type="button"
                  onClick={onPrev}
                  disabled={!onPrev}
                  className="p-2 rounded-lg border text-sm font-semibold disabled:opacity-40"
                  style={{
                    backgroundColor: "var(--br-surface-2)",
                    borderColor: "var(--br-border)",
                    color: "var(--br-text)"
                  }}
                  aria-label="Previous photo"
                  title="Previous photo"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  disabled={!onNext}
                  className="p-2 rounded-lg border text-sm font-semibold disabled:opacity-40"
                  style={{
                    backgroundColor: "var(--br-surface-2)",
                    borderColor: "var(--br-border)",
                    color: "var(--br-text)"
                  }}
                  aria-label="Next photo"
                  title="Next photo"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg border text-sm font-semibold shrink-0"
              style={{
                backgroundColor: "var(--br-surface-2)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
              aria-label="Close photo dialog"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
          {/* Full Uncropped Photo Preview with Focus Long-Press & Toggle Zoom */}
          <div className="sm:col-span-6 space-y-2">
            <div
              className="relative flex items-center justify-center rounded-xl overflow-hidden border bg-black select-none touch-manipulation"
              style={{
                borderColor: "var(--br-border)",
                cursor: zoomed || pressZooming ? "zoom-out" : "zoom-in"
              }}
              onPointerDown={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
                const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
                setZoomOrigin({ x, y });
                if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
                holdTimerRef.current = setTimeout(() => {
                  setPressZooming(true);
                }, 260);
              }}
              onPointerMove={(e) => {
                if (!zoomed && !pressZooming) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
                const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
                setZoomOrigin({ x, y });
              }}
              onPointerUp={() => {
                if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
                setPressZooming(false);
              }}
              onPointerLeave={() => {
                if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
                setPressZooming(false);
              }}
              onPointerCancel={() => {
                if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
                setPressZooming(false);
              }}
            >
              <img
                src={photo.preview_url}
                alt={`Bib ${primaryBib}`}
                draggable={false}
                className="w-full h-auto max-h-[68vh] object-contain transition-transform duration-200 ease-out"
                style={{
                  transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                  transform: pressZooming
                    ? "scale(2.35)"
                    : zoomed
                    ? "scale(2)"
                    : "scale(1)"
                }}
              />
              {!isUnlocked && settings.watermark_enabled && !isBaked && (
                <>
                  <div className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden">
                    <span
                      className="-rotate-[35deg] whitespace-nowrap font-extrabold tracking-widest uppercase text-white/40 text-xl sm:text-2xl"
                      style={{ textShadow: "0 2px 6px rgba(0, 0, 0, 0.32)" }}
                    >
                      {diagonalLabel}
                    </span>
                  </div>
                  <div className="absolute bottom-2.5 right-2.5 flex items-center gap-2 rounded-lg px-2.5 py-1.5 bg-black/75 backdrop-blur-sm border border-white/15 max-w-[88%]">
                    <img
                      src="/images/mascot.jpg"
                      alt="Bicolano Runner mascot"
                      className="w-6 h-6 rounded object-cover shrink-0"
                    />
                    <div className="leading-tight text-white truncate">
                      <div className="text-xs font-bold truncate">
                        Bicolano Runner{eventWmLabel ? ` · ${eventWmLabel}` : ""}
                      </div>
                      <div className="text-xs text-zinc-200 truncate">
                        Shot by {photographerName}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 text-xs br-muted">
              <span>Hold photo to focus zoom</span>
              <button
                type="button"
                onClick={() => {
                  setZoomOrigin({ x: 50, y: 35 });
                  setZoomed((z) => !z);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold transition-colors"
                style={{
                  backgroundColor: "var(--br-surface-2)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
              >
                {zoomed ? (
                  <>
                    <ZoomOut className="w-3.5 h-3.5" />
                    <span>Reset Zoom</span>
                  </>
                ) : (
                  <>
                    <ZoomIn className="w-3.5 h-3.5" />
                    <span>Zoom In</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Actions & Hybrid GCash Panel */}
          <div className="sm:col-span-6 space-y-4">
            <div className="space-y-2.5">
              {isUnlocked && hasOriginalVault ? (
                <button
                  type="button"
                  disabled={downloadingHiRes}
                  onClick={() => handleCleanHiResDownload()}
                  className="w-full py-2.5 px-4 rounded-xl text-sm font-bold text-white disabled:opacity-60"
                  style={{ backgroundColor: "var(--br-green)" }}
                >
                  {downloadingHiRes
                    ? "Preparing Clean Hi-Res..."
                    : "Download Full-Res Original (No Watermark)"}
                </button>
              ) : hasOriginalVault && freeHiRes ? (
                <>
                  <button
                    type="button"
                    disabled={downloadingHiRes}
                    onClick={() => handleCleanHiResDownload()}
                    className="w-full py-2.5 px-4 rounded-xl text-sm font-bold text-white disabled:opacity-60"
                    style={{ backgroundColor: "var(--br-green)" }}
                  >
                    {downloadingHiRes
                      ? "Preparing Clean Hi-Res..."
                      : "Download Clean Hi-Res (No Watermark · Free)"}
                  </button>
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={handleDownload}
                    className="w-full py-1 text-xs font-medium underline underline-offset-2 opacity-75 hover:opacity-100 transition-opacity disabled:opacity-40"
                    style={{ color: "var(--br-muted)" }}
                  >
                    {downloading
                      ? "Preparing JPEG..."
                      : settings.watermark_enabled
                      ? "Or download smaller watermarked copy"
                      : "Or download smaller 1200px copy"}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={downloading}
                  onClick={handleDownload}
                  className="w-full py-2.5 px-4 rounded-xl text-sm font-bold br-btn-primary disabled:opacity-60"
                  style={isUnlocked ? { backgroundColor: "var(--br-green)" } : undefined}
                >
                  {downloading
                    ? "Preparing JPEG..."
                    : isUnlocked
                    ? "Download Full-Res Original"
                    : settings.watermark_enabled
                    ? "Free Download (Watermarked)"
                    : "Free Download"}
                </button>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => toggleSavedPhoto(photo.id)}
                  className="py-2 px-3 rounded-xl border text-sm font-semibold transition-colors"
                  style={{
                    backgroundColor: "var(--br-surface-2)",
                    borderColor: "var(--br-border)",
                    color: "var(--br-text)"
                  }}
                >
                  {isSaved ? "Saved ✓" : "Save Photo"}
                </button>
                <button
                  type="button"
                  disabled={voting || hasVoted}
                  onClick={handleVote}
                  className="py-2 px-3 rounded-xl border text-sm font-semibold br-tabular transition-colors disabled:opacity-75"
                  style={{
                    backgroundColor: hasVoted ? "var(--br-green)" : "var(--br-surface-2)",
                    borderColor: hasVoted ? "var(--br-green)" : "var(--br-border)",
                    color: hasVoted ? "#FFFFFF" : "var(--br-text)"
                  }}
                >
                  {voting
                    ? "Voting..."
                    : hasVoted
                    ? `Voted ✓ (${photo.votes})`
                    : `Vote (${photo.votes})`}
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  const shareUrl = `${window.location.origin}/?photo=${encodeURIComponent(photo.id)}`;
                  if (typeof navigator !== "undefined" && navigator.clipboard) {
                    void navigator.clipboard.writeText(shareUrl);
                  }
                  showToast("Vote link copied! Paste in your club GC or FB to get votes.");
                }}
                className="w-full py-2 px-3 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                style={{
                  backgroundColor: "var(--br-bg)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span>Copy Share Link for Votes</span>
              </button>
            </div>

            {/* Hybrid GCash Panel */}
            <div
              className="rounded-xl border p-4 space-y-3"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)"
              }}
            >
              <div>
                <div className="text-sm font-bold">Tip {photographerName} via GCash</div>
                <p className="text-xs br-muted mt-0.5">
                  100% of tips go directly to {photographerName} (
                  {photographer?.gcash_number || "GCash QR on file"}).
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {settings.tip_presets.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => openPayment("tip", amt)}
                    className="py-2 rounded-lg border text-sm font-bold br-tabular transition-colors"
                    style={{
                      backgroundColor: "var(--br-card)",
                      borderColor: "var(--br-border)",
                      color: "var(--br-text)"
                    }}
                  >
                    Tip {formatPeso(amt)}
                  </button>
                ))}
              </div>

              {allowPaid && !isUnlocked && !freeHiRes && (
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openPayment("single_high_res", settings.high_res_price)}
                    className="w-full py-2.5 px-3 rounded-xl border text-sm font-bold br-tabular transition-colors"
                    style={{
                      backgroundColor: "var(--br-surface-2)",
                      borderColor: "var(--br-border)",
                      color: "var(--br-text)"
                    }}
                  >
                    Unlock Single High-Res ({formatPeso(settings.high_res_price)})
                  </button>
                  <button
                    type="button"
                    onClick={() => openPayment("bib_bundle", settings.bundle_price)}
                    className="w-full py-2.5 px-3 rounded-xl text-sm font-bold br-btn-gold br-tabular"
                  >
                    Unlock All {bibCount} Bib #{primaryBib} Photos ({formatPeso(settings.bundle_price)} Bundle)
                  </button>

                  {hasOriginalVault && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setShowRefUnlock((v) => !v)}
                        className="text-xs font-semibold hover:underline"
                        style={{ color: "var(--br-orange)" }}
                      >
                        {showRefUnlock
                          ? "Hide Ref # verification"
                          : "Already paid? Enter GCash Ref # to Download Hi-Res"}
                      </button>

                      {showRefUnlock && (
                        <div className="mt-2 flex items-center gap-2">
                          <input
                            type="text"
                            value={verifyRefInput}
                            onChange={(e) => setVerifyRefInput(e.target.value)}
                            placeholder="Approved GCash Ref #"
                            className="flex-1 rounded-lg border px-2.5 py-1.5 text-xs"
                            style={{
                              backgroundColor: "var(--br-card)",
                              borderColor: "var(--br-border)",
                              color: "var(--br-text)"
                            }}
                          />
                          <button
                            type="button"
                            disabled={downloadingHiRes || !verifyRefInput.trim()}
                            onClick={() => handleCleanHiResDownload(verifyRefInput)}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold text-white disabled:opacity-60"
                            style={{ backgroundColor: "var(--br-green)" }}
                          >
                            {downloadingHiRes ? "Checking..." : "Verify & Download"}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Inline GCash Checkout Form */}
              {paymentMode && (
                <form
                  onSubmit={submitGcashRequest}
                  className="rounded-xl border p-3 space-y-2.5 text-xs"
                  style={{
                    backgroundColor: "var(--br-card)",
                    borderColor: "var(--br-primary)"
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold">
                      {paymentMode === "tip"
                        ? `Direct GCash Tip to ${photographerName}`
                        : `Team GCash Unlock (${formatPeso(selectedAmount)})`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPaymentMode(null)}
                      className="br-muted hover:underline"
                    >
                      Cancel
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 br-muted br-tabular">
                    <span>
                      Send <strong>{formatPeso(selectedAmount)}</strong> to{" "}
                      <strong style={{ color: "var(--br-text)" }}>
                        {paymentMode === "tip"
                          ? `${photographerName} (${photographer?.gcash_number || settings.team_gcash_number})`
                          : `${settings.team_gcash_name} (${settings.team_gcash_number})`}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const targetNum =
                          paymentMode === "tip"
                            ? photographer?.gcash_number || settings.team_gcash_number
                            : settings.team_gcash_number;
                        if (typeof navigator !== "undefined" && navigator.clipboard) {
                          void navigator.clipboard.writeText(targetNum);
                        }
                        showToast(`Copied GCash #: ${targetNum}`);
                      }}
                      className="px-2 py-0.5 rounded border text-[11px] font-semibold"
                      style={{
                        backgroundColor: "var(--br-bg)",
                        borderColor: "var(--br-border)",
                        color: "var(--br-text)"
                      }}
                    >
                      Copy #
                    </button>
                  </div>

                  {(paymentMode === "tip"
                    ? photographer?.gcash_qr_url
                    : settings.team_gcash_qr_url) && (
                    <img
                      src={
                        (paymentMode === "tip"
                          ? photographer?.gcash_qr_url
                          : settings.team_gcash_qr_url) || ""
                      }
                      alt="GCash QR code"
                      className="w-32 h-32 rounded-lg object-contain bg-white p-1"
                    />
                  )}

                  <input
                    type="text"
                    required
                    value={runnerName}
                    onChange={(e) => setRunnerName(e.target.value)}
                    placeholder="Your Name / FB Handle"
                    className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                    style={{
                      backgroundColor: "var(--br-bg)",
                      borderColor: "var(--br-border)",
                      color: "var(--br-text)"
                    }}
                  />
                  <input
                    type="text"
                    required
                    value={gcashRef}
                    onChange={(e) => setGcashRef(e.target.value)}
                    placeholder="GCash Reference #"
                    className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                    style={{
                      backgroundColor: "var(--br-bg)",
                      borderColor: "var(--br-border)",
                      color: "var(--br-text)"
                    }}
                  />
                  {paymentMode !== "tip" && (
                    <input
                      type="text"
                      value={runnerContact}
                      onChange={(e) => setRunnerContact(e.target.value)}
                      placeholder="Email or Messenger for High-Res link"
                      className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                      style={{
                        backgroundColor: "var(--br-bg)",
                        borderColor: "var(--br-border)",
                        color: "var(--br-text)"
                      }}
                    />
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                    className="w-full text-xs br-muted"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2 rounded-lg font-bold br-btn-primary disabled:opacity-60"
                  >
                    {submitting ? "Submitting..." : "Confirm GCash Submission"}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

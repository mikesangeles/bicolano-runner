"use client";

import React, { useState } from "react";
import { X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { formatPeso, recordPhotoDownload, recordPhotoVote, uploadFileToBucket } from "@/lib/data";
import { downloadWatermarkedImage } from "@/lib/image-tools";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type { RaceEvent, RacePhoto, UnlockRequest } from "@/types/database";

interface PhotoModalProps {
  photo: RacePhoto | null;
  event: RaceEvent | undefined;
  photographerName: string;
  onClose: () => void;
}

export function PhotoModal({
  photo,
  event,
  photographerName,
  onClose
}: PhotoModalProps) {
  const {
    settings,
    photographers,
    photos,
    setPhotos,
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

  if (!photo) return null;

  const isUnlocked = unlockedPhotoIds.includes(photo.id);
  const isSaved = savedPhotoIds.includes(photo.id);
  const primaryBib = photo.bib_numbers[0] ?? "0000";
  const photographer = photographers.find((p) => p.id === photo.photographer_id);
  const bibCount = photos.filter((p) => p.bib_numbers.includes(primaryBib)).length;
  const allowPaid = event?.allow_paid_unlocks ?? true;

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
        !isUnlocked && settings.watermark_enabled
      );
      if (!isUnlocked) {
        setPhotos((prev) =>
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
      showToast("Download prepared. If blocked by browser, try opening in Chrome/Safari.");
    } finally {
      setDownloading(false);
    }
  }

  async function handleVote() {
    if (!photo) return;
    setPhotos((prev) =>
      prev.map((item) =>
        item.id === photo.id ? { ...item, votes: item.votes + 1 } : item
      )
    );
    const updated = await recordPhotoVote(photo.id);
    if (typeof updated === "number") {
      setPhotos((prev) =>
        prev.map((item) =>
          item.id === photo.id ? { ...item, votes: updated } : item
        )
      );
    }
    showToast(`Voted for Bib #${primaryBib} in Runner of the Week!`);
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
          ? "GCash receipt submitted! Mike will verify and unlock your high-res link shortly."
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
            </p>
          </div>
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

        <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
          {/* Portrait Preview */}
          <div className="sm:col-span-6">
            <div
              className="relative aspect-[3/4] rounded-xl overflow-hidden border bg-black"
              style={{ borderColor: "var(--br-border)" }}
            >
              <img
                src={photo.preview_url}
                alt={`Bib ${primaryBib}`}
                className="w-full h-full object-cover object-top"
              />
              {!isUnlocked && settings.watermark_enabled && (
                <div className="absolute bottom-2.5 right-2.5 flex items-center gap-2 rounded-lg px-2.5 py-1.5 bg-black/75 backdrop-blur-sm border border-white/15">
                  <img
                    src="/images/mascot.jpg"
                    alt="Bicolano Runner mascot"
                    className="w-6 h-6 rounded object-cover"
                  />
                  <div className="leading-tight text-white">
                    <div className="text-xs font-bold">Bicolano Runner</div>
                    <div className="text-xs text-zinc-200">Shot by {photographerName}</div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Actions & Hybrid GCash Panel */}
          <div className="sm:col-span-6 space-y-4">
            <div className="space-y-2.5">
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
                  : "Free Download (Watermarked)"}
              </button>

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
                  onClick={handleVote}
                  className="py-2 px-3 rounded-xl border text-sm font-semibold br-tabular transition-colors"
                  style={{
                    backgroundColor: "var(--br-surface-2)",
                    borderColor: "var(--br-border)",
                    color: "var(--br-text)"
                  }}
                >
                  Vote ({photo.votes})
                </button>
              </div>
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

              {allowPaid && !isUnlocked && (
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

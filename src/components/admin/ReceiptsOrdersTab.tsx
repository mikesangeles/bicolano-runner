"use client";

import React, { useState } from "react";
import { useApp } from "@/context/AppContext";
import { formatPeso } from "@/lib/data";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type { MerchOrder, UnlockRequest } from "@/types/database";

export function ReceiptsOrdersTab() {
  const {
    unlockRequests,
    setUnlockRequests,
    orders,
    setOrders,
    photographers,
    isLiveSupabase,
    showToast
  } = useApp();

  const [previewReceiptUrl, setPreviewReceiptUrl] = useState<string | null>(null);
  const [loadingReceiptId, setLoadingReceiptId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleViewReceipt(rowId: string, receiptPath: string | null) {
    if (!receiptPath) return;
    if (/^https?:\/\//i.test(receiptPath)) {
      setPreviewReceiptUrl(receiptPath);
      return;
    }

    const supabase = createBrowserSupabaseClient();
    if (!supabase || !isLiveSupabase) {
      showToast("Receipt preview is available in live Supabase mode.");
      return;
    }

    setLoadingReceiptId(rowId);
    try {
      const { data, error } = await supabase.storage
        .from("receipts")
        .createSignedUrl(receiptPath, 300);
      if (error || !data?.signedUrl) {
        throw new Error(error?.message || "Could not load receipt image.");
      }
      setPreviewReceiptUrl(data.signedUrl);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to load receipt");
    } finally {
      setLoadingReceiptId(null);
    }
  }

  async function updateUnlockStatus(id: string, status: UnlockRequest["status"]) {
    const supabase = createBrowserSupabaseClient();
    if (supabase && isLiveSupabase) {
      const { error } = await supabase
        .from("unlock_requests")
        .update({ status })
        .eq("id", id);
      if (error) {
        showToast(error.message);
        return;
      }
    }
    setUnlockRequests((prev) =>
      prev.map((r) => (r.id === id ? { ...r, status } : r))
    );
    showToast(`Request marked as ${status}`);
  }

  async function deleteUnlockRequest(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    try {
      const supabase = createBrowserSupabaseClient();
      if (supabase && isLiveSupabase) {
        const { data, error } = await supabase
          .from("unlock_requests")
          .delete()
          .eq("id", id)
          .select("id");
        if (error) throw new Error(error.message);
        if (!data || data.length === 0) {
          throw new Error(
            "Delete blocked by database policy. Run 003_unlock_requests_delete_policy.sql in Supabase SQL Editor first."
          );
        }
      }
      setUnlockRequests((prev) => prev.filter((r) => r.id !== id));
      showToast("Rejected request deleted.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete request");
    } finally {
      setDeletingId(null);
    }
  }

  async function updateOrderStatus(id: string, status: MerchOrder["status"]) {
    const supabase = createBrowserSupabaseClient();
    if (supabase && isLiveSupabase) {
      const { error } = await supabase
        .from("merch_orders")
        .update({ status })
        .eq("id", id);
      if (error) {
        showToast(error.message);
        return;
      }
    }
    setOrders((prev) =>
      prev.map((o) => (o.id === id ? { ...o, status } : o))
    );
    showToast(`Order status updated to ${status.replace(/_/g, " ")}`);
  }

  async function deleteMerchOrder(id: string, orderRef: string) {
    if (deletingId) return;
    setDeletingId(id);
    try {
      const supabase = createBrowserSupabaseClient();
      if (supabase && isLiveSupabase) {
        const { error } = await supabase.from("merch_orders").delete().eq("id", id);
        if (error) throw new Error(error.message);
      }
      setOrders((prev) => prev.filter((o) => o.id !== id));
      showToast(`Deleted cancelled order #${orderRef}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete order");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* GCash Tips & High-Res Unlocks */}
      <section className="rounded-2xl border p-5 space-y-4 br-surface-flat">
        <div>
          <h2 className="text-base font-bold">GCash Tips &amp; High-Res Unlock Requests</h2>
          <p className="text-sm br-muted mt-0.5">
            Verify runner GCash reference numbers and approve High-Res or ₱199 Race Bundle requests.
          </p>
        </div>

        {unlockRequests.length === 0 ? (
          <p className="text-sm br-muted">No pending GCash unlock requests yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm br-tabular">
              <thead>
                <tr className="border-b br-muted" style={{ borderColor: "var(--br-border)" }}>
                  <th className="py-2 pr-4 font-semibold">Runner</th>
                  <th className="py-2 pr-4 font-semibold">Type &amp; Bib</th>
                  <th className="py-2 pr-4 font-semibold">Photographer</th>
                  <th className="py-2 pr-4 font-semibold">GCash Ref</th>
                  <th className="py-2 pr-4 font-semibold">Amount</th>
                  <th className="py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: "var(--br-border)" }}>
                {unlockRequests.map((req) => {
                  const pgName =
                    photographers.find((p) => p.id === req.photographer_id)?.name ?? "Team";
                  return (
                    <tr key={req.id}>
                      <td className="py-3 pr-4">
                        <div className="font-semibold">{req.runner_name}</div>
                        {req.runner_contact && (
                          <div className="text-xs br-muted">{req.runner_contact}</div>
                        )}
                      </td>
                      <td className="py-3 pr-4">
                        <div>{req.request_type.replace(/_/g, " ")}</div>
                        <div className="text-xs br-muted">Bib #{req.bib_number}</div>
                      </td>
                      <td className="py-3 pr-4">{pgName}</td>
                      <td className="py-3 pr-4">
                        <div className="font-semibold">{req.gcash_ref}</div>
                        {req.receipt_url && (
                          <button
                            type="button"
                            disabled={loadingReceiptId === req.id}
                            onClick={() => handleViewReceipt(req.id, req.receipt_url)}
                            className="text-xs underline mt-0.5 disabled:opacity-60"
                            style={{ color: "var(--br-orange)" }}
                          >
                            {loadingReceiptId === req.id ? "Loading..." : "View Receipt"}
                          </button>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-bold" style={{ color: "var(--br-green-text)" }}>
                        {formatPeso(req.amount_php)}
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={req.status}
                            onChange={(e) =>
                              updateUnlockStatus(
                                req.id,
                                e.target.value as UnlockRequest["status"]
                              )
                            }
                            className="rounded-lg border px-2 py-1 text-xs font-semibold"
                            style={{
                              backgroundColor: "var(--br-bg)",
                              borderColor: "var(--br-border)",
                              color: "var(--br-text)"
                            }}
                          >
                            <option value="pending">Pending</option>
                            <option value="approved">Approved</option>
                            <option value="rejected">Rejected</option>
                          </select>
                          {req.status === "approved" && req.request_type !== "tip" && (
                            <button
                              type="button"
                              onClick={async () => {
                                const origin =
                                  typeof window !== "undefined" ? window.location.origin : "";
                                const directLink = req.photo_id
                                  ? `${origin}/api/hires/download?photoId=${req.photo_id}&ref=${encodeURIComponent(
                                      req.gcash_ref
                                    )}`
                                  : `${origin}`;
                                const msg = [
                                  `Hi ${req.runner_name}! Verified na yung GCash payment mo (Ref: ${req.gcash_ref}) para sa Bib #${req.bib_number}.`,
                                  req.photo_id
                                    ? `I-tap ito para ma-download ang clean Hi-Res original (no watermark): ${directLink}`
                                    : "",
                                  `Pwede mo ring buksan ang photo sa app (${origin}), i-tap ang "Already paid? Enter GCash Ref #", at ilagay ang Ref: ${req.gcash_ref}. Salamat!`
                                ]
                                  .filter(Boolean)
                                  .join("\n\n");
                                try {
                                  await navigator.clipboard.writeText(msg);
                                  showToast("Copied Hi-Res download message for Messenger!");
                                } catch {
                                  showToast("Clipboard blocked — share Ref #" + req.gcash_ref);
                                }
                              }}
                              className="px-2.5 py-1 rounded-lg border text-xs font-semibold"
                              style={{
                                backgroundColor: "var(--br-surface-2)",
                                borderColor: "var(--br-green)",
                                color: "var(--br-green-text)"
                              }}
                            >
                              Copy Hi-Res Msg
                            </button>
                          )}
                          {req.status === "rejected" && (
                            <button
                              type="button"
                              disabled={deletingId === req.id}
                              onClick={() => deleteUnlockRequest(req.id)}
                              className="px-2.5 py-1 rounded-lg border text-xs font-semibold disabled:opacity-60"
                              style={{
                                backgroundColor: "var(--br-surface-2)",
                                borderColor: "var(--br-primary)",
                                color: "var(--br-primary)"
                              }}
                            >
                              {deletingId === req.id ? "Deleting..." : "Delete"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Merch Orders Management */}
      <section className="rounded-2xl border p-5 space-y-4 br-surface-flat">
        <div>
          <h2 className="text-base font-bold">Merch Shop Orders</h2>
          <p className="text-sm br-muted mt-0.5">
            Track race-booth pickups and nationwide deliveries.
          </p>
        </div>

        {orders.length === 0 ? (
          <p className="text-sm br-muted">No merch orders yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm br-tabular">
              <thead>
                <tr className="border-b br-muted" style={{ borderColor: "var(--br-border)" }}>
                  <th className="py-2 pr-4 font-semibold">Order</th>
                  <th className="py-2 pr-4 font-semibold">Runner</th>
                  <th className="py-2 pr-4 font-semibold">Items</th>
                  <th className="py-2 pr-4 font-semibold">Fulfillment</th>
                  <th className="py-2 pr-4 font-semibold">Total</th>
                  <th className="py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: "var(--br-border)" }}>
                {orders.map((ord) => (
                  <tr key={ord.id}>
                    <td className="py-3 pr-4 font-bold">#{ord.order_ref}</td>
                    <td className="py-3 pr-4">
                      <div>{ord.runner_name}</div>
                      <div className="text-xs br-muted">{ord.runner_contact}</div>
                    </td>
                    <td className="py-3 pr-4 br-muted">
                      {ord.items.map((i) => `${i.qty}× ${i.name} (${i.size})`).join(", ")}
                    </td>
                    <td className="py-3 pr-4 text-xs br-muted">
                      <div>
                        {ord.fulfillment === "pickup" ? "Booth Pickup" : "Delivery"} ·{" "}
                        {ord.payment_method}
                        {ord.gcash_ref ? ` · Ref: ${ord.gcash_ref}` : ""}
                      </div>
                      {ord.receipt_url && (
                        <button
                          type="button"
                          disabled={loadingReceiptId === ord.id}
                          onClick={() => handleViewReceipt(ord.id, ord.receipt_url)}
                          className="underline mt-0.5 disabled:opacity-60"
                          style={{ color: "var(--br-orange)" }}
                        >
                          {loadingReceiptId === ord.id ? "Loading..." : "View Receipt"}
                        </button>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-bold" style={{ color: "var(--br-gold-text)" }}>
                      {formatPeso(ord.total_php)}
                    </td>
                    <td className="py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={ord.status}
                          onChange={(e) =>
                            updateOrderStatus(ord.id, e.target.value as MerchOrder["status"])
                          }
                          className="rounded-lg border px-2 py-1 text-xs font-semibold"
                          style={{
                            backgroundColor: "var(--br-bg)",
                            borderColor: "var(--br-border)",
                            color: "var(--br-text)"
                          }}
                        >
                          <option value="pending">Pending</option>
                          <option value="paid">Paid</option>
                          <option value="ready_for_pickup">Ready for Pickup</option>
                          <option value="completed">Completed</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                        {ord.status === "cancelled" && (
                          <button
                            type="button"
                            disabled={deletingId === ord.id}
                            onClick={() => deleteMerchOrder(ord.id, ord.order_ref)}
                            className="px-2.5 py-1 rounded-lg border text-xs font-semibold disabled:opacity-60"
                            style={{
                              backgroundColor: "var(--br-surface-2)",
                              borderColor: "var(--br-primary)",
                              color: "var(--br-primary)"
                            }}
                          >
                            {deletingId === ord.id ? "Deleting..." : "Delete"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Receipt Preview Modal */}
      {previewReceiptUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewReceiptUrl(null)}
        >
          <div
            className="rounded-2xl border max-w-md w-full p-4 space-y-3 br-surface"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Uploaded GCash Receipt</h3>
              <button
                type="button"
                onClick={() => setPreviewReceiptUrl(null)}
                className="px-3 py-1 rounded-lg border text-xs font-semibold"
                style={{
                  backgroundColor: "var(--br-surface-2)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
              >
                Close
              </button>
            </div>
            <img
              src={previewReceiptUrl}
              alt="GCash payment receipt"
              className="w-full max-h-[70vh] object-contain rounded-xl bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
}

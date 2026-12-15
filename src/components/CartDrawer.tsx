"use client";

import React, { useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { formatPeso, uploadFileToBucket } from "@/lib/data";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type { MerchOrder, MerchOrderItemSummary } from "@/types/database";

export function CartDrawer() {
  const {
    cart,
    cartOpen,
    setCartOpen,
    merch,
    settings,
    updateCartQty,
    removeCartItem,
    clearCart,
    recordLocalOrder,
    showToast
  } = useApp();

  const [fulfillment, setFulfillment] = useState<"pickup" | "delivery">("pickup");
  const [paymentMethod, setPaymentMethod] = useState<string>("GCash / Maya");
  const [runnerName, setRunnerName] = useState<string>("");
  const [runnerContact, setRunnerContact] = useState<string>("");
  const [shippingAddress, setShippingAddress] = useState<string>("");
  const [gcashRef, setGcashRef] = useState<string>("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [confirmedOrder, setConfirmedOrder] = useState<MerchOrder | null>(null);

  if (!cartOpen) return null;

  const totalItems = cart.reduce((sum, item) => sum + item.qty, 0);
  const lineItems = cart
    .map((item) => {
      const product = merch.find((m) => m.id === item.productId);
      if (!product) return null;
      return { item, product };
    })
    .filter((x): x is { item: (typeof cart)[number]; product: NonNullable<typeof merch[number]> } => x !== null);

  const subtotal = lineItems.reduce(
    (sum, entry) => sum + entry.product.price_php * entry.item.qty,
    0
  );
  const shipping =
    fulfillment === "delivery"
      ? subtotal >= settings.free_shipping_min
        ? 0
        : settings.delivery_fee
      : 0;
  const total = subtotal + shipping;

  async function handlePlaceOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!lineItems.length || submitting) return;

    const cleanName = runnerName.trim() || "Runner Customer";
    const orderRef = `BR-${Math.floor(500000 + Math.random() * 499999)}`;
    const summaryItems: MerchOrderItemSummary[] = lineItems.map(({ item, product }) => ({
      product_id: product.id,
      name: product.name,
      size: item.size,
      qty: item.qty,
      price_php: product.price_php
    }));

    setSubmitting(true);
    try {
      let receiptPath: string | null = null;
      const supabase = createBrowserSupabaseClient();

      if (supabase && receiptFile) {
        const ext = receiptFile.name.split(".").pop() || "jpg";
        receiptPath = await uploadFileToBucket(
          "receipts",
          `merch/${orderRef}.${ext}`,
          receiptFile
        );
      }

      const payload: Omit<MerchOrder, "id" | "created_at"> = {
        order_ref: orderRef,
        runner_name: cleanName,
        runner_contact: runnerContact.trim(),
        items: summaryItems,
        fulfillment,
        payment_method: paymentMethod,
        shipping_address: fulfillment === "delivery" ? shippingAddress.trim() || null : null,
        subtotal_php: subtotal,
        shipping_php: shipping,
        total_php: total,
        gcash_ref: gcashRef.trim() || null,
        receipt_url: receiptPath,
        status: "pending"
      };

      const savedOrder: MerchOrder = {
        ...payload,
        id: `local-${Date.now()}`,
        created_at: new Date().toISOString()
      };

      if (supabase) {
        const { error } = await supabase
          .from("merch_orders")
          .insert(payload);
        if (error) {
          throw new Error(error.message);
        }
      }

      recordLocalOrder(savedOrder);
      setConfirmedOrder(savedOrder);
      clearCart();
      setGcashRef("");
      setReceiptFile(null);
      showToast(`Order #${orderRef} submitted (${formatPeso(total)})!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not submit order";
      showToast(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cart-drawer-title"
    >
      <div className="w-full max-w-md h-full border-l flex flex-col overflow-hidden br-surface">
        <div
          className="p-4 border-b flex items-center justify-between gap-3 shrink-0"
          style={{ borderColor: "var(--br-border)" }}
        >
          <div>
            <h2 id="cart-drawer-title" className="text-base font-bold">
              Your Bicolano Runner Cart
            </h2>
            <p className="text-xs br-muted br-tabular">
              {totalItems} {totalItems === 1 ? "item" : "items"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmedOrder(null);
              setCartOpen(false);
            }}
            className="p-2 rounded-lg border text-sm font-semibold"
            style={{
              backgroundColor: "var(--br-surface-2)",
              borderColor: "var(--br-border)",
              color: "var(--br-text)"
            }}
            aria-label="Close cart"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handlePlaceOrder} className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {confirmedOrder && (
              <div
                className="rounded-xl border p-4 space-y-1.5 text-sm"
                style={{
                  backgroundColor: "var(--br-bg)",
                  borderColor: "var(--br-green)"
                }}
              >
                <div className="font-bold" style={{ color: "var(--br-green-text)" }}>
                  Order Submitted · #{confirmedOrder.order_ref}
                </div>
                <div className="text-xs br-muted">
                  Total: <strong>{formatPeso(confirmedOrder.total_php)}</strong> ·{" "}
                  {confirmedOrder.fulfillment === "pickup"
                    ? "Race-Day Booth Pickup"
                    : "Nationwide Delivery"}{" "}
                  · {confirmedOrder.payment_method}
                </div>
                <p className="text-xs br-muted">
                  Mike will confirm your order once verified in the Portal.
                </p>
              </div>
            )}

            {lineItems.length === 0 ? (
              <div
                className="rounded-xl border p-6 text-center space-y-3"
                style={{
                  backgroundColor: "var(--br-bg)",
                  borderColor: "var(--br-border)"
                }}
              >
                <div className="text-sm font-bold">Your cart is empty</div>
                <p className="text-xs br-muted">
                  Grab an official Bicolano Runner Dri-Fit Tee or Free Your Sole Singlet.
                </p>
                <Link
                  href="/merch"
                  onClick={() => setCartOpen(false)}
                  className="inline-block px-4 py-2 rounded-xl text-xs font-bold br-btn-primary"
                >
                  Browse Merch Shop
                </Link>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  {lineItems.map(({ item, product }, idx) => (
                    <div
                      key={`${item.productId}-${item.size}`}
                      className="rounded-xl border p-3 flex items-center gap-3"
                      style={{
                        backgroundColor: "var(--br-bg)",
                        borderColor: "var(--br-border)"
                      }}
                    >
                      <img
                        src={product.image_url}
                        alt={product.name}
                        className="w-16 h-20 rounded-lg object-cover shrink-0 bg-black"
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="text-sm font-bold truncate">{product.name}</div>
                        <div className="text-xs br-muted">
                          Size: {item.size} · {formatPeso(product.price_php)}
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <div
                            className="inline-flex items-center rounded-lg border text-xs br-tabular"
                            style={{
                              borderColor: "var(--br-border)",
                              backgroundColor: "var(--br-card)"
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => updateCartQty(idx, -1)}
                              className="px-2.5 py-1 font-bold"
                            >
                              −
                            </button>
                            <span className="px-2 font-bold">{item.qty}</span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(idx, 1)}
                              className="px-2.5 py-1 font-bold"
                            >
                              +
                            </button>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <span className="text-sm font-extrabold br-tabular">
                              {formatPeso(product.price_php * item.qty)}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeCartItem(idx)}
                              className="text-xs br-muted hover:underline"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Checkout Details */}
                <div
                  className="space-y-3 pt-3 border-t"
                  style={{ borderColor: "var(--br-border)" }}
                >
                  <div>
                    <label htmlFor="cart-fulfillment" className="block text-xs font-semibold mb-1">
                      Fulfillment Method
                    </label>
                    <select
                      id="cart-fulfillment"
                      value={fulfillment}
                      onChange={(e) => setFulfillment(e.target.value as "pickup" | "delivery")}
                      className="w-full rounded-xl border px-3 py-2 text-sm"
                      style={{
                        backgroundColor: "var(--br-bg)",
                        borderColor: "var(--br-border)",
                        color: "var(--br-text)"
                      }}
                    >
                      <option value="pickup">Race-Day Booth Pickup (Free)</option>
                      <option value="delivery">
                        Nationwide Delivery ({formatPeso(settings.delivery_fee)} · Free over{" "}
                        {formatPeso(settings.free_shipping_min)})
                      </option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="cart-payment" className="block text-xs font-semibold mb-1">
                      Payment Method
                    </label>
                    <select
                      id="cart-payment"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="w-full rounded-xl border px-3 py-2 text-sm"
                      style={{
                        backgroundColor: "var(--br-bg)",
                        borderColor: "var(--br-border)",
                        color: "var(--br-text)"
                      }}
                    >
                      <option value="GCash / Maya">GCash / Maya</option>
                      <option value="Cash on Pickup">Cash on Pickup (Race Booth)</option>
                    </select>
                  </div>

                  {/* Team GCash Payment Instructions */}
                  {paymentMethod === "GCash / Maya" && (
                    <div
                      className="rounded-xl border p-3 text-xs space-y-2"
                      style={{
                        backgroundColor: "var(--br-bg)",
                        borderColor: "var(--br-border)"
                      }}
                    >
                      <div className="font-bold">Send GCash to {settings.team_gcash_name}</div>
                      <div className="flex flex-wrap items-center gap-2 br-muted br-tabular">
                        <span>
                          GCash #:{" "}
                          <strong style={{ color: "var(--br-text)" }}>
                            {settings.team_gcash_number}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (typeof navigator !== "undefined" && navigator.clipboard) {
                              void navigator.clipboard.writeText(settings.team_gcash_number);
                            }
                            showToast(`Copied GCash #: ${settings.team_gcash_number}`);
                          }}
                          className="px-2 py-0.5 rounded border text-[11px] font-semibold"
                          style={{
                            backgroundColor: "var(--br-card)",
                            borderColor: "var(--br-border)",
                            color: "var(--br-text)"
                          }}
                        >
                          Copy #
                        </button>
                      </div>
                      {settings.team_gcash_qr_url && (
                        <img
                          src={settings.team_gcash_qr_url}
                          alt="Team Bicolano Runner GCash QR"
                          className="w-36 h-36 rounded-lg object-contain bg-white p-1"
                        />
                      )}
                      <div>
                        <label htmlFor="cart-gcash-ref" className="block font-semibold mb-1">
                          GCash Reference #
                        </label>
                        <input
                          id="cart-gcash-ref"
                          type="text"
                          required={paymentMethod === "GCash / Maya"}
                          value={gcashRef}
                          onChange={(e) => setGcashRef(e.target.value)}
                          placeholder="e.g. 901482710"
                          className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                          style={{
                            backgroundColor: "var(--br-card)",
                            borderColor: "var(--br-border)",
                            color: "var(--br-text)"
                          }}
                        />
                      </div>
                      <div>
                        <label htmlFor="cart-receipt" className="block font-semibold mb-1">
                          Receipt Screenshot (Optional)
                        </label>
                        <input
                          id="cart-receipt"
                          type="file"
                          accept="image/*"
                          onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                          className="w-full text-xs br-muted"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="cart-runner-name" className="block text-xs font-semibold mb-1">
                        Full Name / FB Name
                      </label>
                      <input
                        id="cart-runner-name"
                        type="text"
                        required
                        value={runnerName}
                        onChange={(e) => setRunnerName(e.target.value)}
                        placeholder="Carlo Mendoza"
                        className="w-full rounded-xl border px-3 py-2 text-sm"
                        style={{
                          backgroundColor: "var(--br-bg)",
                          borderColor: "var(--br-border)",
                          color: "var(--br-text)"
                        }}
                      />
                    </div>
                    <div>
                      <label htmlFor="cart-runner-contact" className="block text-xs font-semibold mb-1">
                        Mobile / Messenger
                      </label>
                      <input
                        id="cart-runner-contact"
                        type="text"
                        required
                        value={runnerContact}
                        onChange={(e) => setRunnerContact(e.target.value)}
                        placeholder="0917-xxx-xxxx"
                        className="w-full rounded-xl border px-3 py-2 text-sm"
                        style={{
                          backgroundColor: "var(--br-bg)",
                          borderColor: "var(--br-border)",
                          color: "var(--br-text)"
                        }}
                      />
                    </div>
                  </div>

                  {fulfillment === "delivery" && (
                    <div>
                      <label htmlFor="cart-address" className="block text-xs font-semibold mb-1">
                        Delivery Address
                      </label>
                      <input
                        id="cart-address"
                        type="text"
                        required
                        value={shippingAddress}
                        onChange={(e) => setShippingAddress(e.target.value)}
                        placeholder="Barangay, City, Province"
                        className="w-full rounded-xl border px-3 py-2 text-sm"
                        style={{
                          backgroundColor: "var(--br-bg)",
                          borderColor: "var(--br-border)",
                          color: "var(--br-text)"
                        }}
                      />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {lineItems.length > 0 && (
            <div
              className="p-4 border-t space-y-3 shrink-0"
              style={{ borderColor: "var(--br-border)", backgroundColor: "var(--br-bg)" }}
            >
              <div className="space-y-1 text-sm br-tabular">
                <div className="flex justify-between br-muted">
                  <span>Subtotal</span>
                  <span>{formatPeso(subtotal)}</span>
                </div>
                <div className="flex justify-between br-muted">
                  <span>Shipping / Pickup</span>
                  <span>
                    {shipping === 0
                      ? fulfillment === "delivery"
                        ? "Free (Threshold unlocked)"
                        : "Free (Race Booth)"
                      : formatPeso(shipping)}
                  </span>
                </div>
                <div
                  className="flex justify-between text-base font-extrabold pt-1 border-t"
                  style={{ borderColor: "var(--br-border)" }}
                >
                  <span>Total</span>
                  <span style={{ color: "var(--br-gold-text)" }}>{formatPeso(total)}</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl text-sm font-bold br-btn-primary disabled:opacity-60"
              >
                {submitting ? "Submitting Order..." : "Place Order"}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}

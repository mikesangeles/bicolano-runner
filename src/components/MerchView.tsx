"use client";

import React, { useMemo, useState } from "react";
import { X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { formatPeso } from "@/lib/data";
import { MERCH_SIZES, type MerchProduct, type MerchSize, type SizeStatus } from "@/types/database";

function statusLabel(status: SizeStatus): string {
  if (status === "sold_out") return "Sold Out";
  if (status === "pre_order") return "Pre-Order";
  return "In Stock";
}

export function MerchView() {
  const { merch, settings, cart, addToCart, setCartOpen } = useApp();

  const [category, setCategory] = useState<string>("all");
  const [selectedSizes, setSelectedSizes] = useState<Record<string, MerchSize>>({});
  const [quickViewProduct, setQuickViewProduct] = useState<MerchProduct | null>(null);
  const [modalQty, setModalQty] = useState<number>(1);
  const [showSizeGuide, setShowSizeGuide] = useState<boolean>(false);

  const activeMerch = useMemo(() => merch.filter((m) => m.is_active), [merch]);
  const categories = useMemo(() => {
    const set = new Set<string>(activeMerch.map((m) => m.category));
    return ["all", ...Array.from(set)];
  }, [activeMerch]);

  const filtered = useMemo(
    () =>
      activeMerch.filter((m) => category === "all" || m.category === category),
    [activeMerch, category]
  );

  const cartCount = cart.reduce((sum, item) => sum + item.qty, 0);

  function getActiveSize(product: MerchProduct): MerchSize {
    const saved = selectedSizes[product.id];
    if (saved) return saved;
    const firstAvailable = MERCH_SIZES.find((s) => product.size_stock[s] !== "sold_out");
    return firstAvailable ?? "M";
  }

  function handleSelectSize(productId: string, size: MerchSize) {
    setSelectedSizes((prev) => ({ ...prev, [productId]: size }));
  }

  function openQuickView(product: MerchProduct) {
    setQuickViewProduct(product);
    setModalQty(1);
    setShowSizeGuide(false);
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 br-surface-flat">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-extrabold">Official Bicolano Runner Merch</h1>
          <p className="text-sm br-muted">
            Race-ready dri-fit tees and singlets. Free race-booth pickup or shipping (free over{" "}
            {formatPeso(settings.free_shipping_min)}).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCartOpen(true)}
          className="px-4 py-2.5 rounded-xl text-sm font-bold shrink-0 br-btn-primary br-tabular"
        >
          View Cart ({cartCount})
        </button>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {categories.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className="px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors"
                style={{
                  backgroundColor: active ? "var(--br-primary)" : "var(--br-surface-2)",
                  color: active ? "#FFFFFF" : "var(--br-text)"
                }}
              >
                {cat === "all" ? "All Gear" : cat}
              </button>
            );
          })}
        </div>
        <span className="text-sm br-muted">
          Every shirt helps fund free race coverage across Bicol
        </span>
      </div>

      {/* Product Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((product) => {
          const activeSize = getActiveSize(product);
          const sizeStatus = product.size_stock[activeSize] ?? "in_stock";
          const isSoldOut = sizeStatus === "sold_out";

          return (
            <article
              key={product.id}
              className="rounded-2xl border overflow-hidden flex flex-col br-surface-flat br-card-hover"
            >
              <div
                onClick={() => openQuickView(product)}
                className="cursor-pointer relative aspect-[3/4] overflow-hidden bg-black"
              >
                <img
                  src={product.image_url}
                  alt={product.name}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2
                      onClick={() => openQuickView(product)}
                      className="cursor-pointer text-sm sm:text-base font-bold leading-snug hover:underline"
                    >
                      {product.name}
                    </h2>
                    <span
                      className="text-base font-extrabold br-tabular shrink-0"
                      style={{ color: "var(--br-gold-text)" }}
                    >
                      {formatPeso(product.price_php)}
                    </span>
                  </div>
                  <div className="text-xs br-muted">{product.variant}</div>
                </div>

                <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: "var(--br-border)" }}>
                  <div className="flex items-center justify-between text-xs br-muted">
                    <span>
                      Size: <strong style={{ color: "var(--br-text)" }}>{activeSize}</strong> ·{" "}
                      <span
                        style={{
                          color:
                            sizeStatus === "sold_out"
                              ? "var(--br-primary)"
                              : sizeStatus === "pre_order"
                              ? "var(--br-gold-text)"
                              : "var(--br-green-text)"
                        }}
                      >
                        {statusLabel(sizeStatus)}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => openQuickView(product)}
                      className="underline"
                      style={{ color: "var(--br-orange)" }}
                    >
                      Size Guide
                    </button>
                  </div>

                  <div className="grid grid-cols-6 gap-1.5">
                    {MERCH_SIZES.map((sz) => {
                      const st = product.size_stock[sz] ?? "in_stock";
                      const selected = sz === activeSize;
                      return (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => handleSelectSize(product.id, sz)}
                          className="px-1.5 py-1 rounded-lg border text-xs font-bold transition-colors"
                          style={{
                            backgroundColor: selected ? "var(--br-primary)" : "var(--br-bg)",
                            borderColor: selected ? "var(--br-primary)" : "var(--br-border)",
                            color: selected ? "#FFFFFF" : "var(--br-text)",
                            opacity: st === "sold_out" ? 0.5 : 1
                          }}
                        >
                          {sz}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={isSoldOut}
                    onClick={() => addToCart(product.id, activeSize, 1)}
                    className="w-full py-2.5 rounded-xl text-sm font-bold br-btn-primary disabled:opacity-50"
                  >
                    {isSoldOut
                      ? `Size ${activeSize} Sold Out`
                      : `Add to Cart · ${formatPeso(product.price_php)}`}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Quick View & Size Guide Modal */}
      {quickViewProduct && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="merch-qv-title"
        >
          <div className="rounded-2xl border max-w-2xl w-full overflow-hidden br-surface my-auto">
            <div
              className="p-4 border-b flex items-center justify-between gap-3"
              style={{ borderColor: "var(--br-border)" }}
            >
              <div className="min-w-0">
                <h2 id="merch-qv-title" className="text-base font-bold truncate">
                  {quickViewProduct.name}
                </h2>
                <p className="text-sm br-muted truncate">{quickViewProduct.variant}</p>
              </div>
              <button
                type="button"
                onClick={() => setQuickViewProduct(null)}
                className="p-2 rounded-lg border"
                style={{
                  backgroundColor: "var(--br-surface-2)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
                aria-label="Close product dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
              <div className="sm:col-span-6">
                <div
                  className="aspect-[3/4] rounded-xl overflow-hidden border bg-black"
                  style={{ borderColor: "var(--br-border)" }}
                >
                  <img
                    src={quickViewProduct.image_url}
                    alt={quickViewProduct.name}
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>

              <div className="sm:col-span-6 space-y-4">
                <div>
                  <div
                    className="text-2xl font-extrabold br-tabular"
                    style={{ color: "var(--br-gold-text)" }}
                  >
                    {formatPeso(quickViewProduct.price_php)}
                  </div>
                  <p className="text-sm br-muted mt-1">{quickViewProduct.description}</p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>Select Size (Asian Athletic Fit)</span>
                    <button
                      type="button"
                      onClick={() => setShowSizeGuide((v) => !v)}
                      className="underline"
                      style={{ color: "var(--br-orange)" }}
                    >
                      {showSizeGuide ? "Hide Size Guide" : "Size Guide"}
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {MERCH_SIZES.map((sz) => {
                      const active = getActiveSize(quickViewProduct) === sz;
                      const st = quickViewProduct.size_stock[sz] ?? "in_stock";
                      return (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => handleSelectSize(quickViewProduct.id, sz)}
                          className="py-2 rounded-xl border text-xs font-bold transition-colors"
                          style={{
                            backgroundColor: active ? "var(--br-primary)" : "var(--br-bg)",
                            borderColor: active ? "var(--br-primary)" : "var(--br-border)",
                            color: active ? "#FFFFFF" : "var(--br-text)",
                            opacity: st === "sold_out" ? 0.5 : 1
                          }}
                        >
                          {sz} {st === "sold_out" ? "(Out)" : ""}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {showSizeGuide && (
                  <div
                    className="rounded-xl border p-3 text-xs space-y-1.5 br-tabular"
                    style={{
                      backgroundColor: "var(--br-bg)",
                      borderColor: "var(--br-border)"
                    }}
                  >
                    <div className="font-bold">Unisex Dri-Fit Measurements (Inches)</div>
                    <div className="grid grid-cols-3 gap-1 br-muted">
                      <span>XS: 18&quot; × 25&quot;</span>
                      <span>S: 19&quot; × 26&quot;</span>
                      <span>M: 20&quot; × 27&quot;</span>
                      <span>L: 21&quot; × 28&quot;</span>
                      <span>XL: 22&quot; × 29&quot;</span>
                      <span>2XL: 23.5&quot; × 30&quot;</span>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-sm font-semibold">Quantity</span>
                  <div
                    className="inline-flex items-center rounded-xl border overflow-hidden br-tabular"
                    style={{
                      borderColor: "var(--br-border)",
                      backgroundColor: "var(--br-bg)"
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                      className="px-3 py-1.5 text-sm font-bold"
                    >
                      −
                    </button>
                    <span className="px-3.5 py-1.5 text-sm font-bold">{modalQty}</span>
                    <button
                      type="button"
                      onClick={() => setModalQty((q) => Math.min(10, q + 1))}
                      className="px-3 py-1.5 text-sm font-bold"
                    >
                      +
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={
                    quickViewProduct.size_stock[getActiveSize(quickViewProduct)] === "sold_out"
                  }
                  onClick={() => {
                    addToCart(quickViewProduct.id, getActiveSize(quickViewProduct), modalQty);
                    setQuickViewProduct(null);
                    setCartOpen(true);
                  }}
                  className="w-full py-3 rounded-xl text-sm font-bold br-btn-primary disabled:opacity-50"
                >
                  Add to Cart
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

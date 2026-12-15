"use client";

import React, { useState } from "react";
import { useApp } from "@/context/AppContext";
import { formatPeso, uploadFileToBucket } from "@/lib/data";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import {
  MERCH_SIZES,
  type MerchProduct,
  type MerchSize,
  type SizeStatus
} from "@/types/database";

const DEFAULT_SIZE_STOCK: Record<MerchSize, SizeStatus> = {
  XS: "in_stock",
  S: "in_stock",
  M: "in_stock",
  L: "in_stock",
  XL: "in_stock",
  "2XL": "in_stock"
};

export function MerchManagerTab() {
  const { merch, setMerch, isLiveSupabase, showToast } = useApp();

  const [name, setName] = useState<string>("");
  const [variant, setVariant] = useState<string>("");
  const [category, setCategory] = useState<string>("Dri-Fit Tees");
  const [pricePhp, setPricePhp] = useState<string>("599");
  const [description, setDescription] = useState<string>("");
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [creating, setCreating] = useState<boolean>(false);

  async function handleAddProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || creating) return;
    setCreating(true);

    try {
      const slug = `${name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "")}-${Date.now().toString().slice(-4)}`;

      let imageUrl = "/images/merch-navy-tee.jpg";
      const supabase = createBrowserSupabaseClient();

      if (photoFile) {
        if (supabase && isLiveSupabase) {
          const ext = photoFile.name.split(".").pop() || "jpg";
          const uploaded = await uploadFileToBucket(
            "merch-assets",
            `products/${slug}.${ext}`,
            photoFile
          );
          if (uploaded) imageUrl = uploaded;
        } else {
          imageUrl = URL.createObjectURL(photoFile);
        }
      }

      const payload: Omit<MerchProduct, "id" | "created_at"> = {
        slug,
        name: name.trim(),
        variant: variant.trim() || "Official Team Gear",
        category: category.trim() || "Dri-Fit Tees",
        price_php: Math.max(0, Number(pricePhp) || 599),
        description: description.trim() || "Official Team Bicolano Runner merchandise.",
        image_url: imageUrl,
        size_stock: { ...DEFAULT_SIZE_STOCK },
        is_active: true,
        sort_order: merch.length + 1
      };

      let saved: MerchProduct = {
        ...payload,
        id: `local-merch-${Date.now()}`
      };

      if (supabase && isLiveSupabase) {
        const { data, error } = await supabase
          .from("merch_products")
          .insert(payload)
          .select("*")
          .single();
        if (error) throw new Error(error.message);
        if (data) saved = data as MerchProduct;
      }

      setMerch((prev) => [...prev, saved]);
      setName("");
      setVariant("");
      setDescription("");
      setPhotoFile(null);
      showToast(`Added "${saved.name}" to the Merch Shop!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not add merch item");
    } finally {
      setCreating(false);
    }
  }

  async function updateProductField(
    id: string,
    patch: Partial<MerchProduct>,
    toastText?: string
  ) {
    const supabase = createBrowserSupabaseClient();
    if (supabase && isLiveSupabase) {
      const { error } = await supabase
        .from("merch_products")
        .update(patch)
        .eq("id", id);
      if (error) {
        showToast(error.message);
        return;
      }
    }
    setMerch((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...patch } : m))
    );
    if (toastText) showToast(toastText);
  }

  function cycleSizeStock(product: MerchProduct, size: MerchSize) {
    const cur = product.size_stock[size] ?? "in_stock";
    const next: SizeStatus =
      cur === "in_stock"
        ? "sold_out"
        : cur === "sold_out"
        ? "pre_order"
        : "in_stock";
    const nextMap = { ...product.size_stock, [size]: next };
    void updateProductField(
      product.id,
      { size_stock: nextMap },
      `${product.name} (${size}) set to ${next.replace(/_/g, " ")}`
    );
  }

  return (
    <div className="space-y-6">
      {/* Add New Merch Form */}
      <form
        onSubmit={handleAddProduct}
        className="rounded-2xl border p-5 space-y-4 br-surface-flat"
      >
        <div>
          <h2 className="text-base font-bold">Add New Merch Item</h2>
          <p className="text-sm br-muted mt-0.5">
            Updates go live immediately in the Merch Shop—no developer needed.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="m-name" className="block text-xs font-semibold mb-1">
              Product Name
            </label>
            <input
              id="m-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Mayon 21K Finisher Visor"
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            />
          </div>

          <div>
            <label htmlFor="m-var" className="block text-xs font-semibold mb-1">
              Color / Edition
            </label>
            <input
              id="m-var"
              type="text"
              value={variant}
              onChange={(e) => setVariant(e.target.value)}
              placeholder="e.g. Chili Red · Quick-Dry"
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            />
          </div>

          <div>
            <label htmlFor="m-cat" className="block text-xs font-semibold mb-1">
              Category
            </label>
            <input
              id="m-cat"
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            />
          </div>

          <div>
            <label htmlFor="m-price" className="block text-xs font-semibold mb-1">
              Price (₱)
            </label>
            <input
              id="m-price"
              type="number"
              min={0}
              required
              value={pricePhp}
              onChange={(e) => setPricePhp(e.target.value)}
              className="w-full rounded-xl border px-3 py-2 text-sm br-tabular"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="m-desc" className="block text-xs font-semibold mb-1">
              Description
            </label>
            <input
              id="m-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Fabric, fit, and pickup details..."
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            />
          </div>
          <div>
            <label htmlFor="m-photo" className="block text-xs font-semibold mb-1">
              Product Photo
            </label>
            <input
              id="m-photo"
              type="file"
              accept="image/*"
              onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
              className="w-full text-xs br-muted pt-1.5"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={creating}
          className="px-5 py-2.5 rounded-xl text-sm font-bold br-btn-primary disabled:opacity-60"
        >
          {creating ? "Saving..." : "+ Add Merch Product"}
        </button>
      </form>

      {/* Catalog List with Inline Price & Per-Size Stock Toggles */}
      <div className="space-y-4">
        {merch.map((product) => (
          <article
            key={product.id}
            className="rounded-2xl border p-4 flex flex-col md:flex-row gap-4 br-surface-flat"
          >
            <img
              src={product.image_url}
              alt={product.name}
              className="w-24 h-32 rounded-xl object-cover shrink-0 bg-black"
            />
            <div className="flex-1 space-y-3 min-w-0">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold">{product.name}</h3>
                  <div className="text-xs br-muted">
                    {product.variant} · {product.category}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs br-muted">Price ₱</label>
                  <input
                    type="number"
                    min={0}
                    defaultValue={product.price_php}
                    onBlur={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      if (val !== product.price_php) {
                        void updateProductField(
                          product.id,
                          { price_php: val },
                          `Updated ${product.name} price to ${formatPeso(val)}`
                        );
                      }
                    }}
                    className="w-24 rounded-lg border px-2.5 py-1 text-sm font-bold br-tabular"
                    style={{
                      backgroundColor: "var(--br-bg)",
                      borderColor: "var(--br-border)",
                      color: "var(--br-text)"
                    }}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateProductField(
                        product.id,
                        { is_active: !product.is_active },
                        `${product.name} ${!product.is_active ? "shown" : "hidden"} in shop`
                      )
                    }
                    className="px-3 py-1 rounded-lg border text-xs font-semibold"
                    style={{
                      backgroundColor: product.is_active
                        ? "var(--br-green)"
                        : "var(--br-surface-2)",
                      borderColor: "var(--br-border)",
                      color: product.is_active ? "#FFFFFF" : "var(--br-muted)"
                    }}
                  >
                    {product.is_active ? "Visible" : "Hidden"}
                  </button>
                </div>
              </div>

              <div>
                <div className="text-xs br-muted mb-1.5">
                  Tap any size to cycle status (In Stock → Sold Out → Pre-Order):
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {MERCH_SIZES.map((sz) => {
                    const st = product.size_stock[sz] ?? "in_stock";
                    return (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => cycleSizeStock(product, sz)}
                        className="px-2 py-1.5 rounded-lg border text-xs font-bold transition-colors"
                        style={{
                          backgroundColor: "var(--br-bg)",
                          borderColor:
                            st === "in_stock"
                              ? "var(--br-green)"
                              : st === "pre_order"
                              ? "var(--br-gold)"
                              : "var(--br-primary)",
                          color: "var(--br-text)"
                        }}
                      >
                        {sz}: {st === "in_stock" ? "In" : st === "pre_order" ? "Pre" : "Out"}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

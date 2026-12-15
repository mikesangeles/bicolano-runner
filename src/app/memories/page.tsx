"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useApp } from "@/context/AppContext";
import { formatPeso } from "@/lib/data";

export default function MemoriesPage() {
  const {
    photos,
    events,
    savedPhotoIds,
    unlockedPhotoIds,
    rsvpEventIds,
    orders,
    showToast
  } = useApp();

  const [showPwaGuide, setShowPwaGuide] = useState<boolean>(false);

  const savedSet = useMemo(
    () => new Set([...savedPhotoIds, ...unlockedPhotoIds]),
    [savedPhotoIds, unlockedPhotoIds]
  );

  const savedPhotos = useMemo(
    () => photos.filter((p) => savedSet.has(p.id)),
    [photos, savedSet]
  );

  const rsvpRaces = useMemo(
    () => events.filter((e) => rsvpEventIds.includes(e.id)),
    [events, rsvpEventIds]
  );

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border p-5 flex flex-wrap items-center justify-between gap-4 br-surface-flat">
        <div className="flex items-center gap-3.5">
          <img
            src="/images/logo.jpg"
            alt="Team Bicolano Runner"
            className="w-12 h-12 rounded-full object-cover shrink-0 border"
            style={{ borderColor: "var(--br-border)" }}
          />
          <div>
            <h1 className="text-lg font-extrabold">My Race Memories &amp; Orders</h1>
            <p className="text-sm br-muted br-tabular">
              Saved Photos: {savedPhotoIds.length} · Unlocked High-Res: {unlockedPhotoIds.length} ·
              Races Joined: {rsvpRaces.length}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPwaGuide((v) => !v)}
            className="px-4 py-2 rounded-xl border text-sm font-semibold"
            style={{
              backgroundColor: "var(--br-surface-2)",
              borderColor: "var(--br-border)",
              color: "var(--br-text)"
            }}
          >
            Install App (PWA)
          </button>
          <Link
            href="/admin"
            className="px-4 py-2 rounded-xl border text-sm font-semibold"
            style={{
              backgroundColor: "var(--br-surface-2)",
              borderColor: "var(--br-border)",
              color: "var(--br-text)"
            }}
          >
            Crew Portal
          </Link>
        </div>
      </div>

      {showPwaGuide && (
        <div className="rounded-2xl border p-4 space-y-2 br-surface-flat text-sm">
          <div className="font-bold">Add Bicolano Runner to Your Phone Home Screen</div>
          <p className="br-muted">
            On Android Chrome: tap the 3-dot menu and choose <strong>Add to Home screen</strong>. On
            iPhone Safari: tap the <strong>Share</strong> icon and choose{" "}
            <strong>Add to Home Screen</strong>.
          </p>
          <button
            type="button"
            onClick={() => {
              setShowPwaGuide(false);
              showToast("PWA shortcut instructions closed");
            }}
            className="px-3 py-1.5 rounded-lg text-xs font-bold br-btn-primary"
          >
            Got it
          </button>
        </div>
      )}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">Saved &amp; Unlocked Race Photos</h2>
          <Link href="/" className="text-xs font-semibold hover:underline" style={{ color: "var(--br-orange)" }}>
            Browse All Photos
          </Link>
        </div>
        {savedPhotos.length === 0 ? (
          <p className="text-sm br-muted">
            No saved photos yet. Tap Save Photo on any shot in the Race Gallery.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {savedPhotos.map((p) => {
              const ev = events.find((e) => e.id === p.event_id);
              const unlocked = unlockedPhotoIds.includes(p.id);
              return (
                <article key={p.id} className="rounded-2xl border overflow-hidden br-surface-flat">
                  <div className="aspect-[3/4] bg-black">
                    <img
                      src={p.preview_url}
                      alt={`Bib ${p.bib_numbers[0] ?? ""}`}
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                  <div className="p-3.5 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-bold br-tabular">
                        Bib #{p.bib_numbers[0] ?? "0000"}
                      </span>
                      <span
                        className="text-xs font-semibold"
                        style={{ color: unlocked ? "var(--br-green-text)" : "var(--br-muted)" }}
                      >
                        {unlocked ? "High-Res" : "Saved"}
                      </span>
                    </div>
                    <div className="text-xs br-muted mt-0.5">{ev?.name ?? "Race Event"}</div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-bold">Recent Merch Orders</h2>
        {orders.length === 0 ? (
          <p className="text-sm br-muted">No merch orders submitted yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {orders.slice(0, 6).map((ord) => (
              <div key={ord.id} className="rounded-xl border p-3.5 space-y-1 br-surface-flat">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold br-tabular" style={{ color: "var(--br-green-text)" }}>
                    #{ord.order_ref} · {ord.status.replace(/_/g, " ")}
                  </span>
                  <span className="text-sm font-extrabold br-tabular" style={{ color: "var(--br-gold-text)" }}>
                    {formatPeso(ord.total_php)}
                  </span>
                </div>
                <div className="text-sm font-semibold">
                  {ord.items.map((i) => `${i.qty}× ${i.name} (${i.size})`).join(", ")}
                </div>
                <div className="text-xs br-muted">
                  {ord.fulfillment === "pickup" ? "Race-Day Booth Pickup" : "Nationwide Delivery"} ·{" "}
                  {ord.payment_method}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-bold">My Race RSVPs</h2>
        {rsvpRaces.length === 0 ? (
          <p className="text-sm br-muted">No race RSVPs yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {rsvpRaces.map((r) => (
              <div key={r.id} className="rounded-xl border p-3.5 br-surface-flat">
                <div className="text-xs font-bold" style={{ color: "var(--br-orange)" }}>
                  {r.event_date}
                </div>
                <div className="text-sm font-bold mt-0.5">{r.name}</div>
                <div className="text-xs br-muted mt-0.5">{r.location}</div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

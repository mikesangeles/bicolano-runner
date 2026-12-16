"use client";

import React, { useState } from "react";
import { useApp } from "@/context/AppContext";
import { recordEventRsvp } from "@/lib/data";

export default function CalendarPage() {
  const { events, setEvents, rsvpEventIds, toggleRsvpEvent, showToast } = useApp();
  const [activePoster, setActivePoster] = useState<{ url: string; name: string } | null>(
    null
  );

  const visibleEvents = events.filter((e) => e.status !== "archived");

  async function handleRsvp(eventId: string, name: string) {
    const alreadyGoing = rsvpEventIds.includes(eventId);
    toggleRsvpEvent(eventId);
    if (!alreadyGoing) {
      setEvents((prev) =>
        prev.map((e) => (e.id === eventId ? { ...e, rsvp_count: e.rsvp_count + 1 } : e))
      );
      const updated = await recordEventRsvp(eventId);
      if (typeof updated === "number") {
        setEvents((prev) =>
          prev.map((e) => (e.id === eventId ? { ...e, rsvp_count: updated } : e))
        );
      }
      showToast(`Checked in for ${name}! Photographers notified.`);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold">Bicol &amp; PH Race Calendar</h1>
        <p className="text-sm br-muted mt-1">
          Tap I&apos;m Running so our photography crew knows which races have the biggest runner turnout.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visibleEvents.map((ev) => {
          const isGoing = rsvpEventIds.includes(ev.id);
          return (
            <article
              key={ev.id}
              className="rounded-2xl border overflow-hidden flex flex-col justify-between br-surface-flat"
            >
              <div>
                {ev.poster_url && (
                  <div
                    onClick={() =>
                      setActivePoster({ url: ev.poster_url as string, name: ev.name })
                    }
                    className="relative h-56 w-full bg-black overflow-hidden cursor-pointer border-b"
                    style={{ borderColor: "var(--br-border)" }}
                  >
                    <img
                      src={ev.poster_url}
                      alt={`${ev.name} official poster`}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-black/75 text-white border border-white/15">
                      Tap to view poster
                    </span>
                  </div>
                )}

                <div className="p-4">
                  <div className="text-xs font-bold" style={{ color: "var(--br-orange)" }}>
                    {ev.event_date} · {ev.status === "published" ? "Photos Live" : "Upcoming"}
                  </div>
                  <h2 className="text-base font-bold mt-0.5">{ev.name}</h2>
                  <p className="text-sm br-muted mt-0.5">
                    {ev.location} · {ev.distances}
                  </p>
                </div>
              </div>

              <div
                className="mx-4 mb-4 flex flex-wrap items-center justify-between gap-2 pt-3 border-t"
                style={{ borderColor: "var(--br-border)" }}
              >
                <span className="text-sm br-muted br-tabular">
                  {ev.rsvp_count} runners going
                </span>
                <button
                  type="button"
                  onClick={() => handleRsvp(ev.id, ev.name)}
                  className="px-3.5 py-1.5 rounded-xl text-sm font-semibold transition-colors"
                  style={
                    isGoing
                      ? { backgroundColor: "var(--br-primary)", color: "#FFFFFF" }
                      : { backgroundColor: "var(--br-surface-2)", color: "var(--br-text)" }
                  }
                >
                  {isGoing ? "I'm Running ✓" : "I'm Running"}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Poster Lightbox Modal */}
      {activePoster && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setActivePoster(null)}
        >
          <div
            className="rounded-2xl border max-w-lg w-full p-4 space-y-3 br-surface"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold truncate">{activePoster.name}</h3>
              <button
                type="button"
                onClick={() => setActivePoster(null)}
                className="px-3 py-1 rounded-lg border text-xs font-semibold shrink-0"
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
              src={activePoster.url}
              alt={`${activePoster.name} poster`}
              className="w-full max-h-[80vh] object-contain rounded-xl bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
}

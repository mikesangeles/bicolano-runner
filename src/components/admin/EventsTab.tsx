"use client";

import React, { useState } from "react";
import { useApp } from "@/context/AppContext";
import { uploadFileToBucket } from "@/lib/data";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type { EventStatus, RaceEvent } from "@/types/database";

export function EventsTab() {
  const {
    events,
    setEvents,
    photos,
    setPhotos,
    setPhotoStats,
    isLiveSupabase,
    showToast
  } = useApp();

  // Add new Race Event state
  const [evName, setEvName] = useState<string>("");
  const [evDate, setEvDate] = useState<string>("2027-04-12");
  const [evLocation, setEvLocation] = useState<string>("");
  const [evDistances, setEvDistances] = useState<string>("5K / 10K / 21K");
  const [evStatus, setEvStatus] = useState<EventStatus>("published");
  const [evWmText, setEvWmText] = useState<string>("");
  const [evPosterFile, setEvPosterFile] = useState<File | null>(null);
  const [evWmLogoFile, setEvWmLogoFile] = useState<File | null>(null);
  const [evFreeHiRes, setEvFreeHiRes] = useState<boolean>(false);
  const [creatingEvent, setCreatingEvent] = useState<boolean>(false);

  // Inline Edit Event (Poster & Watermark) state
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editEvName, setEditEvName] = useState<string>("");
  const [editEvLocation, setEditEvLocation] = useState<string>("");
  const [editEvDistances, setEditEvDistances] = useState<string>("");
  const [editEvWmText, setEditEvWmText] = useState<string>("");
  const [editEvPosterFile, setEditEvPosterFile] = useState<File | null>(null);
  const [removeEvPoster, setRemoveEvPoster] = useState<boolean>(false);
  const [editEvWmLogoFile, setEditEvWmLogoFile] = useState<File | null>(null);
  const [removeEvWmLogo, setRemoveEvWmLogo] = useState<boolean>(false);
  const [savingEvEdit, setSavingEvEdit] = useState<boolean>(false);

  // Permanent Delete Event state
  const [confirmDeleteEventId, setConfirmDeleteEventId] = useState<string | null>(null);
  const [deleteEventPhotoCount, setDeleteEventPhotoCount] = useState<number | null>(null);
  const [deleteEventCountLoading, setDeleteEventCountLoading] = useState<boolean>(false);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!evName.trim() || creatingEvent) return;
    setCreatingEvent(true);

    try {
      const slug = `${evName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "")}-${Date.now().toString().slice(-4)}`;

      const supabase = createBrowserSupabaseClient();
      let posterUrl: string | null = null;
      let wmLogoUrl: string | null = null;

      if (evPosterFile) {
        if (supabase && isLiveSupabase) {
          const ext = evPosterFile.name.split(".").pop() || "jpg";
          const uploaded = await uploadFileToBucket(
            "race-photos",
            `posters/${slug}.${ext}`,
            evPosterFile
          );
          posterUrl = uploaded ? `${uploaded}?v=${Date.now()}` : null;
        } else {
          posterUrl = URL.createObjectURL(evPosterFile);
        }
      }

      if (evWmLogoFile) {
        if (supabase && isLiveSupabase) {
          const ext = evWmLogoFile.name.split(".").pop() || "png";
          const uploaded = await uploadFileToBucket(
            "race-photos",
            `event-wm/${slug}.${ext}`,
            evWmLogoFile
          );
          wmLogoUrl = uploaded ? `${uploaded}?v=${Date.now()}` : null;
        } else {
          wmLogoUrl = URL.createObjectURL(evWmLogoFile);
        }
      }

      const payload: Omit<RaceEvent, "id" | "created_at"> = {
        slug,
        name: evName.trim(),
        event_date: evDate,
        location: evLocation.trim() || "Bicol Region",
        distances: evDistances.trim() || "5K / 10K",
        status: evStatus,
        co_sponsor_logo_url: null,
        poster_url: posterUrl,
        watermark_text: evWmText.trim() || null,
        watermark_logo_url: wmLogoUrl,
        free_hires_download: evFreeHiRes,
        allow_paid_unlocks: true,
        rsvp_count: 0
      };

      let saved: RaceEvent = {
        ...payload,
        id: `local-ev-${Date.now()}`
      };

      if (supabase && isLiveSupabase) {
        const { data, error } = await supabase
          .from("events")
          .insert(payload)
          .select("*")
          .single();
        if (error) throw new Error(error.message);
        if (data) saved = data as RaceEvent;
      }

      setEvents((prev) => [saved, ...prev]);
      setEvName("");
      setEvLocation("");
      setEvWmText("");
      setEvPosterFile(null);
      setEvWmLogoFile(null);
      setEvFreeHiRes(false);
      showToast(`Created race event "${saved.name}"!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to create event");
    } finally {
      setCreatingEvent(false);
    }
  }

  async function updateEventRow(id: string, patch: Partial<RaceEvent>, msg?: string) {
    const supabase = createBrowserSupabaseClient();
    if (supabase && isLiveSupabase) {
      const { error } = await supabase.from("events").update(patch).eq("id", id);
      if (error) {
        showToast(error.message);
        return false;
      }
    }
    setEvents((prev) => prev.map((ev) => (ev.id === id ? { ...ev, ...patch } : ev)));
    if (msg) showToast(msg);
    return true;
  }

  function startEditingEvent(ev: RaceEvent) {
    if (editingEventId === ev.id) {
      setEditingEventId(null);
      return;
    }
    setEditingEventId(ev.id);
    setEditEvName(ev.name);
    setEditEvLocation(ev.location);
    setEditEvDistances(ev.distances);
    setEditEvWmText(ev.watermark_text ?? "");
    setEditEvPosterFile(null);
    setRemoveEvPoster(false);
    setEditEvWmLogoFile(null);
    setRemoveEvWmLogo(false);
  }

  async function handleSaveEventEdit(ev: RaceEvent) {
    if (savingEvEdit || !editEvName.trim()) return;
    setSavingEvEdit(true);

    try {
      const supabase = createBrowserSupabaseClient();
      let nextPosterUrl: string | null = removeEvPoster ? null : ev.poster_url ?? null;
      let nextWmLogoUrl: string | null = removeEvWmLogo
        ? null
        : ev.watermark_logo_url ?? null;

      if (editEvPosterFile) {
        if (supabase && isLiveSupabase) {
          const ext = editEvPosterFile.name.split(".").pop() || "jpg";
          const uploaded = await uploadFileToBucket(
            "race-photos",
            `posters/${ev.slug}.${ext}`,
            editEvPosterFile
          );
          nextPosterUrl = uploaded ? `${uploaded}?v=${Date.now()}` : null;
        } else {
          nextPosterUrl = URL.createObjectURL(editEvPosterFile);
        }
      }

      if (editEvWmLogoFile) {
        if (supabase && isLiveSupabase) {
          const ext = editEvWmLogoFile.name.split(".").pop() || "png";
          const uploaded = await uploadFileToBucket(
            "race-photos",
            `event-wm/${ev.slug}.${ext}`,
            editEvWmLogoFile
          );
          nextWmLogoUrl = uploaded ? `${uploaded}?v=${Date.now()}` : null;
        } else {
          nextWmLogoUrl = URL.createObjectURL(editEvWmLogoFile);
        }
      }

      const ok = await updateEventRow(
        ev.id,
        {
          name: editEvName.trim(),
          location: editEvLocation.trim() || "Bicol Region",
          distances: editEvDistances.trim() || "5K / 10K",
          watermark_text: editEvWmText.trim() || null,
          poster_url: nextPosterUrl,
          watermark_logo_url: nextWmLogoUrl
        },
        `Updated ${editEvName.trim()} poster & watermark settings!`
      );

      if (ok) {
        setEditingEventId(null);
        setEditEvPosterFile(null);
        setEditEvWmLogoFile(null);
        setRemoveEvPoster(false);
        setRemoveEvWmLogo(false);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save event details");
    } finally {
      setSavingEvEdit(false);
    }
  }

  async function requestDeleteEvent(ev: RaceEvent) {
    if (deletingEventId) return;
    if (confirmDeleteEventId === ev.id) {
      setConfirmDeleteEventId(null);
      setDeleteEventPhotoCount(null);
      return;
    }

    setConfirmDeleteEventId(ev.id);
    setDeleteEventPhotoCount(null);

    if (!isLiveSupabase) {
      setDeleteEventPhotoCount(photos.filter((p) => p.event_id === ev.id).length);
      return;
    }

    setDeleteEventCountLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const accessToken = supabase
        ? (await supabase.auth.getSession()).data.session?.access_token
        : null;
      if (!accessToken) {
        setDeleteEventPhotoCount(photos.filter((p) => p.event_id === ev.id).length);
        return;
      }
      const res = await fetch(
        `/api/storage/cleanup-event?eventId=${encodeURIComponent(ev.id)}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` }
        }
      );
      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        photoCount?: number;
      } | null;
      if (res.ok && payload?.ok && typeof payload.photoCount === "number") {
        setDeleteEventPhotoCount(payload.photoCount);
      } else {
        setDeleteEventPhotoCount(photos.filter((p) => p.event_id === ev.id).length);
      }
    } catch {
      setDeleteEventPhotoCount(photos.filter((p) => p.event_id === ev.id).length);
    } finally {
      setDeleteEventCountLoading(false);
    }
  }

  async function handleDeleteEvent(ev: RaceEvent) {
    if (deletingEventId) return;
    setDeletingEventId(ev.id);

    try {
      if (isLiveSupabase) {
        const supabase = createBrowserSupabaseClient();
        if (!supabase) throw new Error("Supabase client unavailable.");
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;
        if (!accessToken) {
          throw new Error("Please log in again as Super Admin to delete events.");
        }

        // 1) Delete all event photos and their R2/Storage files in batches
        for (let batch = 0; batch < 10; batch += 1) {
          const res = await fetch("/api/storage/cleanup-event", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`
            },
            body: JSON.stringify({ eventId: ev.id, mode: "delete_all" })
          });
          const payload = (await res.json().catch(() => null)) as {
            ok?: boolean;
            remainingCount?: number;
            error?: string;
          } | null;
          if (!res.ok || !payload) {
            throw new Error(payload?.error || "Failed to clean up event photos.");
          }
          if (!payload.remainingCount || payload.remainingCount <= 0) {
            break;
          }
        }

        // 2) Best-effort cleanup of poster, watermark logo, and co-sponsor logo
        const assetUrls = [
          ev.poster_url,
          ev.watermark_logo_url,
          ev.co_sponsor_logo_url
        ].filter((u): u is string => Boolean(u));
        for (const url of assetUrls) {
          try {
            await fetch("/api/storage/delete", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${accessToken}`
              },
              body: JSON.stringify({ previewUrl: url, originalPath: null })
            });
          } catch {
            // Best-effort asset cleanup
          }
        }

        // 3) Delete event record itself
        const { error } = await supabase.from("events").delete().eq("id", ev.id);
        if (error) throw new Error(error.message);
      }

      setEvents((prev) => prev.filter((row) => row.id !== ev.id));
      setPhotos((prev) => prev.filter((row) => row.event_id !== ev.id));
      setPhotoStats((prev) => prev.filter((row) => row.event_id !== ev.id));
      if (editingEventId === ev.id) setEditingEventId(null);
      setConfirmDeleteEventId(null);
      setDeleteEventPhotoCount(null);
      showToast(`Deleted event "${ev.name}" permanently.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete event.");
    } finally {
      setDeletingEventId(null);
    }
  }

  return (
    <div className="rounded-2xl border p-5 space-y-5 br-surface-flat">
      <div>
        <h2 className="text-base font-bold">Race Events, Posters &amp; Event Watermarks</h2>
        <p className="text-sm br-muted mt-0.5">
          Add upcoming or live race events, upload event posters for the calendar, customize each race&apos;s watermark badge, and toggle paid or free clean Hi-Res downloads.
        </p>
      </div>

      <form
        onSubmit={handleCreateEvent}
        className="space-y-3 rounded-xl border p-4"
        style={{ backgroundColor: "var(--br-bg)", borderColor: "var(--br-border)" }}
      >
        <div className="text-xs font-bold">+ Add New Race Event</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <input
            type="text"
            required
            value={evName}
            onChange={(e) => setEvName(e.target.value)}
            placeholder="Event Name (e.g. Mayon 360)"
            className="lg:col-span-2 rounded-xl border px-3 py-2 text-sm"
            style={{
              backgroundColor: "var(--br-surface)",
              borderColor: "var(--br-border)",
              color: "var(--br-text)"
            }}
          />
          <input
            type="date"
            value={evDate}
            onChange={(e) => setEvDate(e.target.value)}
            className="rounded-xl border px-3 py-2 text-sm"
            style={{
              backgroundColor: "var(--br-surface)",
              borderColor: "var(--br-border)",
              color: "var(--br-text)"
            }}
          />
          <input
            type="text"
            value={evLocation}
            onChange={(e) => setEvLocation(e.target.value)}
            placeholder="Location"
            className="rounded-xl border px-3 py-2 text-sm"
            style={{
              backgroundColor: "var(--br-surface)",
              borderColor: "var(--br-border)",
              color: "var(--br-text)"
            }}
          />
          <input
            type="text"
            value={evDistances}
            onChange={(e) => setEvDistances(e.target.value)}
            placeholder="5K / 10K / 21K"
            className="rounded-xl border px-3 py-2 text-sm"
            style={{
              backgroundColor: "var(--br-surface)",
              borderColor: "var(--br-border)",
              color: "var(--br-text)"
            }}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label htmlFor="ev-status-new" className="block text-[11px] font-semibold br-muted mb-1">
              Status
            </label>
            <select
              id="ev-status-new"
              value={evStatus}
              onChange={(e) => setEvStatus(e.target.value as EventStatus)}
              className="w-full rounded-xl border px-3 py-2 text-xs font-semibold"
              style={{
                backgroundColor: "var(--br-surface)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            >
              <option value="upcoming">Upcoming (Calendar)</option>
              <option value="published">Published (Gallery Live)</option>
            </select>
          </div>
          <div>
            <label htmlFor="ev-wm-text" className="block text-[11px] font-semibold br-muted mb-1">
              Event Watermark Text (Optional)
            </label>
            <input
              id="ev-wm-text"
              type="text"
              value={evWmText}
              onChange={(e) => setEvWmText(e.target.value)}
              placeholder="Defaults to Event Name"
              className="w-full rounded-xl border px-3 py-2 text-xs"
              style={{
                backgroundColor: "var(--br-surface)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            />
          </div>
          <div>
            <label htmlFor="ev-poster-new" className="block text-[11px] font-semibold br-muted mb-1">
              Event Poster Image (Optional)
            </label>
            <input
              id="ev-poster-new"
              type="file"
              accept="image/*"
              onChange={(e) => setEvPosterFile(e.target.files?.[0] ?? null)}
              className="w-full text-xs br-muted"
            />
          </div>
          <div>
            <label htmlFor="ev-wm-logo-new" className="block text-[11px] font-semibold br-muted mb-1">
              Event WM Logo (Optional)
            </label>
            <input
              id="ev-wm-logo-new"
              type="file"
              accept="image/*"
              onChange={(e) => setEvWmLogoFile(e.target.files?.[0] ?? null)}
              className="w-full text-xs br-muted"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={evFreeHiRes}
              onChange={(e) => setEvFreeHiRes(e.target.checked)}
              className="accent-[#D1161B]"
            />
            <span>Allow runners to download clean Hi-Res originals (no watermark) for FREE</span>
          </label>
          <button
            type="submit"
            disabled={creatingEvent}
            className="rounded-xl px-4 py-2 text-sm font-bold br-btn-primary disabled:opacity-60"
          >
            {creatingEvent ? "Adding..." : "+ Add Event"}
          </button>
        </div>
      </form>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b br-muted" style={{ borderColor: "var(--br-border)" }}>
              <th className="py-2 pr-4 font-semibold">Event &amp; Poster</th>
              <th className="py-2 pr-4 font-semibold">Date</th>
              <th className="py-2 pr-4 font-semibold">Status</th>
              <th className="py-2 pr-4 font-semibold">Paid High-Res</th>
              <th className="py-2 pr-4 font-semibold">Free Clean Hi-Res</th>
              <th className="py-2 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: "var(--br-border)" }}>
            {events.map((ev) => {
              const isEditing = editingEventId === ev.id;
              const freeHiRes = Boolean(ev.free_hires_download);

              return (
                <React.Fragment key={ev.id}>
                  <tr>
                    <td className="py-2.5 pr-4">
                      <div className="flex items-center gap-2.5">
                        {ev.poster_url && (
                          <img
                            src={ev.poster_url}
                            alt={`${ev.name} poster`}
                            className="w-10 h-12 rounded-md object-cover border shrink-0 bg-black"
                            style={{ borderColor: "var(--br-border)" }}
                          />
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold">{ev.name}</div>
                          <div className="text-xs br-muted">
                            {ev.location} · {ev.distances}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 pr-4 text-xs br-tabular whitespace-nowrap">
                      {ev.event_date}
                    </td>
                    <td className="py-2.5 pr-4">
                      <select
                        value={ev.status}
                        onChange={(e) =>
                          updateEventRow(
                            ev.id,
                            { status: e.target.value as EventStatus },
                            `Updated ${ev.name} status`
                          )
                        }
                        className="rounded-lg border px-2 py-1 text-xs font-semibold"
                        style={{
                          backgroundColor: "var(--br-bg)",
                          borderColor: "var(--br-border)",
                          color: "var(--br-text)"
                        }}
                      >
                        <option value="published">Published</option>
                        <option value="upcoming">Upcoming</option>
                        <option value="archived">Archived</option>
                      </select>
                    </td>
                    <td className="py-2.5 pr-4">
                      <button
                        type="button"
                        onClick={() =>
                          updateEventRow(
                            ev.id,
                            { allow_paid_unlocks: !ev.allow_paid_unlocks },
                            `Paid unlocks ${!ev.allow_paid_unlocks ? "enabled" : "disabled"} for ${ev.name}`
                          )
                        }
                        className="px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap"
                        style={{
                          backgroundColor: ev.allow_paid_unlocks
                            ? "var(--br-green)"
                            : "var(--br-surface-2)",
                          color: ev.allow_paid_unlocks ? "#FFFFFF" : "var(--br-muted)"
                        }}
                      >
                        {ev.allow_paid_unlocks ? "On" : "Off"}
                      </button>
                    </td>
                    <td className="py-2.5 pr-4">
                      <button
                        type="button"
                        onClick={() =>
                          updateEventRow(
                            ev.id,
                            { free_hires_download: !freeHiRes },
                            `Free clean Hi-Res ${!freeHiRes ? "enabled" : "disabled"} for ${ev.name}`
                          )
                        }
                        className="px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap"
                        style={{
                          backgroundColor: freeHiRes
                            ? "var(--br-green)"
                            : "var(--br-surface-2)",
                          color: freeHiRes ? "#FFFFFF" : "var(--br-muted)"
                        }}
                      >
                        {freeHiRes ? "Free No-WM" : "Off"}
                      </button>
                    </td>
                    <td className="py-2.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEditingEvent(ev)}
                          className="px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap"
                          style={{
                            backgroundColor: isEditing ? "var(--br-primary)" : "var(--br-surface-2)",
                            borderColor: isEditing ? "var(--br-primary)" : "var(--br-border)",
                            color: isEditing ? "#FFFFFF" : "var(--br-text)"
                          }}
                        >
                          {isEditing ? "Close" : "Poster & WM"}
                        </button>
                        <button
                          type="button"
                          disabled={deletingEventId === ev.id}
                          onClick={() => void requestDeleteEvent(ev)}
                          className="px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                          style={{
                            backgroundColor:
                              confirmDeleteEventId === ev.id
                                ? "var(--br-primary)"
                                : "var(--br-surface-2)",
                            borderColor:
                              confirmDeleteEventId === ev.id
                                ? "var(--br-primary)"
                                : "var(--br-border)",
                            color:
                              confirmDeleteEventId === ev.id ? "#FFFFFF" : "var(--br-primary)"
                          }}
                        >
                          {deletingEventId === ev.id ? "Deleting..." : "Delete"}
                        </button>
                      </div>
                    </td>
                  </tr>

                  {confirmDeleteEventId === ev.id && (
                    <tr>
                      <td
                        colSpan={6}
                        className="p-3.5"
                        style={{
                          backgroundColor: "var(--br-bg)",
                          borderTop: "1px solid var(--br-border)"
                        }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="text-xs space-y-0.5 min-w-0">
                            <div className="font-bold" style={{ color: "var(--br-primary)" }}>
                              Permanently delete &ldquo;{ev.name}&rdquo;?
                            </div>
                            <div className="br-muted">
                              {deleteEventCountLoading
                                ? "Checking how many photos belong to this event..."
                                : deleteEventPhotoCount === 0
                                ? "No photos attached — this only removes the event listing and its poster/logo."
                                : `This will permanently delete ${deleteEventPhotoCount ?? 0} photo${
                                    deleteEventPhotoCount === 1 ? "" : "s"
                                  }, their stored files, and the event listing. This cannot be undone.`}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={deletingEventId === ev.id}
                              onClick={() => {
                                setConfirmDeleteEventId(null);
                                setDeleteEventPhotoCount(null);
                              }}
                              className="px-3 py-1.5 rounded-lg border text-xs font-semibold disabled:opacity-50"
                              style={{ borderColor: "var(--br-border)", color: "var(--br-text)" }}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={deletingEventId === ev.id || deleteEventCountLoading}
                              onClick={() => void handleDeleteEvent(ev)}
                              className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-white disabled:opacity-50"
                              style={{ backgroundColor: "var(--br-primary)" }}
                            >
                              {deletingEventId === ev.id
                                ? "Deleting event..."
                                : "Confirm Delete Event"}
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}

                  {isEditing && (
                    <tr>
                      <td colSpan={6} className="p-4" style={{ backgroundColor: "var(--br-bg)" }}>
                        <div className="space-y-3">
                          <div className="text-xs font-bold">
                            Edit Event Poster &amp; Watermark &mdash; {ev.name}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-semibold br-muted mb-1">
                                Event Name
                              </label>
                              <input
                                type="text"
                                value={editEvName}
                                onChange={(e) => setEditEvName(e.target.value)}
                                className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                                style={{
                                  backgroundColor: "var(--br-surface)",
                                  borderColor: "var(--br-border)",
                                  color: "var(--br-text)"
                                }}
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold br-muted mb-1">
                                Location
                              </label>
                              <input
                                type="text"
                                value={editEvLocation}
                                onChange={(e) => setEditEvLocation(e.target.value)}
                                className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                                style={{
                                  backgroundColor: "var(--br-surface)",
                                  borderColor: "var(--br-border)",
                                  color: "var(--br-text)"
                                }}
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold br-muted mb-1">
                                Distances
                              </label>
                              <input
                                type="text"
                                value={editEvDistances}
                                onChange={(e) => setEditEvDistances(e.target.value)}
                                className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                                style={{
                                  backgroundColor: "var(--br-surface)",
                                  borderColor: "var(--br-border)",
                                  color: "var(--br-text)"
                                }}
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold br-muted mb-1">
                                Event Watermark Text (Optional)
                              </label>
                              <input
                                type="text"
                                value={editEvWmText}
                                onChange={(e) => setEditEvWmText(e.target.value)}
                                placeholder="Defaults to Event Name"
                                className="w-full rounded-lg border px-2.5 py-1.5 text-xs"
                                style={{
                                  backgroundColor: "var(--br-surface)",
                                  borderColor: "var(--br-border)",
                                  color: "var(--br-text)"
                                }}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-semibold br-muted mb-1">
                                Event Poster Image (shown on Calendar)
                              </label>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => {
                                  const f = e.target.files?.[0] ?? null;
                                  setEditEvPosterFile(f);
                                  if (f) setRemoveEvPoster(false);
                                }}
                                className="w-full text-[11px] br-muted"
                              />
                              {!removeEvPoster && (editEvPosterFile || ev.poster_url) && (
                                <div className="mt-2 flex items-center gap-2">
                                  <img
                                    src={
                                      editEvPosterFile
                                        ? URL.createObjectURL(editEvPosterFile)
                                        : ev.poster_url || ""
                                    }
                                    alt="Event poster preview"
                                    className="w-12 h-16 rounded-lg object-cover border bg-black"
                                    style={{ borderColor: "var(--br-border)" }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditEvPosterFile(null);
                                      setRemoveEvPoster(true);
                                    }}
                                    className="px-2 py-1 rounded-lg border text-[11px] font-semibold"
                                    style={{
                                      backgroundColor: "var(--br-surface-2)",
                                      borderColor: "var(--br-border)",
                                      color: "var(--br-text)"
                                    }}
                                  >
                                    Remove Poster
                                  </button>
                                </div>
                              )}
                              {removeEvPoster && (
                                <div className="mt-1 text-[11px] br-muted">
                                  Poster will be removed on Save.
                                </div>
                              )}
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold br-muted mb-1">
                                Event Watermark Logo (stamped on bottom-left of new uploads)
                              </label>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => {
                                  const f = e.target.files?.[0] ?? null;
                                  setEditEvWmLogoFile(f);
                                  if (f) setRemoveEvWmLogo(false);
                                }}
                                className="w-full text-[11px] br-muted"
                              />
                              {!removeEvWmLogo && (editEvWmLogoFile || ev.watermark_logo_url) && (
                                <div className="mt-2 flex items-center gap-2">
                                  <img
                                    src={
                                      editEvWmLogoFile
                                        ? URL.createObjectURL(editEvWmLogoFile)
                                        : ev.watermark_logo_url || ""
                                    }
                                    alt="Event watermark logo preview"
                                    className="w-12 h-12 rounded-lg object-contain border bg-black p-1"
                                    style={{ borderColor: "var(--br-border)" }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditEvWmLogoFile(null);
                                      setRemoveEvWmLogo(true);
                                    }}
                                    className="px-2 py-1 rounded-lg border text-[11px] font-semibold"
                                    style={{
                                      backgroundColor: "var(--br-surface-2)",
                                      borderColor: "var(--br-border)",
                                      color: "var(--br-text)"
                                    }}
                                  >
                                    Remove Logo
                                  </button>
                                </div>
                              )}
                              {removeEvWmLogo && (
                                <div className="mt-1 text-[11px] br-muted">
                                  Watermark logo will be removed on Save.
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={savingEvEdit}
                              onClick={() => handleSaveEventEdit(ev)}
                              className="px-3.5 py-1.5 rounded-lg text-xs font-bold br-btn-primary disabled:opacity-60"
                            >
                              {savingEvEdit ? "Saving..." : "Save Event"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingEventId(null)}
                              className="px-3 py-1.5 rounded-lg border text-xs font-semibold"
                              style={{
                                backgroundColor: "var(--br-surface-2)",
                                borderColor: "var(--br-border)",
                                color: "var(--br-text)"
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

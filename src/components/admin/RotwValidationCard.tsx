"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useApp } from "@/context/AppContext";
import { getThumbUrl } from "@/lib/data";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

interface CandidateRow {
  id: string;
  event_id: string;
  photographer_id: string;
  bib_number: string;
  preview_url: string;
  legacy_votes: number;
  verified_votes: number;
  created_at: string;
}

interface WinnerRecord {
  id: string;
  week_start: string;
  week_end: string;
  photo_id: string;
  bib_number: string;
  verified_votes: number;
  status: "pending" | "approved" | "rejected";
  validated_by: string | null;
  validated_at: string | null;
}

async function getAuthHeader(): Promise<Record<string, string>> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return {};
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function RotwValidationCard() {
  const { events, photographers, isLiveSupabase, showToast } = useApp();

  const [loading, setLoading] = useState<boolean>(false);
  const [needsMigration, setNeedsMigration] = useState<boolean>(false);
  const [candidates, setCandidates] = useState<CandidateRow[]>([]);
  const [winners, setWinners] = useState<WinnerRecord[]>([]);
  const [currentWeek, setCurrentWeek] = useState<{
    weekStart: string;
    weekEnd: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const eventNameById = new Map(events.map((e) => [e.id, e.name]));
  const pgNameById = new Map(photographers.map((p) => [p.id, p.name]));

  const loadData = useCallback(async () => {
    if (!isLiveSupabase) return;
    setLoading(true);
    try {
      const headers = await getAuthHeader();
      const res = await fetch("/api/rotw/winners?admin=1", { headers });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        needsMigration?: boolean;
        candidates?: CandidateRow[];
        winners?: WinnerRecord[];
        currentWeek?: { weekStart: string; weekEnd: string };
      } | null;

      if (data?.needsMigration) {
        setNeedsMigration(true);
        return;
      }

      if (res.ok && data?.ok) {
        setNeedsMigration(false);
        setCandidates(data.candidates ?? []);
        setWinners(data.winners ?? []);
        setCurrentWeek(data.currentWeek ?? null);
      }
    } catch {
      // Leave quiet on transient network error
    } finally {
      setLoading(false);
    }
  }, [isLiveSupabase]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleAction(
    action: "approve" | "reject" | "remove",
    payload: { photoId?: string; winnerId?: string }
  ) {
    const key = payload.photoId || payload.winnerId || action;
    if (busyId) return;
    setBusyId(key);
    try {
      const headers = await getAuthHeader();
      const res = await fetch("/api/rotw/winners", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ action, ...payload })
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;

      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || "Could not update Runner of the Week winner.");
      }

      showToast(
        action === "approve"
          ? "Official Runner of the Week validated & announced on the gallery!"
          : action === "reject"
          ? "Winner marked as rejected and hidden from public announcement."
          : "Winner announcement removed."
      );
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  }

  if (!isLiveSupabase) return null;

  const activeApproved = winners.find((w) => w.status === "approved") ?? null;

  return (
    <div className="rounded-2xl border p-5 space-y-4 br-surface-flat">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold">Runner of the Week Verification</h3>
          <p className="text-xs br-muted mt-0.5">
            Review verified unique votes (1 per device) and approve the official winner banner shown on the gallery.
            {currentWeek ? ` · Week ${currentWeek.weekStart} to ${currentWeek.weekEnd}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="px-3 py-1.5 rounded-lg border text-xs font-semibold disabled:opacity-60"
          style={{
            backgroundColor: "var(--br-surface-2)",
            borderColor: "var(--br-border)",
            color: "var(--br-text)"
          }}
        >
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {needsMigration ? (
        <div
          className="rounded-xl border p-3 text-xs leading-relaxed"
          style={{ backgroundColor: "var(--br-bg)", borderColor: "var(--br-border)" }}
        >
          <strong className="font-bold">Setup required:</strong> Run{" "}
          <code className="font-mono font-semibold">
            supabase/migrations/005_verified_votes_and_rotw.sql
          </code>{" "}
          in Supabase &rarr; SQL Editor to enable verified per-device voting and official winner announcements.
        </div>
      ) : (
        <>
          {activeApproved && (
            <div
              className="rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-gold)"
              }}
            >
              <div className="space-y-0.5 text-xs sm:text-sm">
                <div className="font-bold" style={{ color: "var(--br-gold-text)" }}>
                  Currently Announced Winner · Bib #{activeApproved.bib_number}
                </div>
                <div className="br-muted br-tabular">
                  {activeApproved.verified_votes} verified votes · Week{" "}
                  {activeApproved.week_start} to {activeApproved.week_end}
                  {activeApproved.validated_by
                    ? ` · Validated by ${activeApproved.validated_by}`
                    : ""}
                </div>
              </div>
              <button
                type="button"
                disabled={busyId === activeApproved.id}
                onClick={() => void handleAction("remove", { winnerId: activeApproved.id })}
                className="px-3 py-1.5 rounded-lg border text-xs font-semibold disabled:opacity-60"
                style={{
                  backgroundColor: "var(--br-surface-2)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
              >
                {busyId === activeApproved.id ? "Removing..." : "Remove Banner"}
              </button>
            </div>
          )}

          {candidates.length === 0 ? (
            <div className="text-xs br-muted">
              No photos uploaded in the last 7 days yet.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="text-xs font-semibold br-muted">
                Top Leading Photos (Last 7 Days)
              </div>
              <div className="space-y-2">
                {candidates.map((c, idx) => {
                  const isApprovedNow = activeApproved?.photo_id === c.id;
                  return (
                    <div
                      key={c.id}
                      className="rounded-xl border p-3 flex items-center justify-between gap-3"
                      style={{
                        backgroundColor: "var(--br-bg)",
                        borderColor: isApprovedNow ? "var(--br-gold)" : "var(--br-border)"
                      }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-xs font-extrabold br-muted w-4 shrink-0 br-tabular">
                          #{idx + 1}
                        </span>
                        <img
                          src={getThumbUrl(c.preview_url)}
                          alt={`Bib ${c.bib_number}`}
                          loading="lazy"
                          className="w-10 h-12 rounded-lg object-cover object-top border shrink-0"
                          style={{ borderColor: "var(--br-border)" }}
                        />
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold truncate">
                            Bib #{c.bib_number} · {eventNameById.get(c.event_id) ?? "Race Event"}
                          </div>
                          <div className="text-xs br-muted truncate br-tabular">
                            Shot by {pgNameById.get(c.photographer_id) ?? "Crew"} ·{" "}
                            <strong style={{ color: "var(--br-green-text)" }}>
                              {c.verified_votes} verified
                            </strong>
                            {c.legacy_votes !== c.verified_votes
                              ? ` (${c.legacy_votes} total)`
                              : ""}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busyId === c.id || isApprovedNow}
                        onClick={() => void handleAction("approve", { photoId: c.id })}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold text-white shrink-0 disabled:opacity-60"
                        style={{
                          backgroundColor: isApprovedNow
                            ? "var(--br-green)"
                            : "var(--br-primary)"
                        }}
                      >
                        {isApprovedNow
                          ? "Announced ✓"
                          : busyId === c.id
                          ? "Approving..."
                          : "Validate & Announce"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

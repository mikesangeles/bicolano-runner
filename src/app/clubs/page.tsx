"use client";

import React, { useEffect, useState } from "react";
import { useApp } from "@/context/AppContext";

const STORAGE_CLUBS_KEY = "br_joined_clubs_v1";

export default function ClubsPage() {
  const { clubs, showToast } = useApp();
  const [joinedIds, setJoinedIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_CLUBS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed)) setJoinedIds(parsed);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const activeClubs = clubs.filter((c) => c.is_active);

  function toggleJoin(id: string, name: string) {
    setJoinedIds((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(STORAGE_CLUBS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      showToast(exists ? `Left ${name} schedule alerts` : `Joined ${name} weekly LSD alerts!`);
      return next;
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold">Bicol Running Clubs &amp; Weekly LSDs</h1>
        <p className="text-sm br-muted mt-1">
          Find a pace group near Legazpi, Naga, Sorsogon, or CamSur.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {activeClubs.map((club) => {
          const joined = joinedIds.includes(club.id);
          return (
            <article key={club.id} className="rounded-2xl border p-4 space-y-2.5 br-surface-flat">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold">{club.name}</h2>
                <span className="text-sm br-muted br-tabular">{club.member_count}</span>
              </div>
              <p className="text-sm br-muted">{club.area}</p>
              <p className="text-sm">
                <strong>Weekly LSD:</strong> {club.schedule}
              </p>
              <p className="text-sm">
                <strong>Pace:</strong> {club.pace_info}
              </p>
              <button
                type="button"
                onClick={() => toggleJoin(club.id, club.name)}
                className="w-full mt-1 py-2 rounded-xl text-sm font-semibold transition-colors"
                style={
                  joined
                    ? { backgroundColor: "var(--br-green)", color: "#FFFFFF" }
                    : { backgroundColor: "var(--br-surface-2)", color: "var(--br-text)" }
                }
              >
                {joined ? "Joined Meetup Alerts ✓" : "Join Group & Weekly Alerts"}
              </button>
            </article>
          );
        })}
      </div>
    </div>
  );
}

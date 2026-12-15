"use client";

import React, { useState } from "react";
import { useApp } from "@/context/AppContext";
import { formatPeso, uploadFileToBucket } from "@/lib/data";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import type { Photographer, PhotographerRole } from "@/types/database";

export function TeamCrewTab({ currentCrew }: { currentCrew: Photographer }) {
  const { photographers, setPhotographers, photos, unlockRequests, isLiveSupabase, showToast } =
    useApp();

  const isSuperAdmin = currentCrew.role === "super_admin";

  // New photographer form state (Super Admin)
  const [name, setName] = useState<string>("");
  const [handle, setHandle] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [role, setRole] = useState<PhotographerRole>("photographer");
  const [beat, setBeat] = useState<string>("");
  const [gcashNumber, setGcashNumber] = useState<string>("");
  const [adding, setAdding] = useState<boolean>(false);

  // Self-profile edit state (for regular Photographer role)
  const [myHandle, setMyHandle] = useState<string>(currentCrew.handle);
  const [myBeat, setMyBeat] = useState<string>(currentCrew.primary_beat);
  const [myGcash, setMyGcash] = useState<string>(currentCrew.gcash_number ?? "");
  const [myQrFile, setMyQrFile] = useState<File | null>(null);
  const [savingSelf, setSavingSelf] = useState<boolean>(false);

  async function handleAddPhotographer(e: React.FormEvent) {
    e.preventDefault();
    if (!isSuperAdmin || !name.trim() || !email.trim() || adding) return;
    setAdding(true);

    try {
      const payload = {
        auth_user_id: null,
        name: name.trim(),
        handle: handle.trim() || `@${name.trim().toLowerCase().replace(/\s+/g, "")}`,
        email: email.trim().toLowerCase(),
        role,
        primary_beat: beat.trim() || "Race Coverage",
        gcash_number: gcashNumber.trim() || null,
        gcash_qr_url: null,
        is_active: true
      };

      let saved: Photographer = {
        ...payload,
        id: `local-pg-${Date.now()}`
      };

      const supabase = createBrowserSupabaseClient();
      if (supabase && isLiveSupabase) {
        const { data, error } = await supabase
          .from("photographers")
          .insert(payload)
          .select("*")
          .single();
        if (error) throw new Error(error.message);
        if (data) saved = data as Photographer;
      }

      setPhotographers((prev) => [...prev, saved]);
      setName("");
      setHandle("");
      setEmail("");
      setBeat("");
      setGcashNumber("");
      showToast(
        `Added ${saved.name} (${saved.role}). Once they sign up with ${saved.email}, their account links automatically!`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not add photographer");
    } finally {
      setAdding(false);
    }
  }

  async function updateCrewMember(
    id: string,
    patch: Partial<Photographer>,
    toastText?: string
  ) {
    const supabase = createBrowserSupabaseClient();
    if (supabase && isLiveSupabase) {
      const { error } = await supabase
        .from("photographers")
        .update(patch)
        .eq("id", id);
      if (error) {
        showToast(error.message);
        return;
      }
    }
    setPhotographers((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch } : p))
    );
    if (toastText) showToast(toastText);
  }

  async function handleSaveSelfProfile(e: React.FormEvent) {
    e.preventDefault();
    if (savingSelf) return;
    setSavingSelf(true);
    try {
      let qrUrl = currentCrew.gcash_qr_url;
      const supabase = createBrowserSupabaseClient();
      if (myQrFile) {
        if (supabase && isLiveSupabase) {
          const ext = myQrFile.name.split(".").pop() || "jpg";
          qrUrl = await uploadFileToBucket(
            "race-photos",
            `qr/${currentCrew.id}.${ext}`,
            myQrFile
          );
        } else {
          qrUrl = URL.createObjectURL(myQrFile);
        }
      }

      await updateCrewMember(
        currentCrew.id,
        {
          handle: myHandle.trim() || currentCrew.handle,
          primary_beat: myBeat.trim() || currentCrew.primary_beat,
          gcash_number: myGcash.trim() || null,
          gcash_qr_url: qrUrl
        },
        "Your photographer profile and GCash details have been updated!"
      );
      setMyQrFile(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setSavingSelf(false);
    }
  }

  // Regular Photographer View: Own Profile & Stats Only
  if (!isSuperAdmin) {
    const myPhotos = photos.filter((p) => p.photographer_id === currentCrew.id);
    const myTips = unlockRequests
      .filter((r) => r.photographer_id === currentCrew.id && r.request_type === "tip")
      .reduce((sum, r) => sum + r.amount_php, 0);

    return (
      <div className="space-y-5">
        <div className="rounded-2xl border p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 br-surface-flat br-tabular">
          <div>
            <div className="text-xs br-muted">My Uploaded Photos</div>
            <div className="text-2xl font-extrabold mt-1">{myPhotos.length}</div>
          </div>
          <div>
            <div className="text-xs br-muted">My Free Downloads</div>
            <div className="text-2xl font-extrabold mt-1">
              {myPhotos.reduce((sum, p) => sum + p.free_downloads, 0)}
            </div>
          </div>
          <div>
            <div className="text-xs br-muted">Direct GCash Tips Logged</div>
            <div className="text-2xl font-extrabold mt-1" style={{ color: "var(--br-green-text)" }}>
              {formatPeso(myTips)}
            </div>
          </div>
        </div>

        <form
          onSubmit={handleSaveSelfProfile}
          className="rounded-2xl border p-5 space-y-4 br-surface-flat"
        >
          <div>
            <h2 className="text-base font-bold">My Photographer Profile &amp; Direct Tip GCash</h2>
            <p className="text-sm br-muted mt-0.5">
              Update your credit handle and personal GCash QR/number for runner tips.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="self-handle" className="block text-xs font-semibold mb-1">
                Handle
              </label>
              <input
                id="self-handle"
                type="text"
                value={myHandle}
                onChange={(e) => setMyHandle(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-sm"
                style={{
                  backgroundColor: "var(--br-bg)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
              />
            </div>
            <div>
              <label htmlFor="self-beat" className="block text-xs font-semibold mb-1">
                Primary Beat
              </label>
              <input
                id="self-beat"
                type="text"
                value={myBeat}
                onChange={(e) => setMyBeat(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-sm"
                style={{
                  backgroundColor: "var(--br-bg)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
              />
            </div>
            <div>
              <label htmlFor="self-gcash" className="block text-xs font-semibold mb-1">
                Personal GCash Number
              </label>
              <input
                id="self-gcash"
                type="text"
                value={myGcash}
                onChange={(e) => setMyGcash(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-sm"
                style={{
                  backgroundColor: "var(--br-bg)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
              />
            </div>
          </div>

          <div>
            <label htmlFor="self-qr" className="block text-xs font-semibold mb-1">
              Upload Personal GCash QR Image
            </label>
            <input
              id="self-qr"
              type="file"
              accept="image/*"
              onChange={(e) => setMyQrFile(e.target.files?.[0] ?? null)}
              className="text-xs br-muted"
            />
          </div>

          <button
            type="submit"
            disabled={savingSelf}
            className="px-5 py-2.5 rounded-xl text-sm font-bold br-btn-primary disabled:opacity-60"
          >
            {savingSelf ? "Saving..." : "Save My Profile"}
          </button>
        </form>
      </div>
    );
  }

  // Super Admin View (Mike): Add Unlimited Crew + Manage Roles & GCash
  return (
    <div className="space-y-6">
      <form
        onSubmit={handleAddPhotographer}
        className="rounded-2xl border p-5 space-y-4 br-surface-flat"
      >
        <div>
          <h2 className="text-base font-bold">+ Add Photographer to Crew</h2>
          <p className="text-sm br-muted mt-0.5">
            Add as many additional photographers as needed. Once they sign in using the same email, their portal permissions bind automatically.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label htmlFor="add-pg-name" className="block text-xs font-semibold mb-1">
              Name
            </label>
            <input
              id="add-pg-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Carlo"
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            />
          </div>
          <div>
            <label htmlFor="add-pg-email" className="block text-xs font-semibold mb-1">
              Login Email
            </label>
            <input
              id="add-pg-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="carlo@gmail.com"
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            />
          </div>
          <div>
            <label htmlFor="add-pg-role" className="block text-xs font-semibold mb-1">
              Role
            </label>
            <select
              id="add-pg-role"
              value={role}
              onChange={(e) => setRole(e.target.value as PhotographerRole)}
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            >
              <option value="photographer">Photographer (Upload &amp; Own Profile)</option>
              <option value="super_admin">Super Admin (Full Settings)</option>
            </select>
          </div>
          <div>
            <label htmlFor="add-pg-handle" className="block text-xs font-semibold mb-1">
              Credit Handle
            </label>
            <input
              id="add-pg-handle"
              type="text"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="@carlopictures"
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            />
          </div>
          <div>
            <label htmlFor="add-pg-beat" className="block text-xs font-semibold mb-1">
              Primary Beat
            </label>
            <input
              id="add-pg-beat"
              type="text"
              value={beat}
              onChange={(e) => setBeat(e.target.value)}
              placeholder="KM 15 / Trail Sweeper"
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            />
          </div>
          <div>
            <label htmlFor="add-pg-gcash" className="block text-xs font-semibold mb-1">
              Personal GCash # (for Tips)
            </label>
            <input
              id="add-pg-gcash"
              type="text"
              value={gcashNumber}
              onChange={(e) => setGcashNumber(e.target.value)}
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

        <button
          type="submit"
          disabled={adding}
          className="px-5 py-2.5 rounded-xl text-sm font-bold br-btn-primary disabled:opacity-60"
        >
          {adding ? "Adding..." : "+ Add Photographer"}
        </button>
      </form>

      {/* Crew Roster Table */}
      <div className="rounded-2xl border p-5 space-y-4 br-surface-flat">
        <div>
          <h2 className="text-base font-bold">Crew Roster ({photographers.length})</h2>
          <p className="text-sm br-muted mt-0.5">
            Edit roles, GCash numbers, or pause inactive members without losing credit on older race photos.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm br-tabular">
            <thead>
              <tr className="border-b br-muted" style={{ borderColor: "var(--br-border)" }}>
                <th className="py-2 pr-4 font-semibold">Photographer</th>
                <th className="py-2 pr-4 font-semibold">Email</th>
                <th className="py-2 pr-4 font-semibold">Role</th>
                <th className="py-2 pr-4 font-semibold">GCash # (Tips)</th>
                <th className="py-2 pr-4 font-semibold">Photos</th>
                <th className="py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: "var(--br-border)" }}>
              {photographers.map((pg) => {
                const count = photos.filter((p) => p.photographer_id === pg.id).length;
                return (
                  <tr key={pg.id}>
                    <td className="py-3 pr-4">
                      <div className="font-bold">{pg.name}</div>
                      <div className="text-xs br-muted">
                        {pg.handle} · {pg.primary_beat}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-xs br-muted">{pg.email}</td>
                    <td className="py-3 pr-4">
                      <select
                        value={pg.role}
                        onChange={(e) =>
                          updateCrewMember(
                            pg.id,
                            { role: e.target.value as PhotographerRole },
                            `Updated ${pg.name}'s role`
                          )
                        }
                        className="rounded-lg border px-2 py-1 text-xs font-semibold"
                        style={{
                          backgroundColor: "var(--br-bg)",
                          borderColor: "var(--br-border)",
                          color: "var(--br-text)"
                        }}
                      >
                        <option value="photographer">Photographer</option>
                        <option value="super_admin">Super Admin</option>
                      </select>
                    </td>
                    <td className="py-3 pr-4">
                      <input
                        type="text"
                        defaultValue={pg.gcash_number ?? ""}
                        onBlur={(e) => {
                          const val = e.target.value.trim() || null;
                          if (val !== pg.gcash_number) {
                            void updateCrewMember(
                              pg.id,
                              { gcash_number: val },
                              `Updated ${pg.name}'s GCash #`
                            );
                          }
                        }}
                        className="w-32 rounded-lg border px-2 py-1 text-xs"
                        style={{
                          backgroundColor: "var(--br-bg)",
                          borderColor: "var(--br-border)",
                          color: "var(--br-text)"
                        }}
                      />
                    </td>
                    <td className="py-3 pr-4">{count}</td>
                    <td className="py-3">
                      <button
                        type="button"
                        onClick={() =>
                          updateCrewMember(
                            pg.id,
                            { is_active: !pg.is_active },
                            `${pg.name} marked ${!pg.is_active ? "Active" : "Paused"}`
                          )
                        }
                        className="px-3 py-1 rounded-lg text-xs font-semibold"
                        style={{
                          backgroundColor: pg.is_active
                            ? "var(--br-green)"
                            : "var(--br-surface-2)",
                          color: pg.is_active ? "#FFFFFF" : "var(--br-muted)"
                        }}
                      >
                        {pg.is_active ? "Active" : "Paused"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import { useApp } from "@/context/AppContext";
import { formatPeso, uploadFileToBucket } from "@/lib/data";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { RotwValidationCard } from "@/components/admin/RotwValidationCard";
import type { Photographer, PhotographerRole } from "@/types/database";

interface IssuedCredentials {
  name: string;
  email: string;
  password: string;
  mode: "created" | "reset";
}

interface CrewAuthApiResponse {
  enabled?: boolean;
  ok?: boolean;
  auth_user_id?: string;
  mode?: string;
  skipped?: boolean;
  error?: string;
}

function generateTempPassword(): string {
  const charset = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const randomValues = new Uint32Array(6);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(randomValues);
  } else {
    for (let i = 0; i < randomValues.length; i += 1) {
      randomValues[i] = Math.floor(Math.random() * charset.length);
    }
  }
  let suffix = "";
  for (let i = 0; i < randomValues.length; i += 1) {
    suffix += charset[randomValues[i] % charset.length];
  }
  return `Bicol-${suffix}`;
}

async function getAuthHeader(): Promise<Record<string, string>> {
  const supabase = createBrowserSupabaseClient();
  if (!supabase) return {};
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function TeamCrewTab({ currentCrew }: { currentCrew: Photographer }) {
  const {
    photographers,
    setPhotographers,
    photos,
    photoStats,
    unlockRequests,
    isLiveSupabase,
    showToast
  } = useApp();

  const isSuperAdmin = currentCrew.role === "super_admin";

  // Server-side crew login management availability (null = checking)
  const [authMgmtEnabled, setAuthMgmtEnabled] = useState<boolean | null>(
    isLiveSupabase ? null : true
  );
  const [authMgmtError, setAuthMgmtError] = useState<string | null>(null);

  // New photographer form state (Super Admin)
  const [name, setName] = useState<string>("");
  const [handle, setHandle] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [role, setRole] = useState<PhotographerRole>("photographer");
  const [beat, setBeat] = useState<string>("");
  const [gcashNumber, setGcashNumber] = useState<string>("");
  const [tempPassword, setTempPassword] = useState<string>("");
  const [adding, setAdding] = useState<boolean>(false);

  // Copyable credentials card after creating or resetting a crew login
  const [lastIssuedCreds, setLastIssuedCreds] = useState<IssuedCredentials | null>(null);

  // Inline Edit Photographer state (Super Admin)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState<string>("");
  const [editHandle, setEditHandle] = useState<string>("");
  const [editEmail, setEditEmail] = useState<string>("");
  const [editBeat, setEditBeat] = useState<string>("");
  const [editGcash, setEditGcash] = useState<string>("");
  const [editQrFile, setEditQrFile] = useState<File | null>(null);
  const [removeEditQr, setRemoveEditQr] = useState<boolean>(false);
  const [savingEdit, setSavingEdit] = useState<boolean>(false);

  // Inline Create Login / Reset Password state (Super Admin)
  const [resettingId, setResettingId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState<string>("");
  const [savingReset, setSavingReset] = useState<boolean>(false);

  // Self-profile edit state (for regular Photographer role)
  const [myHandle, setMyHandle] = useState<string>(currentCrew.handle);
  const [myBeat, setMyBeat] = useState<string>(currentCrew.primary_beat);
  const [myGcash, setMyGcash] = useState<string>(currentCrew.gcash_number ?? "");
  const [myQrFile, setMyQrFile] = useState<File | null>(null);
  const [removeMyQr, setRemoveMyQr] = useState<boolean>(false);
  const [savingSelf, setSavingSelf] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;

    async function checkCrewAuthAvailability() {
      if (!isSuperAdmin || !isLiveSupabase) {
        if (!cancelled) {
          setAuthMgmtEnabled(!isLiveSupabase);
          setAuthMgmtError(null);
        }
        return;
      }

      try {
        const headers = await getAuthHeader();
        const res = await fetch("/api/admin/crew-auth", {
          method: "GET",
          headers
        });
        const data = (await res.json().catch(() => ({}))) as CrewAuthApiResponse;
        if (!res.ok) {
          if (!cancelled) {
            setAuthMgmtEnabled(false);
            setAuthMgmtError(data.error || `Crew auth check failed (HTTP ${res.status}).`);
          }
          return;
        }
        if (!cancelled) {
          setAuthMgmtEnabled(Boolean(data.enabled));
          setAuthMgmtError(null);
        }
      } catch {
        if (!cancelled) {
          setAuthMgmtEnabled(false);
          setAuthMgmtError("Could not reach /api/admin/crew-auth.");
        }
      }
    }

    void checkCrewAuthAvailability();
    return () => {
      cancelled = true;
    };
  }, [isSuperAdmin, isLiveSupabase]);

  async function callCrewAuthApi(payload: {
    action: "set_password" | "sync_email" | "toggle_access";
    photographerId: string;
    password?: string;
    is_active?: boolean;
  }): Promise<CrewAuthApiResponse> {
    const authHeaders = await getAuthHeader();
    const res = await fetch("/api/admin/crew-auth", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...authHeaders
      },
      body: JSON.stringify(payload)
    });
    const data = (await res.json().catch(() => ({}))) as CrewAuthApiResponse;
    if (!res.ok || !data.ok) {
      throw new Error(data.error || "Crew login action failed.");
    }
    return data;
  }

  async function handleAddPhotographer(e: React.FormEvent) {
    e.preventDefault();
    if (!isSuperAdmin || !name.trim() || !email.trim() || adding) return;

    const cleanTempPass = tempPassword.trim();
    if (cleanTempPass && cleanTempPass.length < 8) {
      showToast("Temporary password must be at least 8 characters.");
      return;
    }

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
      setTempPassword("");

      if (cleanTempPass) {
        if (supabase && isLiveSupabase) {
          if (authMgmtEnabled) {
            try {
              const authRes = await callCrewAuthApi({
                action: "set_password",
                photographerId: saved.id,
                password: cleanTempPass
              });
              if (authRes.auth_user_id) {
                setPhotographers((prev) =>
                  prev.map((p) =>
                    p.id === saved.id ? { ...p, auth_user_id: authRes.auth_user_id ?? null } : p
                  )
                );
              }
              setLastIssuedCreds({
                name: saved.name,
                email: saved.email,
                password: cleanTempPass,
                mode: "created"
              });
              showToast(`Added ${saved.name} and created their portal login!`);
            } catch (authErr) {
              showToast(
                `Added ${saved.name} to roster, but login creation failed: ${
                  authErr instanceof Error ? authErr.message : "Unknown error"
                }`
              );
            }
          } else {
            showToast(
              `Added ${saved.name} to roster. Add SUPABASE_SERVICE_ROLE_KEY in Vercel or create their login in Supabase Auth.`
            );
          }
        } else {
          setPhotographers((prev) =>
            prev.map((p) =>
              p.id === saved.id ? { ...p, auth_user_id: `demo-auth-${Date.now()}` } : p
            )
          );
          setLastIssuedCreds({
            name: saved.name,
            email: saved.email,
            password: cleanTempPass,
            mode: "created"
          });
          showToast(`Demo: Added ${saved.name} with temporary password!`);
        }
      } else {
        showToast(
          `Added ${saved.name} (${saved.role}). You can create their login below or let them sign in with ${saved.email}.`
        );
      }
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
  ): Promise<boolean> {
    const supabase = createBrowserSupabaseClient();
    if (supabase && isLiveSupabase) {
      const { error } = await supabase
        .from("photographers")
        .update(patch)
        .eq("id", id);
      if (error) {
        showToast(error.message);
        return false;
      }
    }
    setPhotographers((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch } : p))
    );
    if (toastText) showToast(toastText);
    return true;
  }

  function startEditingRow(pg: Photographer) {
    if (editingId === pg.id) {
      setEditingId(null);
      setEditQrFile(null);
      setRemoveEditQr(false);
      return;
    }
    setResettingId(null);
    setEditingId(pg.id);
    setEditName(pg.name);
    setEditHandle(pg.handle);
    setEditEmail(pg.email);
    setEditBeat(pg.primary_beat);
    setEditGcash(pg.gcash_number ?? "");
    setEditQrFile(null);
    setRemoveEditQr(false);
  }

  async function handleSaveRowEdit(pg: Photographer) {
    if (savingEdit || !editName.trim() || !editEmail.trim()) return;
    setSavingEdit(true);

    try {
      const nextEmail = editEmail.trim().toLowerCase();
      const emailChanged = nextEmail !== pg.email.trim().toLowerCase();

      let nextQrUrl: string | null = removeEditQr ? null : pg.gcash_qr_url;
      const supabase = createBrowserSupabaseClient();
      if (editQrFile) {
        if (supabase && isLiveSupabase) {
          const ext = editQrFile.name.split(".").pop() || "jpg";
          const uploadedUrl = await uploadFileToBucket(
            "race-photos",
            `qr/${pg.id}.${ext}`,
            editQrFile
          );
          nextQrUrl = uploadedUrl ? `${uploadedUrl}?v=${Date.now()}` : null;
        } else {
          nextQrUrl = URL.createObjectURL(editQrFile);
        }
      }

      const patch: Partial<Photographer> = {
        name: editName.trim(),
        handle: editHandle.trim() || pg.handle,
        email: nextEmail,
        primary_beat: editBeat.trim() || "Race Coverage",
        gcash_number: editGcash.trim() || null,
        gcash_qr_url: nextQrUrl
      };

      const savedOk = await updateCrewMember(pg.id, patch);
      if (!savedOk) return;

      if (emailChanged && pg.auth_user_id && isLiveSupabase) {
        if (authMgmtEnabled) {
          try {
            await callCrewAuthApi({
              action: "sync_email",
              photographerId: pg.id
            });
            showToast(`Updated ${editName.trim()} and synced login email!`);
          } catch (syncErr) {
            showToast(
              `Saved profile, but login email sync failed: ${
                syncErr instanceof Error ? syncErr.message : "Unknown error"
              }`
            );
          }
        } else {
          showToast(
            `Saved profile! Update their login email in Supabase Authentication → Users as well.`
          );
        }
      } else {
        showToast(`Updated ${editName.trim()}'s profile!`);
      }

      setEditingId(null);
      setEditQrFile(null);
      setRemoveEditQr(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update photographer");
    } finally {
      setSavingEdit(false);
    }
  }

  function startResetPasswordRow(pg: Photographer) {
    if (resettingId === pg.id) {
      setResettingId(null);
      setResetPassword("");
      return;
    }
    setEditingId(null);
    setResettingId(pg.id);
    setResetPassword(generateTempPassword());
  }

  async function handleSaveRowPassword(pg: Photographer) {
    const cleanPass = resetPassword.trim();
    if (cleanPass.length < 8) {
      showToast("Temporary password must be at least 8 characters.");
      return;
    }

    setSavingReset(true);
    try {
      const mode: "created" | "reset" = pg.auth_user_id ? "reset" : "created";

      if (isLiveSupabase) {
        const res = await callCrewAuthApi({
          action: "set_password",
          photographerId: pg.id,
          password: cleanPass
        });
        if (res.auth_user_id) {
          setPhotographers((prev) =>
            prev.map((item) =>
              item.id === pg.id ? { ...item, auth_user_id: res.auth_user_id ?? null } : item
            )
          );
        }
      } else {
        setPhotographers((prev) =>
          prev.map((item) =>
            item.id === pg.id
              ? { ...item, auth_user_id: item.auth_user_id ?? `demo-auth-${Date.now()}` }
              : item
          )
        );
      }

      setLastIssuedCreds({
        name: pg.name,
        email: pg.email,
        password: cleanPass,
        mode
      });
      setResettingId(null);
      setResetPassword("");
      showToast(
        mode === "created"
          ? `Created portal login for ${pg.name}!`
          : `Updated temporary password for ${pg.name}!`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to set password");
    } finally {
      setSavingReset(false);
    }
  }

  async function handleToggleActive(pg: Photographer) {
    if (pg.id === currentCrew.id) {
      showToast("You cannot pause your own Super Admin account.");
      return;
    }

    const nextActive = !pg.is_active;
    const ok = await updateCrewMember(pg.id, { is_active: nextActive });
    if (!ok) return;

    if (isLiveSupabase && authMgmtEnabled && pg.auth_user_id) {
      try {
        await callCrewAuthApi({
          action: "toggle_access",
          photographerId: pg.id,
          is_active: nextActive
        });
      } catch (err) {
        showToast(
          `${pg.name} marked ${nextActive ? "Active" : "Paused"} in app, but auth sync failed: ${
            err instanceof Error ? err.message : "Unknown error"
          }`
        );
        return;
      }
    }

    showToast(
      nextActive
        ? `${pg.name} reactivated and can sign in again.`
        : `${pg.name} paused — portal access blocked, older photo credits preserved.`
    );
  }

  async function handleCopyInvite(creds: IssuedCredentials) {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const invite = [
      `Hi ${creds.name}! Ready na yung photographer login mo sa Team Bicolano Runner app.`,
      ``,
      `Portal Link: ${origin}/admin`,
      `Email: ${creds.email}`,
      `Temp Password: ${creds.password}`,
      ``,
      `Pagka-login mo, click "Change Password" sa taas para mapalitan mo ng sarili mong password. Salamat!`
    ].join("\n");

    try {
      await navigator.clipboard.writeText(invite);
      showToast("Copied Messenger invite with login details!");
    } catch {
      showToast("Could not access clipboard automatically — copy the details from the card above.");
    }
  }

  async function handleSaveSelfProfile(e: React.FormEvent) {
    e.preventDefault();
    if (savingSelf) return;
    setSavingSelf(true);
    try {
      let qrUrl: string | null = removeMyQr ? null : currentCrew.gcash_qr_url;
      const supabase = createBrowserSupabaseClient();
      if (myQrFile) {
        if (supabase && isLiveSupabase) {
          const ext = myQrFile.name.split(".").pop() || "jpg";
          const uploadedUrl = await uploadFileToBucket(
            "race-photos",
            `qr/${currentCrew.id}.${ext}`,
            myQrFile
          );
          qrUrl = uploadedUrl ? `${uploadedUrl}?v=${Date.now()}` : null;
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
      setRemoveMyQr(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setSavingSelf(false);
    }
  }

  // Use full server-side photoStats so totals remain 100% accurate after page refresh.
  const statsSource = photoStats.length > 0 ? photoStats : photos;

  // Regular Photographer View: Own Profile & Stats Only
  if (!isSuperAdmin) {
    const myPhotos = statsSource.filter((p) => p.photographer_id === currentCrew.id);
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
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                setMyQrFile(file);
                if (file) setRemoveMyQr(false);
              }}
              className="text-xs br-muted"
            />
            {!removeMyQr && (myQrFile || currentCrew.gcash_qr_url) && (
              <div className="mt-2 flex items-center gap-2.5">
                <img
                  src={
                    myQrFile
                      ? URL.createObjectURL(myQrFile)
                      : currentCrew.gcash_qr_url || ""
                  }
                  alt="Saved Personal GCash QR"
                  className="w-14 h-14 rounded-lg object-contain bg-white p-1 border"
                  style={{ borderColor: "var(--br-border)" }}
                />
                <div className="space-y-1">
                  <div className="text-[11px] br-muted">
                    {myQrFile ? "New QR selected (click Save)" : "Current Saved QR"}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMyQrFile(null);
                      setRemoveMyQr(true);
                    }}
                    className="px-2.5 py-1 rounded-lg border text-[11px] font-semibold"
                    style={{
                      backgroundColor: "var(--br-surface-2)",
                      borderColor: "var(--br-border)",
                      color: "var(--br-text)"
                    }}
                  >
                    Remove QR
                  </button>
                </div>
              </div>
            )}
            {removeMyQr && (
              <div className="mt-2 text-[11px] br-muted">
                QR will be removed when you click Save My Profile.
              </div>
            )}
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

  // Super Admin View (Mike): Add Unlimited Crew + Manage Logins, Roles & GCash
  const portalUrl =
    typeof window !== "undefined" ? `${window.location.origin}/admin` : "/admin";

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleAddPhotographer}
        className="rounded-2xl border p-5 space-y-4 br-surface-flat"
      >
        <div>
          <h2 className="text-base font-bold">+ Add Photographer to Crew</h2>
          <p className="text-sm br-muted mt-0.5">
            Add as many additional photographers as needed and set a temporary password so they can log in right away.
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

          {(!isLiveSupabase || authMgmtEnabled !== false) && (
            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor="add-pg-temp-pass" className="block text-xs font-semibold mb-1">
                Temporary Password (Optional &mdash; creates login now)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  id="add-pg-temp-pass"
                  type="text"
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  placeholder="Min 8 characters or click Generate"
                  className="flex-1 min-w-[200px] rounded-xl border px-3 py-2 text-sm font-mono"
                  style={{
                    backgroundColor: "var(--br-bg)",
                    borderColor: "var(--br-border)",
                    color: "var(--br-text)"
                  }}
                />
                <button
                  type="button"
                  onClick={() => setTempPassword(generateTempPassword())}
                  className="px-3.5 py-2 rounded-xl border text-xs font-semibold"
                  style={{
                    backgroundColor: "var(--br-surface-2)",
                    borderColor: "var(--br-border)",
                    color: "var(--br-text)"
                  }}
                >
                  Generate
                </button>
              </div>
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={adding}
          className="px-5 py-2.5 rounded-xl text-sm font-bold br-btn-primary disabled:opacity-60"
        >
          {adding ? "Adding..." : "+ Add Photographer"}
        </button>
      </form>

      {/* Copyable Credentials Banner */}
      {lastIssuedCreds && (
        <div
          className="rounded-2xl border p-4 sm:p-5 space-y-3"
          style={{
            backgroundColor: "var(--br-surface)",
            borderColor: "var(--br-green)"
          }}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span
                className="inline-block px-2 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wide"
                style={{
                  backgroundColor: "var(--br-green)",
                  color: "#FFFFFF"
                }}
              >
                {lastIssuedCreds.mode === "created" ? "New Login Ready" : "Password Updated"}
              </span>
              <h3 className="text-base font-bold mt-1.5">
                Send Login Details to {lastIssuedCreds.name}
              </h3>
              <p className="text-xs br-muted mt-0.5">
                Copy and paste this to Messenger. Ask them to click &ldquo;Change Password&rdquo; once signed in.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopyInvite(lastIssuedCreds)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold br-btn-primary"
              >
                Copy Messenger Invite
              </button>
              <button
                type="button"
                onClick={() => setLastIssuedCreds(null)}
                className="px-3 py-2 rounded-xl border text-xs font-semibold"
                style={{
                  backgroundColor: "var(--br-surface-2)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
              >
                Done / Hide
              </button>
            </div>
          </div>

          <div
            className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-xl border p-3 text-xs"
            style={{
              backgroundColor: "var(--br-bg)",
              borderColor: "var(--br-border)"
            }}
          >
            <div>
              <div className="br-muted">Portal URL</div>
              <div className="font-semibold break-all mt-0.5">{portalUrl}</div>
            </div>
            <div>
              <div className="br-muted">Email</div>
              <div className="font-semibold break-all mt-0.5">{lastIssuedCreds.email}</div>
            </div>
            <div>
              <div className="br-muted">Temporary Password</div>
              <div className="font-mono font-bold mt-0.5">{lastIssuedCreds.password}</div>
            </div>
          </div>
        </div>
      )}

      {/* Runner of the Week Verification & Official Winner Announcement */}
      <RotwValidationCard />

      {/* Crew Roster Table */}
      <div className="rounded-2xl border p-5 space-y-4 br-surface-flat">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">Crew Roster ({photographers.length})</h2>
            <p className="text-sm br-muted mt-0.5">
              Edit profiles, manage portal logins, update GCash numbers, or pause inactive members without losing credit on older race photos.
            </p>
          </div>
          <div
            className="rounded-xl border px-3.5 py-2 text-xs br-tabular shrink-0"
            style={{
              backgroundColor: "var(--br-bg)",
              borderColor: "var(--br-border)"
            }}
          >
            <span className="br-muted">Total Photos:</span>{" "}
            <strong className="font-bold">{statsSource.length}</strong>
            <span className="br-muted mx-2">·</span>
            <span className="br-muted">Total Downloads:</span>{" "}
            <strong className="font-bold" style={{ color: "var(--br-green-text)" }}>
              {statsSource.reduce((sum, p) => sum + p.free_downloads, 0)}
            </strong>
          </div>
        </div>

        {isLiveSupabase && authMgmtEnabled === false && (
          <div
            className="rounded-xl border p-3.5 text-xs leading-relaxed"
            style={{
              backgroundColor: "var(--br-bg)",
              borderColor: "var(--br-border)"
            }}
          >
            <strong className="font-bold">Note:</strong>{" "}
            {authMgmtError ? (
              <span>{authMgmtError}</span>
            ) : (
              <>
                One-click login creation &amp; password reset isn&apos;t enabled yet. Add{" "}
                <code className="font-mono font-semibold">SUPABASE_SERVICE_ROLE_KEY</code> in Vercel Environment Variables to manage crew passwords directly here (or create users in Supabase &rarr; Authentication &rarr; Users).
              </>
            )}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm br-tabular">
            <thead>
              <tr className="border-b br-muted" style={{ borderColor: "var(--br-border)" }}>
                <th className="py-2 pr-4 font-semibold">Photographer</th>
                <th className="py-2 pr-4 font-semibold">Email &amp; Login</th>
                <th className="py-2 pr-4 font-semibold">Role</th>
                <th className="py-2 pr-4 font-semibold">GCash # (Tips)</th>
                <th className="py-2 pr-4 font-semibold">Photos</th>
                <th className="py-2 pr-4 font-semibold">Downloads</th>
                <th className="py-2 pr-4 font-semibold">Status</th>
                <th className="py-2 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: "var(--br-border)" }}>
              {photographers.map((pg) => {
                const pgPhotos = statsSource.filter((p) => p.photographer_id === pg.id);
                const count = pgPhotos.length;
                const pgDownloads = pgPhotos.reduce((sum, p) => sum + p.free_downloads, 0);
                const isSelf = pg.id === currentCrew.id;
                const isEditing = editingId === pg.id;
                const isResetting = resettingId === pg.id;

                return (
                  <React.Fragment key={pg.id}>
                    <tr>
                      <td className="py-3 pr-4">
                        <div className="font-bold">{pg.name}</div>
                        <div className="text-xs br-muted">
                          {pg.handle} · {pg.primary_beat}
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-xs">
                        <div className="br-muted break-all">{pg.email}</div>
                        <div className="mt-1">
                          {!pg.is_active ? (
                            <span
                              className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold"
                              style={{
                                backgroundColor: "var(--br-surface-2)",
                                color: "var(--br-muted)"
                              }}
                            >
                              Paused
                            </span>
                          ) : pg.auth_user_id ? (
                            <span
                              className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold"
                              style={{
                                backgroundColor: "rgba(22, 163, 74, 0.15)",
                                color: "var(--br-green-text)"
                              }}
                            >
                              Login Active
                            </span>
                          ) : (
                            <span
                              className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold"
                              style={{
                                backgroundColor: "rgba(245, 158, 11, 0.16)",
                                color: "#F59E0B"
                              }}
                            >
                              No Login Yet
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <select
                          value={pg.role}
                          disabled={isSelf}
                          title={isSelf ? "You cannot change your own role here" : "Change crew role"}
                          onChange={(e) =>
                            updateCrewMember(
                              pg.id,
                              { role: e.target.value as PhotographerRole },
                              `Updated ${pg.name}'s role`
                            )
                          }
                          className="rounded-lg border px-2 py-1 text-xs font-semibold disabled:opacity-60"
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
                      <td className="py-3 pr-4" style={{ color: "var(--br-green-text)" }}>
                        {pgDownloads}
                      </td>
                      <td className="py-3 pr-4">
                        {isSelf ? (
                          <span
                            className="inline-block px-3 py-1 rounded-lg text-xs font-semibold"
                            style={{
                              backgroundColor: "var(--br-green)",
                              color: "#FFFFFF"
                            }}
                          >
                            You (Active)
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleToggleActive(pg)}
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
                        )}
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditingRow(pg)}
                            className="px-2.5 py-1 rounded-lg border text-xs font-semibold"
                            style={{
                              backgroundColor: isEditing ? "var(--br-primary)" : "var(--br-surface-2)",
                              borderColor: isEditing ? "var(--br-primary)" : "var(--br-border)",
                              color: isEditing ? "#FFFFFF" : "var(--br-text)"
                            }}
                          >
                            {isEditing ? "Close" : "Edit"}
                          </button>
                          {(!isLiveSupabase || authMgmtEnabled) && (
                            <button
                              type="button"
                              onClick={() => startResetPasswordRow(pg)}
                              className="px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap"
                              style={{
                                backgroundColor: isResetting
                                  ? "var(--br-primary)"
                                  : "var(--br-surface-2)",
                                borderColor: isResetting ? "var(--br-primary)" : "var(--br-border)",
                                color: isResetting ? "#FFFFFF" : "var(--br-text)"
                              }}
                            >
                              {pg.auth_user_id ? "Reset Password" : "Create Login"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {isEditing && (
                      <tr>
                        <td
                          colSpan={8}
                          className="p-4"
                          style={{ backgroundColor: "var(--br-bg)" }}
                        >
                          <div className="space-y-3">
                            <div className="text-xs font-bold">
                              Edit Crew Details &mdash; {pg.name}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-semibold br-muted mb-1">
                                  Name
                                </label>
                                <input
                                  type="text"
                                  value={editName}
                                  onChange={(e) => setEditName(e.target.value)}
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
                                  Credit Handle
                                </label>
                                <input
                                  type="text"
                                  value={editHandle}
                                  onChange={(e) => setEditHandle(e.target.value)}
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
                                  Login Email
                                </label>
                                <input
                                  type="email"
                                  value={editEmail}
                                  onChange={(e) => setEditEmail(e.target.value)}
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
                                  Primary Beat
                                </label>
                                <input
                                  type="text"
                                  value={editBeat}
                                  onChange={(e) => setEditBeat(e.target.value)}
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
                                  Personal GCash #
                                </label>
                                <input
                                  type="text"
                                  value={editGcash}
                                  onChange={(e) => setEditGcash(e.target.value)}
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
                                  GCash QR Image (Optional)
                                </label>
                                <input
                                  type="file"
                                  accept="image/*"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0] ?? null;
                                    setEditQrFile(file);
                                    if (file) setRemoveEditQr(false);
                                  }}
                                  className="w-full text-[11px] br-muted pt-1"
                                />
                                {!removeEditQr && (editQrFile || pg.gcash_qr_url) && (
                                  <div className="mt-2 flex items-center gap-2">
                                    <img
                                      src={
                                        editQrFile
                                          ? URL.createObjectURL(editQrFile)
                                          : pg.gcash_qr_url || ""
                                      }
                                      alt={`${pg.name} GCash QR`}
                                      className="w-12 h-12 rounded-lg object-contain bg-white p-1 border"
                                      style={{ borderColor: "var(--br-border)" }}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditQrFile(null);
                                        setRemoveEditQr(true);
                                      }}
                                      className="px-2 py-1 rounded-lg border text-[11px] font-semibold"
                                      style={{
                                        backgroundColor: "var(--br-surface-2)",
                                        borderColor: "var(--br-border)",
                                        color: "var(--br-text)"
                                      }}
                                    >
                                      Remove QR
                                    </button>
                                  </div>
                                )}
                                {removeEditQr && (
                                  <div className="mt-1.5 text-[11px] br-muted">
                                    QR will be removed on Save.
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={savingEdit}
                                onClick={() => handleSaveRowEdit(pg)}
                                className="px-3.5 py-1.5 rounded-lg text-xs font-bold br-btn-primary disabled:opacity-60"
                              >
                                {savingEdit ? "Saving..." : "Save Changes"}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(null);
                                  setEditQrFile(null);
                                  setRemoveEditQr(false);
                                }}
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

                    {isResetting && (
                      <tr>
                        <td
                          colSpan={8}
                          className="p-4"
                          style={{ backgroundColor: "var(--br-bg)" }}
                        >
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="text-xs font-bold">
                              {pg.auth_user_id ? "Reset Password" : "Create Login"} for {pg.name}:
                            </span>
                            <input
                              type="text"
                              value={resetPassword}
                              onChange={(e) => setResetPassword(e.target.value)}
                              placeholder="Min 8 characters"
                              className="flex-1 min-w-[180px] max-w-xs rounded-lg border px-2.5 py-1.5 text-xs font-mono"
                              style={{
                                backgroundColor: "var(--br-surface)",
                                borderColor: "var(--br-border)",
                                color: "var(--br-text)"
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => setResetPassword(generateTempPassword())}
                              className="px-3 py-1.5 rounded-lg border text-xs font-semibold"
                              style={{
                                backgroundColor: "var(--br-surface-2)",
                                borderColor: "var(--br-border)",
                                color: "var(--br-text)"
                              }}
                            >
                              Generate
                            </button>
                            <button
                              type="button"
                              disabled={savingReset}
                              onClick={() => handleSaveRowPassword(pg)}
                              className="px-3.5 py-1.5 rounded-lg text-xs font-bold br-btn-primary disabled:opacity-60"
                            >
                              {savingReset ? "Saving..." : "Save Password"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResettingId(null);
                                setResetPassword("");
                              }}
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
    </div>
  );
}

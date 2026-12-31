"use client";

import React, { useEffect, useState } from "react";
import { useApp } from "@/context/AppContext";
import { fetchAdminTransactions } from "@/lib/data";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { BulkUploadTab } from "@/components/admin/BulkUploadTab";
import { ManagePhotosTab } from "@/components/admin/ManagePhotosTab";
import { EventsTab } from "@/components/admin/EventsTab";
import { ReceiptsOrdersTab } from "@/components/admin/ReceiptsOrdersTab";
import { MerchManagerTab } from "@/components/admin/MerchManagerTab";
import { TeamCrewTab } from "@/components/admin/TeamCrewTab";
import { SettingsTab } from "@/components/admin/SettingsTab";
import { ArticlesTab } from "@/components/admin/ArticlesTab";
import type { Photographer } from "@/types/database";

type AdminTab =
  | "upload"
  | "photos"
  | "events"
  | "articles"
  | "receipts"
  | "merch"
  | "team"
  | "settings";

export function AdminPortal() {
  const {
    photographers,
    photos,
    setUnlockRequests,
    setOrders,
    isLiveSupabase,
    showToast
  } = useApp();

  const [demoRole, setDemoRole] = useState<"super_admin" | "photographer">("super_admin");
  const [liveCrew, setLiveCrew] = useState<Photographer | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isLiveSupabase);
  const [activeTab, setActiveTab] = useState<AdminTab>("upload");

  // Login form state for Live Supabase Mode
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [authSubmitting, setAuthSubmitting] = useState<boolean>(false);

  // In-app Change Password state
  const [showPasswordBox, setShowPasswordBox] = useState<boolean>(false);
  const [newPassword, setNewPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [showPassText, setShowPassText] = useState<boolean>(false);
  const [updatingPassword, setUpdatingPassword] = useState<boolean>(false);

  useEffect(() => {
    async function resolveAuth() {
      const supabase = createBrowserSupabaseClient();
      if (!supabase) {
        setAuthLoading(false);
        return;
      }

      const {
        data: { user }
      } = await supabase.auth.getUser();

      if (user) {
        const { data: linked } = await supabase.rpc("link_my_photographer_profile");
        const crew = linked as Photographer | null;
        if (crew && crew.id && !crew.is_active) {
          await supabase.auth.signOut();
          setLiveCrew(null);
          showToast("Your crew account is currently paused. Ask Mike to reactivate you.");
        } else if (crew && crew.id) {
          setLiveCrew(crew);
          const tx = await fetchAdminTransactions();
          setUnlockRequests(tx.unlockRequests);
          setOrders(tx.orders);
        } else {
          await supabase.auth.signOut();
          setLiveCrew(null);
        }
      }
      setAuthLoading(false);
    }

    if (isLiveSupabase) {
      void resolveAuth();
    } else {
      setAuthLoading(false);
    }
  }, [isLiveSupabase, setOrders, setUnlockRequests, showToast]);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createBrowserSupabaseClient();
    if (!supabase || authSubmitting) return;
    setAuthSubmitting(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password
      });
      if (error) throw new Error(error.message);

      const { data: linked } = await supabase.rpc("link_my_photographer_profile");
      const crew = linked as Photographer | null;
      if (!crew || !crew.id) {
        await supabase.auth.signOut();
        throw new Error(
          "Your email is not on the active Bicolano Runner crew list yet. Ask Mike to add you in Team & Photographers."
        );
      }
      if (!crew.is_active) {
        await supabase.auth.signOut();
        throw new Error("Your crew account is currently paused. Ask Mike to reactivate you.");
      }

      setLiveCrew(crew);
      const tx = await fetchAdminTransactions();
      setUnlockRequests(tx.unlockRequests);
      setOrders(tx.orders);
      showToast(`Signed in as ${crew.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleSignOut() {
    const supabase = createBrowserSupabaseClient();
    if (supabase) await supabase.auth.signOut();
    setLiveCrew(null);
    setShowPasswordBox(false);
    setNewPassword("");
    setConfirmPassword("");
    showToast("Signed out of Photographer Portal");
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createBrowserSupabaseClient();
    if (!supabase || updatingPassword) return;

    if (newPassword.length < 8) {
      showToast("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast("Passwords do not match. Please check and try again.");
      return;
    }

    setUpdatingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw new Error(error.message);

      setNewPassword("");
      setConfirmPassword("");
      setShowPassText(false);
      setShowPasswordBox(false);
      showToast("Password updated! Use your new password on your next sign-in.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update password");
    } finally {
      setUpdatingPassword(false);
    }
  }

  // Determine current crew profile (live auth or demo switcher)
  const demoSuperAdmin =
    photographers.find((p) => p.role === "super_admin") ?? photographers[0];
  const demoPhotographer =
    photographers.find((p) => p.role === "photographer") ?? photographers[0];

  const syncedLiveCrew = liveCrew
    ? photographers.find((p) => p.id === liveCrew.id) ?? liveCrew
    : null;

  const currentCrew: Photographer | null = isLiveSupabase
    ? syncedLiveCrew
    : demoRole === "super_admin"
    ? demoSuperAdmin
    : demoPhotographer;

  if (authLoading) {
    return (
      <div className="rounded-2xl border p-8 text-center text-sm br-muted br-surface-flat">
        Checking crew session...
      </div>
    );
  }

  if (isLiveSupabase && !currentCrew) {
    return (
      <div className="max-w-md mx-auto rounded-2xl border p-6 space-y-4 br-surface">
        <div>
          <h1 className="text-lg font-extrabold">Team Bicolano Runner Portal</h1>
          <p className="text-sm br-muted mt-1">
            Sign in with your crew email and password.
          </p>
        </div>

        <form onSubmit={handleSignIn} className="space-y-3">
          <div>
            <label htmlFor="auth-email" className="block text-xs font-semibold mb-1">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="mike@bicolanorunner.ph"
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            />
          </div>
          <div>
            <label htmlFor="auth-pass" className="block text-xs font-semibold mb-1">
              Password
            </label>
            <input
              id="auth-pass"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border px-3 py-2 text-sm"
              style={{
                backgroundColor: "var(--br-bg)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            />
          </div>
          <button
            type="submit"
            disabled={authSubmitting}
            className="w-full py-2.5 rounded-xl text-sm font-bold br-btn-primary disabled:opacity-60"
          >
            {authSubmitting ? "Signing In..." : "Sign In"}
          </button>
        </form>
      </div>
    );
  }

  if (!currentCrew) return null;

  const isSuperAdmin = currentCrew.role === "super_admin";
  const untaggedCount = photos.filter((p) => {
    if (!isSuperAdmin && p.photographer_id !== currentCrew.id) return false;
    return p.bib_numbers.length === 0;
  }).length;

  const tabs: Array<{ id: AdminTab; label: string; superOnly?: boolean }> = [
    { id: "upload", label: "Bulk Upload & Bib OCR" },
    {
      id: "photos",
      label:
        untaggedCount > 0
          ? `Manage Photos & Bibs (${untaggedCount} untagged)`
          : "Manage Photos & Bibs"
    },
    { id: "events", label: "Events & Posters", superOnly: true },
    { id: "articles", label: "Stories & Articles", superOnly: true },
    { id: "receipts", label: "Receipts & Orders", superOnly: true },
    { id: "merch", label: "Merch Manager", superOnly: true },
    { id: "team", label: isSuperAdmin ? "Team & Photographers" : "My Profile & GCash" },
    { id: "settings", label: "App Settings & Sponsors", superOnly: true }
  ];

  const visibleTabs = tabs.filter((t) => !t.superOnly || isSuperAdmin);
  const safeActiveTab: AdminTab = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : "upload";

  return (
    <div className="space-y-5">
      {/* Portal Top Bar */}
      <div className="rounded-2xl border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 br-surface-flat">
        <div>
          <h1 className="text-lg sm:text-xl font-extrabold">
            {isSuperAdmin ? "Super Admin Portal" : "Photographer Portal"} · {currentCrew.name}
          </h1>
          <p className="text-sm br-muted mt-0.5">
            {isSuperAdmin
              ? "Full control over crew roster, merch pricing/stock, GCash approvals, slogans, and sponsors."
              : "Upload race photos, run free browser bib OCR, and edit your personal GCash QR."}
          </p>
        </div>

        {!isLiveSupabase ? (
          <div
            className="inline-flex items-center p-1 rounded-xl border text-xs"
            style={{
              backgroundColor: "var(--br-bg)",
              borderColor: "var(--br-border)"
            }}
          >
            <button
              type="button"
              onClick={() => setDemoRole("super_admin")}
              className="px-3 py-1.5 rounded-lg font-semibold transition-colors"
              style={{
                backgroundColor:
                  demoRole === "super_admin" ? "var(--br-primary)" : "transparent",
                color: demoRole === "super_admin" ? "#FFFFFF" : "var(--br-muted)"
              }}
            >
              Demo: Mike (Super Admin)
            </button>
            <button
              type="button"
              onClick={() => setDemoRole("photographer")}
              className="px-3 py-1.5 rounded-lg font-semibold transition-colors"
              style={{
                backgroundColor:
                  demoRole === "photographer" ? "var(--br-primary)" : "transparent",
                color: demoRole === "photographer" ? "#FFFFFF" : "var(--br-muted)"
              }}
            >
              Demo: Jenneth (Crew)
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPasswordBox((prev) => !prev)}
              className="px-3.5 py-2 rounded-xl border text-xs font-semibold"
              style={{
                backgroundColor: showPasswordBox ? "var(--br-primary)" : "var(--br-surface-2)",
                borderColor: showPasswordBox ? "var(--br-primary)" : "var(--br-border)",
                color: showPasswordBox ? "#FFFFFF" : "var(--br-text)"
              }}
            >
              {showPasswordBox ? "Close Password Box" : "Change Password"}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-3.5 py-2 rounded-xl border text-xs font-semibold"
              style={{
                backgroundColor: "var(--br-surface-2)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
            >
              Sign Out
            </button>
          </div>
        )}
      </div>

      {/* In-App Change Password Card */}
      {isLiveSupabase && showPasswordBox && (
        <form
          onSubmit={handleChangePassword}
          className="rounded-2xl border p-4 sm:p-5 space-y-4 br-surface-flat"
        >
          <div>
            <h2 className="text-base font-bold">Change My Login Password</h2>
            <p className="text-sm br-muted mt-0.5">
              Update your password anytime. Minimum 8 characters.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="new-crew-pass" className="block text-xs font-semibold mb-1">
                New Password
              </label>
              <input
                id="new-crew-pass"
                type={showPassText ? "text" : "password"}
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="w-full rounded-xl border px-3 py-2 text-sm"
                style={{
                  backgroundColor: "var(--br-bg)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
              />
            </div>
            <div>
              <label htmlFor="confirm-crew-pass" className="block text-xs font-semibold mb-1">
                Confirm New Password
              </label>
              <input
                id="confirm-crew-pass"
                type={showPassText ? "text" : "password"}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full rounded-xl border px-3 py-2 text-sm"
                style={{
                  backgroundColor: "var(--br-bg)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs br-muted cursor-pointer">
              <input
                type="checkbox"
                checked={showPassText}
                onChange={(e) => setShowPassText(e.target.checked)}
                className="accent-[#D1161B]"
              />
              <span>Show passwords</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowPasswordBox(false);
                  setNewPassword("");
                  setConfirmPassword("");
                }}
                className="px-4 py-2 rounded-xl border text-xs font-semibold"
                style={{
                  backgroundColor: "var(--br-surface-2)",
                  borderColor: "var(--br-border)",
                  color: "var(--br-text)"
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updatingPassword}
                className="px-4 py-2 rounded-xl text-xs font-bold br-btn-primary disabled:opacity-60"
              >
                {updatingPassword ? "Updating..." : "Save New Password"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Sub-Navigation */}
      <nav
        className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-2 border-b"
        style={{ borderColor: "var(--br-border)" }}
      >
        {visibleTabs.map((tab) => {
          const active = safeActiveTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className="px-4 py-2 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors"
              style={{
                backgroundColor: active ? "var(--br-primary)" : "transparent",
                color: active ? "#FFFFFF" : "var(--br-muted)"
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {safeActiveTab === "upload" && <BulkUploadTab currentCrew={currentCrew} />}
      {safeActiveTab === "photos" && <ManagePhotosTab currentCrew={currentCrew} />}
      {safeActiveTab === "events" && isSuperAdmin && <EventsTab />}
      {safeActiveTab === "articles" && isSuperAdmin && <ArticlesTab currentCrew={currentCrew} />}
      {safeActiveTab === "receipts" && isSuperAdmin && <ReceiptsOrdersTab />}
      {safeActiveTab === "merch" && isSuperAdmin && <MerchManagerTab />}
      {safeActiveTab === "team" && <TeamCrewTab currentCrew={currentCrew} />}
      {safeActiveTab === "settings" && isSuperAdmin && <SettingsTab />}
    </div>
  );
}

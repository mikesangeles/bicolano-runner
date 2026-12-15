"use client";

import React, { useEffect, useState } from "react";
import { useApp } from "@/context/AppContext";
import { fetchAdminTransactions } from "@/lib/data";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { BulkUploadTab } from "@/components/admin/BulkUploadTab";
import { ManagePhotosTab } from "@/components/admin/ManagePhotosTab";
import { ReceiptsOrdersTab } from "@/components/admin/ReceiptsOrdersTab";
import { MerchManagerTab } from "@/components/admin/MerchManagerTab";
import { TeamCrewTab } from "@/components/admin/TeamCrewTab";
import { SettingsTab } from "@/components/admin/SettingsTab";
import type { Photographer } from "@/types/database";

type AdminTab = "upload" | "photos" | "receipts" | "merch" | "team" | "settings";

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
        if (linked) {
          const crew = linked as Photographer;
          setLiveCrew(crew);
          const tx = await fetchAdminTransactions();
          setUnlockRequests(tx.unlockRequests);
          setOrders(tx.orders);
        }
      }
      setAuthLoading(false);
    }

    if (isLiveSupabase) {
      void resolveAuth();
    } else {
      setAuthLoading(false);
    }
  }, [isLiveSupabase, setOrders, setUnlockRequests]);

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
      if (!linked) {
        await supabase.auth.signOut();
        throw new Error(
          "Your email is not on the active Bicolano Runner crew list yet. Ask Mike to add you in Team & Photographers."
        );
      }

      setLiveCrew(linked as Photographer);
      const tx = await fetchAdminTransactions();
      setUnlockRequests(tx.unlockRequests);
      setOrders(tx.orders);
      showToast(`Signed in as ${(linked as Photographer).name}`);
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
    showToast("Signed out of Photographer Portal");
  }

  // Determine current crew profile (live auth or demo switcher)
  const demoSuperAdmin =
    photographers.find((p) => p.role === "super_admin") ?? photographers[0];
  const demoPhotographer =
    photographers.find((p) => p.role === "photographer") ?? photographers[0];

  const currentCrew: Photographer | null = isLiveSupabase
    ? liveCrew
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
            Sign in with your crew email and password created in Supabase Auth.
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
        )}
      </div>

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
      {safeActiveTab === "receipts" && isSuperAdmin && <ReceiptsOrdersTab />}
      {safeActiveTab === "merch" && isSuperAdmin && <MerchManagerTab />}
      {safeActiveTab === "team" && <TeamCrewTab currentCrew={currentCrew} />}
      {safeActiveTab === "settings" && isSuperAdmin && <SettingsTab />}
    </div>
  );
}

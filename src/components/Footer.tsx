"use client";

import React from "react";
import Link from "next/link";
import { useApp } from "@/context/AppContext";

export function Footer({
  builderCredit,
  builderUrl
}: {
  builderCredit: string;
  builderUrl: string;
}) {
  const { settings, isLiveSupabase } = useApp();

  return (
    <footer
      className="border-t py-6 px-4 text-xs sm:text-sm mb-14 md:mb-0"
      style={{ borderColor: "var(--br-border)", backgroundColor: "var(--br-card)" }}
    >
      <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <div className="font-bold">
            {settings.brand_name} · <span style={{ color: "var(--br-orange)" }}>{settings.slogan}</span>
          </div>
          <p className="br-muted text-xs mt-0.5">
            Free race photos for the Bicol running community ·{" "}
            <span>{isLiveSupabase ? "Connected to Supabase" : "Interactive Demo Mode"}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 br-muted text-xs">
          <Link href="/admin" className="hover:underline font-semibold">
            Photographer Portal
          </Link>
          <a
            href={builderUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:underline font-medium"
          >
            Built by {builderCredit} &middot;{" "}
            <span style={{ color: "var(--br-orange)" }}>Get an app like this</span>
          </a>
        </div>
      </div>
    </footer>
  );
}

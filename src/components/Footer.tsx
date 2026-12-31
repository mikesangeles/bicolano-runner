"use client";

import React from "react";
import Link from "next/link";
import { useApp } from "@/context/AppContext";

export function Footer({
  builderCredit,
  brandUrl,
  builderUrl
}: {
  builderCredit: string;
  brandUrl: string;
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
          <p className="br-muted text-xs mt-1">
            Contact:{" "}
            <a
              href="mailto:bicolanorunner24@gmail.com"
              className="hover:underline font-medium"
              style={{ color: "var(--br-text)" }}
            >
              bicolanorunner24@gmail.com
            </a>{" "}
            &middot;{" "}
            <a
              href="tel:09171029463"
              className="hover:underline font-medium br-tabular"
              style={{ color: "var(--br-text)" }}
            >
              09171029463
            </a>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 br-muted text-xs">
          <Link href="/about" className="hover:underline font-semibold">
            About Us
          </Link>
          <Link href="/articles" className="hover:underline font-semibold">
            Stories
          </Link>
          <Link href="/admin" className="hover:underline font-semibold">
            Photographer Portal
          </Link>
          <span className="font-medium">
            Built by{" "}
            <a
              href={brandUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline"
            >
              {builderCredit} (genxrunning.com)
            </a>{" "}
            &middot;{" "}
            <a
              href={builderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline"
              style={{ color: "var(--br-orange)" }}
            >
              Get an app like this
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}

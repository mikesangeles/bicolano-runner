"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock, Moon, ShoppingBag, Sun } from "lucide-react";
import { useApp } from "@/context/AppContext";

const NAV_ITEMS = [
  { href: "/", label: "Race Photos" },
  { href: "/articles", label: "Stories" },
  { href: "/merch", label: "Merch Shop" },
  { href: "/calendar", label: "Race Calendar" },
  { href: "/clubs", label: "Running Clubs" },
  { href: "/memories", label: "Memories" },
  { href: "/admin", label: "Portal" }
];

export function Header() {
  const pathname = usePathname();
  const { settings, theme, toggleTheme, cart, setCartOpen } = useApp();

  const cartCount = cart.reduce((sum, item) => sum + item.qty, 0);

  return (
    <header className="sticky top-0 z-30 border-b br-surface-flat backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-4 py-2.5 sm:py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
        <Link href="/" className="flex items-center gap-3 min-w-0">
          <img
            src="/images/logo.jpg"
            alt={settings.brand_name}
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl object-cover shrink-0 border"
            style={{ borderColor: "var(--br-border)", backgroundColor: "#000000" }}
          />
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-extrabold tracking-tight leading-tight sm:truncate">
              {settings.brand_name}
            </div>
            <div
              className="text-xs font-semibold tracking-wide sm:truncate"
              style={{ color: "var(--br-orange)" }}
            >
              {settings.slogan}
            </div>
          </div>
        </Link>

        {/* Desktop Single-Line Navigation */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-1"
        >
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className="px-3 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors"
                style={{
                  backgroundColor: active ? "var(--br-primary)" : "transparent",
                  color: active ? "#FFFFFF" : "var(--br-muted)"
                }}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right Controls: Cart + Theme Toggle + Mobile Portal */}
        <div className="w-full sm:w-auto flex items-center justify-between sm:justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl border text-xs sm:text-sm font-semibold br-tabular transition-colors"
            style={{
              backgroundColor: "var(--br-surface-2)",
              borderColor: cartCount > 0 ? "var(--br-primary)" : "var(--br-border)",
              color: "var(--br-text)"
            }}
            aria-label="Open shopping cart"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Cart ({cartCount})</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors"
              style={{
                backgroundColor: "var(--br-surface-2)",
                borderColor: "var(--br-border)",
                color: "var(--br-text)"
              }}
              aria-label="Toggle color theme"
              title="Switch between Dark Athletic and Daylight mode"
            >
              {theme === "dark" ? (
                <>
                  <Sun className="w-4 h-4" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4" />
                  <span>Dark</span>
                </>
              )}
            </button>
            <Link
              href="/admin"
              className="md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 sm:py-2 rounded-xl border text-xs font-semibold transition-colors"
              style={{
                backgroundColor: pathname.startsWith("/admin")
                  ? "var(--br-primary)"
                  : "var(--br-surface-2)",
                borderColor: pathname.startsWith("/admin")
                  ? "var(--br-primary)"
                  : "var(--br-border)",
                color: pathname.startsWith("/admin") ? "#FFFFFF" : "var(--br-text)"
              }}
              aria-label="Crew Portal Login"
              title="Photographer & Super Admin Portal"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Portal</span>
            </Link>
          </div>
        </div>
      </div>
    </header>
  );
}

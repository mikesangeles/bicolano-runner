"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Calendar, Camera, ShoppingBag, Users, Bookmark } from "lucide-react";

const MOBILE_TABS = [
  { href: "/", label: "Photos", icon: Camera },
  { href: "/merch", label: "Merch", icon: ShoppingBag },
  { href: "/calendar", label: "Races", icon: Calendar },
  { href: "/clubs", label: "Clubs", icon: Users },
  { href: "/memories", label: "Saved", icon: Bookmark }
];

export function MobileNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t flex justify-around py-2 text-xs font-semibold"
      style={{
        backgroundColor: "var(--br-card)",
        borderColor: "var(--br-border)"
      }}
    >
      {MOBILE_TABS.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className="flex flex-col items-center gap-0.5 px-2 py-1 rounded-lg transition-colors"
            style={{ color: active ? "var(--br-primary)" : "var(--br-muted)" }}
          >
            <Icon className="w-4 h-4" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

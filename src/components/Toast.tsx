"use client";

import React from "react";
import { useApp } from "@/context/AppContext";

export function Toast() {
  const { toastMessage } = useApp();
  if (!toastMessage) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-6 right-4 z-50 max-w-sm rounded-xl border px-4 py-3 text-sm font-semibold shadow-2xl"
      style={{
        backgroundColor: "var(--br-card)",
        borderColor: "var(--br-primary)",
        color: "var(--br-text)"
      }}
    >
      {toastMessage}
    </div>
  );
}

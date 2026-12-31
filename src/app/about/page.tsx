import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Mail, Phone, ArrowLeft, BookOpen, Camera } from "lucide-react";

export const metadata: Metadata = {
  title: "About Us & Contact | Team Bicolano Runner",
  description:
    "Learn about Team Bicolano Runner, established January 1, 2016, and reach us at bicolanorunner24@gmail.com or 09171029463."
};

export default function AboutPage() {
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-semibold hover:underline"
          style={{ color: "var(--br-muted)" }}
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Race Photos</span>
        </Link>
      </div>

      {/* About Us Card */}
      <section className="rounded-2xl border p-6 sm:p-8 space-y-5 br-surface-flat">
        <div className="flex items-center gap-3.5">
          <img
            src="/images/logo.jpg"
            alt="Team Bicolano Runner"
            className="w-14 h-14 rounded-2xl object-cover shrink-0 border"
            style={{ borderColor: "var(--br-border)", backgroundColor: "#000000" }}
          />
          <div>
            <div
              className="text-xs font-bold tracking-wider uppercase"
              style={{ color: "var(--br-orange)" }}
            >
              Since January 1, 2016
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              About Team Bicolano Runner
            </h1>
          </div>
        </div>

        <div className="space-y-4 text-sm sm:text-base leading-relaxed" style={{ color: "var(--br-text)" }}>
          <p>
            Bicolano Runner was established on January 1, 2016, as a stand-alone novice sports
            photography enthusiast.
          </p>
          <p>
            Bicolano Runner took running seriously and built its network from regular runners,
            ultra/endurance runners, trail runners, and cycling enthusiasts. From there, the
            stand-alone novice photography enthusiast met runners with the same interest and became
            &ldquo;Team Bicolano Runner&rdquo;.
          </p>
          <p>
            Team Bicolano Runner is not only a group of ultra/endurance runners, runners, running
            and cycling enthusiasts, and professional photographers but also established
            professionals.
          </p>
        </div>

        <div className="pt-2 flex flex-wrap gap-2.5">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold br-btn-primary"
          >
            <Camera className="w-4 h-4" />
            <span>Browse Race Photos</span>
          </Link>
          <Link
            href="/articles"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-semibold"
            style={{
              backgroundColor: "var(--br-surface-2)",
              borderColor: "var(--br-border)",
              color: "var(--br-text)"
            }}
          >
            <BookOpen className="w-4 h-4" />
            <span>Read Race Stories</span>
          </Link>
        </div>
      </section>

      {/* Contact Us Card */}
      <section className="rounded-2xl border p-6 sm:p-8 space-y-4 br-surface-flat">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold">Contact Us</h2>
          <p className="text-sm br-muted mt-1">
            Reach out for event coverage, collaborations, sponsorships, or photo inquiries.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <a
            href="mailto:bicolanorunner24@gmail.com"
            className="rounded-xl border p-4 flex items-center gap-3 hover:opacity-90 transition-opacity"
            style={{
              backgroundColor: "var(--br-surface-2)",
              borderColor: "var(--br-border)"
            }}
          >
            <span
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: "var(--br-primary)", color: "#FFFFFF" }}
            >
              <Mail className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-semibold br-muted">Email</div>
              <div className="text-sm font-bold truncate">bicolanorunner24@gmail.com</div>
            </div>
          </a>

          <a
            href="tel:09171029463"
            className="rounded-xl border p-4 flex items-center gap-3 hover:opacity-90 transition-opacity"
            style={{
              backgroundColor: "var(--br-surface-2)",
              borderColor: "var(--br-border)"
            }}
          >
            <span
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: "var(--br-orange)", color: "#FFFFFF" }}
            >
              <Phone className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-semibold br-muted">Mobile / SMS</div>
              <div className="text-sm font-bold br-tabular">09171029463</div>
            </div>
          </a>
        </div>
      </section>
    </div>
  );
}

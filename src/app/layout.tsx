import type { Metadata, Viewport } from "next";
import React from "react";
import "./globals.css";
import { AppProvider } from "@/context/AppContext";
import { Header } from "@/components/Header";
import { MobileNav } from "@/components/MobileNav";
import { Footer } from "@/components/Footer";
import { Toast } from "@/components/Toast";
import { CartDrawer } from "@/components/CartDrawer";

export const viewport: Viewport = {
  themeColor: "#09090B",
  width: "device-width",
  initialScale: 1
};

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL || "https://bicolanorunner.genxrunning.com";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Team Bicolano Runner | Free Race Photos, Merch & Community",
  description:
    "Search your race photos instantly by bib number, download free watermarked shots, support Bicolano Runner photographers via GCash, and shop official Bicolano Runner merch.",
  alternates: {
    canonical: "/"
  },
  openGraph: {
    type: "website",
    url: siteUrl,
    siteName: "Team Bicolano Runner · GEN-X RUNNING",
    title: "Team Bicolano Runner | Free Race Photos, Merch & Community",
    description:
      "Search your race photos instantly by bib number or private selfie, download free previews or clean Hi-Res shots, and shop official merch.",
    images: [
      {
        url: "/images/banner.jpg",
        width: 1200,
        height: 630,
        alt: "Team Bicolano Runner"
      }
    ]
  },
  twitter: {
    card: "summary_large_image",
    title: "Team Bicolano Runner | Free Race Photos, Merch & Community",
    description:
      "Search your race photos instantly by bib number or private selfie.",
    images: ["/images/banner.jpg"]
  },
  manifest: "/manifest.json",
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/icon-192.png"
  }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const builderCredit = process.env.NEXT_PUBLIC_BUILDER_CREDIT || "GEN-X RUNNING";
  const brandUrl = process.env.NEXT_PUBLIC_BRAND_URL || "https://genxrunning.com";
  const builderUrl =
    process.env.NEXT_PUBLIC_BUILDER_URL || "https://genxrunning.com/photos/";

  return (
    <html lang="en">
      <body className="theme-dark antialiased min-h-screen flex flex-col">
        <AppProvider>
          <Header />
          <main className="flex-1 w-full max-w-6xl mx-auto px-4 pt-5 pb-24 sm:pb-12">
            {children}
          </main>
          <Footer
            builderCredit={builderCredit}
            brandUrl={brandUrl}
            builderUrl={builderUrl}
          />
          <MobileNav />
          <CartDrawer />
          <Toast />
        </AppProvider>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { Inter, Space_Mono } from "next/font/google";

import { AuthProvider } from "@/components/AuthProvider";
import { Navbar } from "@/components/Navbar";
import { VideoBackground } from "@/components/VideoBackground";

import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
});

const spaceMono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-space-mono",
});

export const metadata: Metadata = {
  title: "CampusConnect — Verified Campus Faculty Directory",
  description:
    "Verified academic directory, teacher profile portal, public timetables, and campus governance platform.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${spaceMono.variable}`}
    >
      <body className="min-h-screen flex flex-col overflow-x-clip bg-[var(--bg-canvas)] text-[var(--ink-secondary)]">
        <VideoBackground />
        <AuthProvider>
          <Navbar />
          <main className="relative z-10 min-w-0 w-full flex-1">{children}</main>
          <footer className="relative z-10 border-t border-[#dddddd] bg-white py-10 text-[#333840]">
            <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 text-sm sm:flex-row sm:items-center sm:px-6 lg:px-12">
              <p className="max-w-2xl leading-relaxed text-[#41454d]">
                CampusConnect &middot; Public directory discloses only approved
                faculty identity, academic credentials, department, designation,
                subjects, biography, and published timetable locations.
              </p>
              <p className="font-mono text-xs text-[#1b61c9]">
                RLS-Enforced &middot; Zero Private PII
              </p>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { DM_Sans, Instrument_Serif, Space_Mono } from "next/font/google";

import { AuthProvider } from "@/components/AuthProvider";
import { FluidCursorBackground } from "@/components/FluidCursorBackground";
import { Navbar } from "@/components/Navbar";

import "./globals.css";

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans-nyc",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: ["400"],
  style: ["normal", "italic"],
  variable: "--font-serif-nyc",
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
      className={`${dmSans.variable} ${instrumentSerif.variable} ${spaceMono.variable}`}
    >
      <body className="min-h-screen flex flex-col overflow-x-clip bg-[#faf8f1] text-[#35463c]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-[#173f32] focus:px-5 focus:py-2.5 focus:text-sm focus:font-medium focus:text-[#faf8f1] focus:shadow-lg"
        >
          Skip to main content
        </a>
        <FluidCursorBackground />
        <AuthProvider>
          <Navbar />
          <main
            id="main-content"
            tabIndex={-1}
            className="relative z-10 min-w-0 w-full flex-1 outline-none"
          >
            {children}
          </main>
          <footer className="relative z-10 border-t border-[#173f32]/20 bg-[#0f2018] py-10 text-[#f4f6ee]">
            <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 text-sm sm:flex-row sm:items-center sm:px-6 lg:px-12">
              <p className="max-w-2xl leading-relaxed text-[#b9c9b6]">
                CampusConnect &middot; Rungta International Skills University.
                Public directory discloses only approved faculty identity,
                academic credentials, department, designation, subjects,
                biography, and published timetable locations.
              </p>
              <p className="rounded-full bg-[#d0df83] px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#123527]">
                RLS-Enforced &middot; Zero Private PII
              </p>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}

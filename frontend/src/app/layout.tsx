import type { Metadata } from "next";
import { DM_Sans, Instrument_Serif, Space_Mono } from "next/font/google";
import Image from "next/image";

import { AuthProvider } from "@/components/AuthProvider";
import { CampusConnectSplash } from "@/components/CampusConnectSplash";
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
  title: "CampusConnect — Rungta International Skills University",
  description:
    "Open student faculty directory, teacher cabin locations, live timetables, and secure role-based campus governance platform for Rungta International Skills University.",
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
      <body className="min-h-screen flex flex-col overflow-x-clip bg-white text-[#1e293b]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-[#0f172a] focus:px-5 focus:py-2.5 focus:text-sm focus:font-medium focus:text-white focus:shadow-lg"
        >
          Skip to main content
        </a>
        <CampusConnectSplash />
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
          <footer className="relative z-10 border-t border-slate-200/80 bg-white/90 py-9 text-slate-600 backdrop-blur-sm">
            <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-5 px-4 text-sm sm:flex-row sm:items-center sm:px-6 lg:px-12">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <Image
                  src="/rungta-logo.jpg"
                  alt="Rungta International Skills University"
                  width={145}
                  height={50}
                  className="h-8 w-auto object-contain mix-blend-multiply"
                />
                <span className="hidden h-5 w-px bg-slate-200 sm:inline-block" />
                <p className="max-w-xl leading-relaxed text-slate-600">
                  CampusConnect &middot; Rungta International Skills University.
                  Student portal is open with zero login required; faculty
                  private contact details remain strictly protected.
                </p>
              </div>
              <p className="rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1 font-mono text-[11px] font-medium uppercase tracking-wider text-slate-700">
                Protected Access &middot; Privacy First
              </p>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}

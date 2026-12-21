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
      <body className="min-h-screen flex flex-col overflow-x-clip bg-[#faf8f1] text-[#222e26]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-[#173f32] focus:px-5 focus:py-2.5 focus:text-sm focus:font-medium focus:text-[#faf8f1] focus:shadow-lg"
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
          <footer className="relative z-10 border-t border-[#173f32]/15 bg-[#fffdf8]/90 py-6 text-[#4a584b] backdrop-blur-sm">
            <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 text-sm sm:flex-row sm:items-center sm:px-6 lg:px-12">
              <div className="flex items-center gap-3">
                <Image
                  src="/rungta-logo.jpg"
                  alt="Rungta International Skills University"
                  width={132}
                  height={46}
                  className="h-7 w-auto object-contain mix-blend-multiply"
                />
                <span className="h-4 w-px bg-[#173f32]/20" />
                <p className="text-[#4a584b]">
                  CampusConnect &middot; Rungta International Skills University
                </p>
              </div>
              <p className="text-xs text-[#5a6b51]">
                &copy; {new Date().getFullYear()} Rungta International Skills University
              </p>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}

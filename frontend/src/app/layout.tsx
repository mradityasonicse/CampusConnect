import type { Metadata } from "next";
import { Nunito_Sans, Space_Mono } from "next/font/google";

import { AuthProvider } from "@/components/AuthProvider";
import { Navbar } from "@/components/Navbar";
import { XRayWaveBackground } from "@/components/XRayWaveBackground";

import "./globals.css";

const nunitoSans = Nunito_Sans({
  subsets: ["latin"],
  weight: ["400", "600", "700", "800"],
  variable: "--font-nunito-sans",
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
      className={`${nunitoSans.variable} ${spaceMono.variable}`}
    >
      <body className="min-h-screen flex flex-col overflow-x-clip bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
        <XRayWaveBackground />
        <AuthProvider>
          <Navbar />
          <main className="relative z-10 min-w-0 w-full flex-1">{children}</main>
          <footer className="relative z-10 border-t border-[var(--border-hairline)] bg-[#003520] py-6 text-[#E6F5EF]">
            <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-4 text-xs sm:flex-row sm:items-center sm:px-6 lg:px-8">
              <p>
                CampusConnect &middot; Public directory discloses only approved
                faculty identity, academic credentials, department, designation,
                subjects, biography, and published timetable locations.
              </p>
              <p className="font-mono text-[#D4B86E]">
                RLS-Enforced &middot; Zero Private PII
              </p>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}

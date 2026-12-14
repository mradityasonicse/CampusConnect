import type { Metadata } from "next";
import { Nunito, Poppins, Space_Mono } from "next/font/google";

import { AuthProvider } from "@/components/AuthProvider";
import { Navbar } from "@/components/Navbar";
import { XRayWaveBackground } from "@/components/XRayWaveBackground";

import "./globals.css";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-poppins",
});

const nunito = Nunito({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-nunito",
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
      className={`${poppins.variable} ${nunito.variable} ${spaceMono.variable}`}
    >
      <body className="min-h-screen flex flex-col overflow-x-clip bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
        <XRayWaveBackground />
        <AuthProvider>
          <Navbar />
          <main className="relative z-10 min-w-0 w-full flex-1">{children}</main>
          <footer className="relative z-10 border-t border-[var(--border-hairline)] bg-white/90 backdrop-blur-md py-6">
            <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-4 text-xs text-[var(--ink-muted)] sm:flex-row sm:items-center sm:px-6 lg:px-8">
              <p>
                CampusConnect &middot; Public directory discloses only approved
                faculty identity, academic credentials, department, designation,
                subjects, biography, and published timetable locations.
              </p>
              <p className="font-mono">
                RLS-Enforced &middot; Zero Private PII
              </p>
            </div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}

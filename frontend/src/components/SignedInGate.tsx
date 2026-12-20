"use client";

import Link from "next/link";
import { GraduationCap, KeyRound, Lock } from "lucide-react";

import { useAuth } from "@/components/AuthProvider";

export function SignedInGate({
  title = "Sign in to access this portal",
  description = "CampusConnect keeps separate portals for Students, Teachers, and Administrators. Sign in first to continue.",
  children,
}: {
  title?: string;
  description?: string;
  children: React.ReactNode;
}) {
  const { loading, accessToken, previewMode } = useAuth();

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <div className="h-56 animate-pulse rounded-2xl border border-white/15 bg-white/10" />
      </div>
    );
  }

  if (!accessToken && !previewMode) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
        <div className="rounded-2xl border border-white/15 bg-white/[0.06] p-8 text-center backdrop-blur-md">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#ffb700]/40 bg-[#ffb700]/15 text-[#ffe066]">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="mt-4 text-2xl font-semibold text-white">{title}</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-zinc-300">
            {description}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/auth/login"
              className="btn-press inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#ff2b00] via-[#ff6a00] to-[#ffb700] px-6 py-2.5 text-sm font-semibold text-[#050507]"
            >
              <KeyRound className="h-4 w-4" />
              Sign In
            </Link>
            <Link
              href="/auth/register"
              className="btn-press inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-6 py-2.5 text-sm font-medium text-white hover:bg-white/15"
            >
              <GraduationCap className="h-4 w-4 text-[#ffe066]" />
              Create Student Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

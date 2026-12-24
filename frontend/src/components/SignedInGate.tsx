"use client";

import Link from "next/link";
import { GraduationCap, KeyRound, Lock } from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { LoadingCredit } from "@/components/CampusConnectLoader";
import { SwipeButton } from "@/components/SwipeButton";

export function SignedInGate({
  title = "Sign in to access this portal",
  description = "CampusConnect keeps separate portals for Students, Teachers, and Administrators. Sign in first to continue.",
  children,
}: {
  title?: string;
  description?: string;
  children: React.ReactNode;
}) {
  const { loading, accessToken } = useAuth();

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <div className="editorial-card h-56 animate-pulse rounded-2xl" />
        <LoadingCredit />
      </div>
    );
  }

  if (!accessToken) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
        <div className="editorial-card rounded-2xl p-8 text-center sm:p-10">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#c8d2bd] bg-[#edf1e6] text-[#173f32]">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="mt-5 font-serif text-4xl text-[#222e26]">{title}</h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#4a584b]">
            {description}
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <SwipeButton href="/auth/login" size="sm">
              <KeyRound className="h-4 w-4" />
              Sign In
            </SwipeButton>
            <Link
              href="/student"
              className="inline-flex items-center gap-2 rounded-full border border-[#c8d2bd] bg-[#fffdf8] px-6 py-2.5 text-sm font-medium text-[#173f32] hover:bg-[#edf1e6]"
            >
              <GraduationCap className="h-4 w-4 text-[#4a584b]" />
              Open Student Portal
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

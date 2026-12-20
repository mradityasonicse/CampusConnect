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
        <div className="editorial-card h-56 animate-pulse rounded-2xl" />
      </div>
    );
  }

  if (!accessToken && !previewMode) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
        <div className="editorial-card rounded-2xl p-8 text-center sm:p-10">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#d0df83] text-[#123527]">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="mt-5 font-serif text-4xl text-[#123527]">{title}</h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#35463c]">
            {description}
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/auth/login"
              className="btn-press sv-btn-primary inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium"
            >
              <KeyRound className="h-4 w-4" />
              Sign In
            </Link>
            <Link
              href="/auth/register"
              className="btn-press inline-flex items-center gap-2 rounded-full border border-[#173f32]/25 bg-[#fbfbf7] px-6 py-2.5 text-sm font-medium text-[#123527] hover:bg-[#e4ebdf]"
            >
              <GraduationCap className="h-4 w-4 text-[#2f6b53]" />
              Create Student Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

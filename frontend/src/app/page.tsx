"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  GraduationCap,
  KeyRound,
  ShieldCheck,
  UserCheck,
} from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { api } from "@/lib/api";
import type { PublicTaxonomyCatalog } from "@/lib/types";

export default function HomePage() {
  const { accessToken, previewMode, me } = useAuth();
  const [taxonomy, setTaxonomy] = useState<PublicTaxonomyCatalog | null>(null);

  useEffect(() => {
    api
      .getPublicTaxonomy()
      .then((data) => setTaxonomy(data))
      .catch(() => {
        setTaxonomy(null);
      });
  }, [previewMode]);

  const isSignedIn = Boolean(accessToken || previewMode);
  const isAdmin = Boolean(me?.roles.some((r) => r.role_key === "campus_admin"));
  const isTeacher = Boolean(
    me?.roles.some((r) => r.role_key === "teacher") || me?.teacher_profile_id
  );
  const portalHref = isAdmin
    ? "/admin/dashboard"
    : isTeacher
      ? "/teacher/dashboard"
      : "/student";
  const portalLabel = isAdmin
    ? "Open Admin Portal"
    : isTeacher
      ? "Open Teacher Portal"
      : "Open Student Portal";

  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:px-12">
      {/* Minimal Public Hero sitting directly over the interactive dark WebGL fluid backdrop */}
      <section className="mx-auto max-w-3xl text-center">
        <p className="inline-flex items-center gap-2 rounded-full border border-[#ffb700]/40 bg-[#ffb700]/10 px-4 py-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-[#ffe066]">
          <span className="h-2 w-2 rounded-full bg-[#ff6a00]" />
          {taxonomy?.campus?.name || "Rungta International Skills University"}
        </p>

        <h1 className="mt-7 text-4xl font-semibold leading-[1.1] tracking-tight text-white sm:text-6xl">
          CampusConnect
        </h1>

        <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-zinc-300 sm:text-lg">
          One verified platform for campus faculty directories, live timetables,
          building &amp; room locations, and free slots. Sign in to enter your
          role-specific portal.
        </p>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
          {isSignedIn ? (
            <Link
              href={portalHref}
              className="btn-press inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#ff2b00] via-[#ff6a00] to-[#ffb700] px-7 py-3.5 text-sm font-semibold text-[#050507] shadow-[0_0_32px_rgba(255,106,0,0.45)] hover:brightness-110"
            >
              {portalLabel}
              <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <>
              <Link
                href="/auth/login"
                className="btn-press inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#ff2b00] via-[#ff6a00] to-[#ffb700] px-7 py-3.5 text-sm font-semibold text-[#050507] shadow-[0_0_32px_rgba(255,106,0,0.45)] hover:brightness-110"
              >
                <KeyRound className="h-4 w-4" />
                Sign In to Portal
              </Link>
              <Link
                href="/auth/register"
                className="btn-press inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-7 py-3.5 text-sm font-medium text-white backdrop-blur-sm hover:border-[#ffb700]/70 hover:bg-white/15"
              >
                <GraduationCap className="h-4 w-4 text-[#ffe066]" />
                Create Student Account
              </Link>
            </>
          )}
        </div>

        <p className="mt-5 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
          {taxonomy && taxonomy.departments.length > 0
            ? `${taxonomy.departments.length} Programmes · `
            : ""}
          Faculty &amp; Admin access is invite-only
        </p>
      </section>

      {/* Clean 3-role overview (no cluttered buttons — all portals open after login) */}
      <section className="mx-auto mt-16 grid max-w-4xl grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-white/12 bg-white/[0.06] p-6 backdrop-blur-md">
          <GraduationCap className="h-5 w-5 text-[#ffe066]" />
          <h2 className="mt-3 text-lg font-medium text-white">Student Portal</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-300">
            Browse approved faculty, free slots, and weekly timetables after
            student sign-in.
          </p>
        </div>

        <div className="rounded-2xl border border-white/12 bg-white/[0.06] p-6 backdrop-blur-md">
          <UserCheck className="h-5 w-5 text-[#ff6a00]" />
          <h2 className="mt-3 text-lg font-medium text-white">Teacher Portal</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-300">
            Manage faculty profiles, building &amp; room schedules, and office
            hours. Invite-only.
          </p>
        </div>

        <div className="rounded-2xl border border-white/12 bg-white/[0.06] p-6 backdrop-blur-md">
          <ShieldCheck className="h-5 w-5 text-[#ffb700]" />
          <h2 className="mt-3 text-lg font-medium text-white">Admin Portal</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-300">
            Issue faculty invites, approve profile changes, manage rooms, and
            inspect audit logs.
          </p>
        </div>
      </section>
    </div>
  );
}

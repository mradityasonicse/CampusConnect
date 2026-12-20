"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarClock,
  Crown,
  GraduationCap,
  KeyRound,
  ShieldCheck,
  UserCheck,
} from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import TrueFocus from "@/components/TrueFocus";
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
  const isOwner = Boolean(me?.is_owner);
  const isAdmin = Boolean(me?.roles.some((r) => r.role_key === "campus_admin"));
  const isTeacher = Boolean(
    me?.roles.some((r) => r.role_key === "teacher") || me?.teacher_profile_id
  );
  const staffHref = isOwner
    ? "/owner"
    : isAdmin
      ? "/admin/dashboard"
      : isTeacher
        ? "/teacher/dashboard"
        : "/auth/login";
  const staffLabel = isOwner
    ? "Open Owner Console"
    : isAdmin
      ? "Open Admin Portal"
      : isTeacher
        ? "Open Teacher Portal"
        : "Staff / Admin Sign In";

  return (
    <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-12">
      {/* Vibrant Rungta Editorial Hero */}
      <section className="mx-auto max-w-3xl text-center">
        <div className="mx-auto inline-flex items-center gap-3 rounded-2xl border border-white/85 bg-white/88 px-4 py-2 shadow-[0_10px_30px_-14px_rgba(200,30,43,0.28)] backdrop-blur-md">
          <Image
            src="/rungta-logo.jpg"
            alt="Rungta International Skills University"
            width={150}
            height={52}
            priority
            className="h-9 w-auto object-contain sm:h-10"
          />
          <span className="h-6 w-px bg-[#14523e]/15" />
          <span className="text-left font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#c81e2b] sm:text-[11px]">
            CampusConnect
            <span className="block text-[#0f766e]">Official Portal</span>
          </span>
        </div>

        <h1 className="mt-8 font-serif text-[42px] font-normal leading-[1.08] tracking-[-0.02em] text-[#0f2920] sm:text-7xl">
          <TrueFocus
            sentence="Your campus, connected and verified."
            manualMode={false}
            focusStyle="brackets"
            easing="smooth"
            order="sequential"
            blurAmount={5}
            focusScale={1}
            unfocusedOpacity={1}
            borderColor="#4f46e5"
            cornerSize={16}
            borderWidth={3}
            animationDuration={0.5}
            pauseBetweenAnimations={1}
          />
        </h1>

        <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-[#22372f] sm:text-lg">
          Find any{" "}
          <strong className="font-semibold text-[#0f2920]">
            {taxonomy?.campus?.name || "Rungta International Skills University"}
          </strong>{" "}
          faculty member, their lecture timetable, and the{" "}
          <strong className="font-semibold text-[#4338ca]">
            exact building &amp; cabin where they sit in free time
          </strong>
          . Students enter directly with zero login required.
        </p>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
          <Link
            href="/student"
            className="btn-press sv-btn-primary inline-flex items-center gap-2 px-7 py-3.5 text-sm font-medium shadow-[0_14px_30px_-10px_rgba(67,56,202,0.48)]"
          >
            <GraduationCap className="h-4 w-4 text-[#c8e65e]" />
            Open Student Portal (No Login)
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href={staffHref}
            className="btn-press inline-flex items-center gap-2 rounded-full border border-[#4338ca]/25 bg-white/88 px-7 py-3.5 text-sm font-medium text-[#0f2920] shadow-sm backdrop-blur-md hover:border-[#4338ca] hover:bg-white"
          >
            <KeyRound className="h-4 w-4 text-[#c81e2b]" />
            {staffLabel}
          </Link>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs">
          <Link
            href="/directory"
            className="inline-flex items-center gap-1.5 rounded-full bg-white/78 px-3.5 py-1.5 font-medium text-[#0f2920] shadow-sm backdrop-blur-sm hover:bg-white"
          >
            <Building2 className="h-3.5 w-3.5 text-[#0f766e]" />
            Faculty &amp; Sitting Buildings
          </Link>
          <Link
            href="/free-slots"
            className="inline-flex items-center gap-1.5 rounded-full bg-white/78 px-3.5 py-1.5 font-medium text-[#0f2920] shadow-sm backdrop-blur-sm hover:bg-white"
          >
            <CalendarClock className="h-3.5 w-3.5 text-[#4338ca]" />
            Live Free Slots
          </Link>
          <Link
            href="/timetables"
            className="inline-flex items-center gap-1.5 rounded-full bg-white/78 px-3.5 py-1.5 font-medium text-[#0f2920] shadow-sm backdrop-blur-sm hover:bg-white"
          >
            Weekly Timetables
          </Link>
        </div>

        <p className="mt-5 font-mono text-[11px] uppercase tracking-wider text-[#4b6158]">
          {taxonomy && taxonomy.departments.length > 0
            ? `${taxonomy.departments.length} Programmes · `
            : ""}
          Students: Open Access &middot; Staff/Admin/Owner: MFA-Ready Secured
          {isSignedIn ? " · Session Active" : ""}
        </p>
      </section>

      {/* Colorful 4-portal overview */}
      <section className="mx-auto mt-14 grid max-w-6xl grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/student"
          className="editorial-card editorial-card-interactive rounded-2xl border-t-4 border-t-[#10b981] p-6"
        >
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#10b981] to-[#0ea5e9] text-white shadow-sm">
            <GraduationCap className="h-5 w-5" />
          </span>
          <h2 className="mt-4 font-serif text-3xl text-[#0f2920]">
            Student Portal
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#2c433a]">
            Open to everyone without login. Check faculty, free slots,
            timetables, and free-time sitting buildings.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#0f766e]">
            Enter directly <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>

        <Link
          href="/teacher/dashboard"
          className="editorial-card-interactive rounded-2xl border border-[#14523e]/40 bg-gradient-to-br from-[#14523e] via-[#0f766e] to-[#1e3a8a] p-6 text-white shadow-[0_16px_36px_-16px_rgba(15,118,110,0.52)]"
        >
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#c8e65e] text-[#0f2920]">
            <UserCheck className="h-5 w-5" />
          </span>
          <h2 className="mt-4 font-serif text-3xl text-white">
            Teacher Portal
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#e0f2fe]">
            Teachers edit their own profile, timetable, and specify which
            building &amp; cabin they sit in during free time.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#c8e65e]">
            Teacher access <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>

        <Link
          href="/admin/dashboard"
          className="editorial-card editorial-card-interactive rounded-2xl border-t-4 border-t-[#c81e2b] p-6"
        >
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#c81e2b] to-[#f97316] text-white shadow-sm">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <h2 className="mt-4 font-serif text-3xl text-[#0f2920]">
            Admin Portal
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#2c433a]">
            Add or remove teachers, manage approvals &amp; closures, and undo or
            redo any decision within 6 hours.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#c81e2b]">
            Admin console <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>

        <Link
          href="/owner"
          className="editorial-card-interactive rounded-2xl border border-[#4338ca]/30 bg-gradient-to-br from-[#312e81] via-[#4338ca] to-[#7c3aed] p-6 text-white shadow-[0_16px_36px_-16px_rgba(67,56,202,0.52)]"
        >
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#fbbf24] text-[#0f2920]">
            <Crown className="h-5 w-5" />
          </span>
          <h2 className="mt-4 font-serif text-3xl text-white">
            Owner Console
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#e0e7ff]">
            Create/deactivate admins, assign RBAC roles, view audit logs, API
            health, settings, and total user graphs.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#fde68a]">
            Owner controls <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>
      </section>
    </div>
  );
}

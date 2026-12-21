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
import { SwipeButton } from "@/components/SwipeButton";
import TrueFocus from "@/components/TrueFocus";
import { api } from "@/lib/api";
import type { PublicTaxonomyCatalog } from "@/lib/types";

export default function HomePage() {
  const { accessToken, me } = useAuth();
  const [taxonomy, setTaxonomy] = useState<PublicTaxonomyCatalog | null>(null);

  useEffect(() => {
    api
      .getPublicTaxonomy()
      .then((data) => setTaxonomy(data))
      .catch(() => {
        setTaxonomy(null);
      });
  }, []);

  const isSignedIn = Boolean(accessToken);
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
      {/* Clean Editorial Hero */}
      <section className="mx-auto max-w-3xl text-center">
        <div className="mx-auto inline-flex items-center gap-3 rounded-2xl border border-slate-200/90 bg-white/90 px-4 py-2 shadow-[0_2px_10px_-6px_rgba(15,23,42,0.12)] backdrop-blur-md">
          <Image
            src="/rungta-logo.jpg"
            alt="Rungta International Skills University"
            width={150}
            height={52}
            priority
            className="h-9 w-auto object-contain mix-blend-multiply sm:h-10"
          />
          <span className="h-6 w-px bg-slate-200" />
          <span className="text-left font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-slate-700 sm:text-[11px]">
            CampusConnect
            <span className="block text-slate-500">Official Portal</span>
          </span>
        </div>

        <h1 className="mt-8 font-serif text-[42px] font-normal leading-[1.08] tracking-[-0.02em] text-slate-900 sm:text-7xl">
          <TrueFocus
            sentence="Your campus, connected and verified."
            manualMode={false}
            focusStyle="brackets"
            easing="smooth"
            order="sequential"
            blurAmount={5}
            focusScale={1}
            unfocusedOpacity={1}
            borderColor="#0f172a"
            cornerSize={16}
            borderWidth={2.5}
            animationDuration={0.5}
            pauseBetweenAnimations={1}
          />
        </h1>

        <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
          Find any{" "}
          <strong className="font-semibold text-slate-900">
            {taxonomy?.campus?.name || "Rungta International Skills University"}
          </strong>{" "}
          faculty member, their lecture timetable, and the{" "}
          <strong className="font-semibold text-slate-900">
            exact building &amp; cabin where they sit in free time
          </strong>
          . Students enter directly with zero login required.
        </p>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <SwipeButton href="/student">
            <GraduationCap className="h-4 w-4" />
            Open Student Portal
            <ArrowRight className="h-4 w-4" />
          </SwipeButton>
          <Link
            href={staffHref}
            className="btn-press inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white/92 px-7 py-3.5 text-sm font-medium text-slate-900 hover:border-slate-400 hover:bg-white"
          >
            <KeyRound className="h-4 w-4 text-slate-600" />
            {staffLabel}
          </Link>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs">
          <Link
            href="/directory"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/85 px-3.5 py-1.5 font-medium text-slate-700 hover:border-slate-300 hover:bg-white hover:text-slate-900"
          >
            <Building2 className="h-3.5 w-3.5 text-slate-500" />
            Faculty &amp; Sitting Buildings
          </Link>
          <Link
            href="/free-slots"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/85 px-3.5 py-1.5 font-medium text-slate-700 hover:border-slate-300 hover:bg-white hover:text-slate-900"
          >
            <CalendarClock className="h-3.5 w-3.5 text-slate-500" />
            Live Free Slots
          </Link>
          <Link
            href="/timetables"
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/85 px-3.5 py-1.5 font-medium text-slate-700 hover:border-slate-300 hover:bg-white hover:text-slate-900"
          >
            Weekly Timetables
          </Link>
        </div>

        <p className="mt-5 font-mono text-[11px] uppercase tracking-wider text-slate-500">
          {taxonomy && taxonomy.departments.length > 0
            ? `${taxonomy.departments.length} Programmes · `
            : ""}
          Students: Open Access &middot; Staff &amp; Leadership: Protected Access
          {isSignedIn ? " · Session Active" : ""}
        </p>
      </section>

      {/* Calm Monochrome 4-portal overview */}
      <section className="mx-auto mt-14 grid max-w-6xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/student"
          className="editorial-card editorial-card-interactive flex flex-col justify-between p-6"
        >
          <div>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-900">
              <GraduationCap className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-serif text-3xl text-slate-900">
              Student Portal
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Open to everyone without login. Check faculty, free slots,
              timetables, and free-time sitting buildings.
            </p>
          </div>
          <span className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-slate-900">
            Enter directly <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>

        <Link
          href="/teacher/dashboard"
          className="editorial-card editorial-card-interactive flex flex-col justify-between p-6"
        >
          <div>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-900">
              <UserCheck className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-serif text-3xl text-slate-900">
              Teacher Portal
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Teachers edit their own profile, timetable, and specify which
              building &amp; cabin they sit in during free time.
            </p>
          </div>
          <span className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-slate-900">
            Teacher access <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>

        <Link
          href="/admin/dashboard"
          className="editorial-card editorial-card-interactive flex flex-col justify-between p-6"
        >
          <div>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-900">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-serif text-3xl text-slate-900">
              Admin Portal
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Add or remove teachers, manage approvals &amp; closures, and undo
              or redo any decision within 6 hours.
            </p>
          </div>
          <span className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-slate-900">
            Admin console <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>

        <Link
          href="/owner"
          className="editorial-card editorial-card-interactive flex flex-col justify-between p-6"
        >
          <div>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-900">
              <Crown className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-serif text-3xl text-slate-900">
              Owner Console
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Create or deactivate admins, manage roles, view audit logs,
              system health, settings, and user analytics.
            </p>
          </div>
          <span className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-slate-900">
            Owner controls <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>
      </section>
    </div>
  );
}

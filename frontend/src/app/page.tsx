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
  const { me } = useAuth();
  const [taxonomy, setTaxonomy] = useState<PublicTaxonomyCatalog | null>(null);

  useEffect(() => {
    api
      .getPublicTaxonomy()
      .then((data) => setTaxonomy(data))
      .catch(() => {
        setTaxonomy(null);
      });
  }, []);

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
        <div className="mx-auto inline-flex items-center gap-3 rounded-2xl border border-[#c8d2bd]/90 bg-[#fffdf8]/92 px-4 py-2 shadow-[0_2px_10px_-6px_rgba(15,23,42,0.12)] backdrop-blur-md">
          <Image
            src="/rungta-logo.jpg"
            alt="Rungta International Skills University"
            width={150}
            height={52}
            priority
            className="h-9 w-auto object-contain mix-blend-multiply sm:h-10"
          />
          <span className="h-6 w-px bg-slate-200" />
          <span className="text-left font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[#222e26] sm:text-[11px]">
            CampusConnect
            <span className="block text-[#5a6b51]">Official Portal</span>
          </span>
        </div>

        <h1 className="mt-8 font-serif text-[42px] font-normal leading-[1.08] tracking-[-0.02em] text-[#173f32] sm:text-7xl">
          <TrueFocus
            sentence="Your campus, connected and verified."
            manualMode={false}
            focusStyle="brackets"
            easing="smooth"
            order="sequential"
            blurAmount={5}
            focusScale={1}
            unfocusedOpacity={1}
            borderColor="#173f32"
            cornerSize={16}
            borderWidth={2.5}
            animationDuration={0.5}
            pauseBetweenAnimations={1}
          />
        </h1>

        <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-[#4a584b] sm:text-lg">
          Find any{" "}
          <strong className="font-semibold text-[#173f32]">
            {taxonomy?.campus?.name || "Rungta International Skills University"}
          </strong>{" "}
          faculty member, their lecture timetable, and the{" "}
          <strong className="font-semibold text-[#173f32]">
            exact building &amp; cabin where they sit in free time
          </strong>
          .
        </p>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <SwipeButton href="/student">
            <GraduationCap className="h-4 w-4" />
            Open Student Portal
            <ArrowRight className="h-4 w-4" />
          </SwipeButton>
          <Link
            href={staffHref}
            className="btn-press inline-flex items-center gap-2 rounded-full border border-[#c8d2bd] bg-[#fffdf8]/92 px-7 py-3.5 text-sm font-medium text-[#173f32] hover:border-slate-400 hover:bg-white"
          >
            <KeyRound className="h-4 w-4 text-[#4a584b]" />
            {staffLabel}
          </Link>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs">
          <Link
            href="/directory"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#c8d2bd]/90 bg-[#fffdf8]/90 px-3.5 py-1.5 font-medium text-[#222e26] hover:border-[#b6c8ab] hover:bg-white hover:text-[#173f32]"
          >
            <Building2 className="h-3.5 w-3.5 text-[#5a6b51]" />
            Faculty &amp; Sitting Buildings
          </Link>
          <Link
            href="/free-slots"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#c8d2bd]/90 bg-[#fffdf8]/90 px-3.5 py-1.5 font-medium text-[#222e26] hover:border-[#b6c8ab] hover:bg-white hover:text-[#173f32]"
          >
            <CalendarClock className="h-3.5 w-3.5 text-[#5a6b51]" />
            Live Free Slots
          </Link>
          <Link
            href="/timetables"
            className="inline-flex items-center gap-1.5 rounded-full border border-[#c8d2bd]/90 bg-[#fffdf8]/90 px-3.5 py-1.5 font-medium text-[#222e26] hover:border-[#b6c8ab] hover:bg-white hover:text-[#173f32]"
          >
            Weekly Timetables
          </Link>
        </div>

        {taxonomy && taxonomy.departments.length > 0 && (
          <p className="mt-5 font-mono text-[11px] uppercase tracking-wider text-[#5a6b51]">
            {taxonomy.departments.length} Programmes
          </p>
        )}
      </section>

      {/* Calm Monochrome 4-portal overview */}
      <section className="mx-auto mt-14 grid max-w-6xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/student"
          className="editorial-card editorial-card-interactive flex flex-col justify-between p-6"
        >
          <div>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#c8d2bd] bg-[#edf1e6] text-[#173f32]">
              <GraduationCap className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-serif text-3xl text-[#173f32]">
              Student Portal
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#4a584b]">
              Open to everyone without login. Check faculty, free slots,
              timetables, and free-time sitting buildings.
            </p>
          </div>
          <span className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-[#173f32]">
            Enter directly <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>

        <Link
          href="/teacher/dashboard"
          className="editorial-card editorial-card-interactive flex flex-col justify-between p-6"
        >
          <div>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#c8d2bd] bg-[#edf1e6] text-[#173f32]">
              <UserCheck className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-serif text-3xl text-[#173f32]">
              Teacher Portal
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#4a584b]">
              Teachers edit their own profile, timetable, and specify which
              building &amp; cabin they sit in during free time.
            </p>
          </div>
          <span className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-[#173f32]">
            Teacher access <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>

        <Link
          href="/admin/dashboard"
          className="editorial-card editorial-card-interactive flex flex-col justify-between p-6"
        >
          <div>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#c8d2bd] bg-[#edf1e6] text-[#173f32]">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-serif text-3xl text-[#173f32]">
              Admin Portal
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#4a584b]">
              Add or remove teachers, manage approvals &amp; closures, and undo
              or redo any decision within 6 hours.
            </p>
          </div>
          <span className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-[#173f32]">
            Admin console <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>

        <Link
          href="/owner"
          className="editorial-card editorial-card-interactive flex flex-col justify-between p-6"
        >
          <div>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#c8d2bd] bg-[#edf1e6] text-[#173f32]">
              <Crown className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-serif text-3xl text-[#173f32]">
              Owner Console
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#4a584b]">
              Create or deactivate admins, manage roles, view audit logs,
              system health, settings, and user analytics.
            </p>
          </div>
          <span className="mt-5 inline-flex items-center gap-1 text-xs font-semibold text-[#173f32]">
            Owner controls <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </Link>
      </section>
    </div>
  );
}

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
      {/* Editorial Hero — Warm Paper + Deep Forest + Electric Lime */}
      <section className="mx-auto max-w-3xl text-center">
        <p className="inline-flex items-center gap-2 rounded-full border border-[#173f32]/20 bg-[#d0df83] px-3.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#123527] sm:px-4 sm:text-[11px] sm:tracking-[0.14em]">
          <span className="h-2 w-2 shrink-0 rounded-full bg-[#173f32]" />
          {taxonomy?.campus?.name || "Rungta International Skills University"}
        </p>

        <h1 className="mt-7 font-serif text-5xl font-normal leading-[1.08] tracking-[-0.02em] text-[#123527] sm:text-7xl">
          <TrueFocus
            sentence="Your campus, connected and verified."
            manualMode={false}
            focusStyle="brackets"
            easing="spring"
            order="sequential"
            blurAmount={3}
            focusScale={1.04}
            unfocusedOpacity={0.78}
            borderColor="#173f32"
            glowColor="rgba(208, 223, 131, 0.85)"
            cornerSize={16}
            borderWidth={3}
            animationDuration={0.5}
            pauseBetweenAnimations={1.1}
          />
        </h1>

        <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-[#35463c] sm:text-lg">
          One clean portal for verified faculty directories, live timetables,
          building &amp; room locations, and free slots. Sign in to enter your
          role-specific workspace.
        </p>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
          {isSignedIn ? (
            <Link
              href={portalHref}
              className="btn-press sv-btn-primary inline-flex items-center gap-2 px-7 py-3.5 text-sm font-medium shadow-[0_12px_28px_-10px_rgba(23,63,50,0.55)]"
            >
              {portalLabel}
              <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <>
              <Link
                href="/auth/login"
                className="btn-press sv-btn-primary inline-flex items-center gap-2 px-7 py-3.5 text-sm font-medium shadow-[0_12px_28px_-10px_rgba(23,63,50,0.55)]"
              >
                <KeyRound className="h-4 w-4" />
                Sign In to Portal
              </Link>
              <Link
                href="/auth/register"
                className="btn-press inline-flex items-center gap-2 rounded-full border border-[#173f32]/25 bg-[#fbfbf7] px-7 py-3.5 text-sm font-medium text-[#123527] hover:border-[#173f32] hover:bg-[#e4ebdf]"
              >
                <GraduationCap className="h-4 w-4 text-[#2f6b53]" />
                Create Student Account
              </Link>
            </>
          )}
        </div>

        <p className="mt-5 font-mono text-[11px] uppercase tracking-wider text-[#5d6b61]">
          {taxonomy && taxonomy.departments.length > 0
            ? `${taxonomy.departments.length} Programmes · `
            : ""}
          Faculty &amp; Admin access is invite-only
        </p>
      </section>

      {/* Clean 3-role overview (all portals open after login) */}
      <section className="mx-auto mt-16 grid max-w-5xl grid-cols-1 gap-5 sm:grid-cols-3">
        <div className="editorial-card rounded-2xl p-7">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#d0df83] text-[#123527]">
            <GraduationCap className="h-5 w-5" />
          </span>
          <h2 className="mt-4 font-serif text-3xl text-[#123527]">
            Student Portal
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#35463c]">
            Browse approved faculty, free slots, and weekly timetables after
            student sign-in.
          </p>
        </div>

        <div className="rounded-2xl border border-[#173f32] bg-[#173f32] p-7 text-[#faf8f1] shadow-[0_14px_30px_-16px_rgba(18,53,39,0.45)]">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#d0df83] text-[#123527]">
            <UserCheck className="h-5 w-5" />
          </span>
          <h2 className="mt-4 font-serif text-3xl text-[#faf8f1]">
            Teacher Portal
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#e4ebdf]">
            Manage faculty profiles, building &amp; room schedules, and office
            hours. Invite-only.
          </p>
        </div>

        <div className="editorial-card rounded-2xl bg-[#f4f6ee] p-7">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#b8432a] text-[#fffdf8]">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <h2 className="mt-4 font-serif text-3xl text-[#123527]">
            Admin Portal
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#35463c]">
            Issue faculty invites, approve profile changes, manage rooms, and
            inspect audit logs.
          </p>
        </div>
      </section>
    </div>
  );
}

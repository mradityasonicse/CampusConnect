import Link from "next/link";
import { CheckCircle2, Lock, ShieldCheck, Users } from "lucide-react";

import { Breadcrumbs } from "@/components/Breadcrumbs";
import { FeedbackCard } from "@/components/FeedbackCard";

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <Breadcrumbs items={[{ label: "About" }]} />
      <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#2f6b53]">
        Platform Guide &amp; Governance
      </p>
      <h1 className="mt-2 font-serif text-4xl text-[#123527] sm:text-5xl">
        How CampusConnect verifies and protects faculty information
      </h1>
      <p className="mt-4 text-base leading-relaxed text-[#35463c]">
        CampusConnect is designed from the ground up for trustworthy campus
        information discovery. No legacy data is pre-populated—every teacher
        profile enters the directory through verified authentication and
        campus administrator approval.
      </p>

      <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
        <section className="editorial-card rounded-2xl p-6">
          <h2 className="flex items-center gap-2 font-serif text-2xl text-[#123527]">
            <Users className="h-5 w-5 text-[#2f6b53]" aria-hidden="true" />
            Onboarding &amp; Access Workflow
          </h2>
          <ol className="mt-4 space-y-3 text-sm text-[#35463c]">
            <li>
              <strong>1. Students (Open Access):</strong> No login required!
              Students and visitors can immediately browse verified faculty,
              timetables, free slots, and teacher sitting buildings.
            </li>
            <li>
              <strong>2. Faculty (Invite-Only):</strong> Campus Administrators
              add/invite verified faculty—teachers edit their own bio,
              timetable, and free-time sitting cabin location directly.
            </li>
            <li>
              <strong>3. Admin Decisions (6-Hour Redo Window):</strong>{" "}
              Approvals, rejections, suspensions, and account closure decisions
              can be undone or redone within 6 hours with mandatory audit notes.
            </li>
            <li>
              <strong>4. Owner Control &amp; Security:</strong> Project Owners
              manage administrator accounts, permissions, system health, user
              analytics, and two-factor authentication.
            </li>
          </ol>
        </section>

        <section className="editorial-card rounded-2xl p-6">
          <h2 className="flex items-center gap-2 font-serif text-2xl text-[#123527]">
            <Lock className="h-5 w-5 text-[#173f32]" aria-hidden="true" />
            Strict Public vs Private Separation
          </h2>
          <ul className="mt-4 space-y-3 text-sm text-[#35463c]">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#173f32]" aria-hidden="true" />
              <span>
                <strong>Public Allowlist:</strong> Full Name, Photo,
                Designation, Department, Educational Qualifications, Subjects,
                and Biography.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2f6b53]" aria-hidden="true" />
              <span>
                <strong>Always Excluded from Public Views:</strong> Phone
                numbers, personal emails, internal office rooms, draft
                revisions, and reviewer notes.
              </span>
            </li>
          </ul>
        </section>
      </div>

      <FeedbackCard />

      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/student"
          className="btn-press sv-btn-primary px-5 py-2.5 text-sm"
        >
          Open Student Portal
        </Link>
        <Link
          href="/auth/login"
          className="btn-press rounded-full border border-[#b6c8ab] bg-[#fffdf8]/90 px-5 py-2.5 text-sm font-medium text-[#173f32] hover:border-slate-400"
        >
          Staff / Admin Sign In
        </Link>
        <Link
          href="/auth/mfa"
          className="btn-press rounded-full border border-[#b6c8ab] bg-[#fffdf8]/90 px-5 py-2.5 text-sm font-medium text-[#222e26] hover:bg-[#edf1e6]"
        >
          MFA Security Setup
        </Link>
        <Link
          href="/privacy"
          className="btn-press rounded-full border border-[#b6c8ab] bg-[#fffdf8]/90 px-5 py-2.5 text-sm font-medium text-[#222e26] hover:bg-[#edf1e6]"
        >
          Privacy Policy
        </Link>
        <Link
          href="/terms"
          className="btn-press rounded-full border border-[#b6c8ab] bg-[#fffdf8]/90 px-5 py-2.5 text-sm font-medium text-[#222e26] hover:bg-[#edf1e6]"
        >
          Terms of Service
        </Link>
      </div>
    </div>
  );
}

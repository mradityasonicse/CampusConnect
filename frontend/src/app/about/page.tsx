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
              <strong>1. Students (Open Signup):</strong> Create a student
              account and confirm your email address via Supabase Auth to browse
              the verified directory and timetables.
            </li>
            <li>
              <strong>2. Faculty (Invite-Only):</strong> Campus Administrators
              issue private invite links to verified faculty—there is no open
              public faculty signup.
            </li>
            <li>
              <strong>3. Admin Approval:</strong> A Campus Administrator reviews
              credentials before any teacher profile is published publicly.
            </li>
            <li>
              <strong>4. Ongoing Updates:</strong> Faculty can edit bio and
              teaching slots directly; Full Name and Qualifications changes go
              through admin review.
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
          href="/auth/login"
          className="btn-press sv-btn-primary px-5 py-2.5 text-sm"
        >
          Sign in to Portal
        </Link>
        <Link
          href="/auth/register"
          className="btn-press rounded-full border border-[#173f32]/25 bg-[#fffdf8] px-5 py-2.5 text-sm font-medium text-[#123527] hover:border-[#173f32]"
        >
          Create Student Account
        </Link>
      </div>
    </div>
  );
}

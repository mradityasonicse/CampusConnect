import Link from "next/link";
import { CheckCircle2, Lock, ShieldCheck, Users } from "lucide-react";

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--accent-cobalt)]">
        Platform Guide &amp; Governance
      </p>
      <h1 className="mt-2 font-serif text-4xl text-[var(--ink-primary)] sm:text-5xl">
        How CampusConnect verifies and protects faculty information
      </h1>
      <p className="mt-4 text-base leading-relaxed text-[var(--ink-secondary)]">
        CampusConnect is designed from the ground up for trustworthy campus
        information discovery. No legacy data is pre-populated—every teacher
        profile enters the directory through verified authentication and
        campus administrator approval.
      </p>

      <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
        <section className="editorial-card rounded-2xl p-6">
          <h2 className="flex items-center gap-2 font-serif text-2xl">
            <Users className="h-5 w-5 text-[var(--accent-cobalt)]" />
            Teacher Onboarding Workflow
          </h2>
          <ol className="mt-4 space-y-3 text-sm text-[var(--ink-secondary)]">
            <li>
              <strong>1. Register &amp; Verify Email:</strong> Create an account
              and confirm your email address via Supabase Auth.
            </li>
            <li>
              <strong>2. Submit Credentials:</strong> Provide your Full Name and
              Educational Qualifications for your campus.
            </li>
            <li>
              <strong>3. Admin Approval:</strong> A Campus Administrator
              reviews and approves your application before publication.
            </li>
            <li>
              <strong>4. Ongoing Updates:</strong> Edit biography, subjects, and
              department directly; Full Name and Qualifications updates go
              through review.
            </li>
          </ol>
        </section>

        <section className="editorial-card rounded-2xl p-6">
          <h2 className="flex items-center gap-2 font-serif text-2xl">
            <Lock className="h-5 w-5 text-[var(--accent-emerald)]" />
            Strict Public vs Private Separation
          </h2>
          <ul className="mt-4 space-y-3 text-sm text-[var(--ink-secondary)]">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-emerald)]" />
              <span>
                <strong>Public Allowlist:</strong> Full Name, Photo,
                Designation, Department, Educational Qualifications, Subjects,
                and Biography.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-cobalt)]" />
              <span>
                <strong>Always Excluded from Public Views:</strong> Phone
                numbers, personal emails, internal office rooms, draft
                revisions, and reviewer notes.
              </span>
            </li>
          </ul>
        </section>
      </div>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/directory"
          className="btn-press rounded-lg bg-[var(--ink-primary)] px-4 py-2.5 text-sm font-medium text-white"
        >
          Browse Directory
        </Link>
        <Link
          href="/auth/register"
          className="btn-press rounded-lg border border-[var(--border-hairline)] bg-white px-4 py-2.5 text-sm font-medium text-[var(--ink-primary)]"
        >
          Apply as Faculty
        </Link>
      </div>
    </div>
  );
}

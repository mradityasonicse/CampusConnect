import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy Policy · CampusConnect",
  description:
    "How CampusConnect collects, protects, retains, and processes institutional data in alignment with India's DPDP Act, 2023.",
};

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3.5 py-1.5 text-xs font-medium text-[#173f32] shadow-sm hover:bg-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Home
      </Link>

      <article className="editorial-card mt-6 space-y-6 rounded-2xl p-8 text-sm leading-relaxed text-[#222e26] sm:p-10">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#4a584b]">
          <ShieldCheck className="h-4 w-4 text-[#173f32]" />
          DPDP Act, 2023 Aligned Notice
        </div>
        <h1 className="font-serif text-4xl text-[#173f32]">Privacy Policy</h1>
        <p className="text-xs text-[#4a584b]">Last updated: December 24, 2026</p>

        <section className="space-y-2">
          <h2 className="font-serif text-2xl text-[#173f32]">
            1. Data We Collect &amp; Purpose
          </h2>
          <p>
            CampusConnect helps students discover verified faculty profiles,
            office locations, and class timetables without requiring student
            accounts. For invited faculty, campus administrators, and project
            owners, we process:
          </p>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Account &amp; authentication data:</strong> Institutional
              email address, display name, and MFA assurance state (managed via
              Supabase Auth).
            </li>
            <li>
              <strong>Public faculty directory fields:</strong> Full name,
              qualifications, designation, department, subjects, biography,
              optional profile photo, cabin/building location, and published
              weekly timetable.
            </li>
            <li>
              <strong>Private contact details (never public):</strong> Optional
              contact email and phone stored in a separate protected table
              excluded from public API projections.
            </li>
            <li>
              <strong>Audit &amp; security records:</strong> Immutable approval,
              rejection, role-change, and invitation events for institutional
              accountability.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="font-serif text-2xl text-[#173f32]">
            2. Security Safeguards
          </h2>
          <p>
            CampusConnect applies Row Level Security (RLS) across all
            application tables, dedicated least-privilege database roles,
            TLS-encrypted transport, SHA-256 token hashing for invitations,
            strict TOTP MFA for privileged roles, and redacted error reporting
            that strips secrets and authorization headers.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-serif text-2xl text-[#173f32]">
            3. Retention &amp; Your Rights
          </h2>
          <p>
            Students browse anonymously without persistent tracking profiles.
            Faculty members may hide their public profile at any time, update
            private contact details, or submit an account closure request from
            the Teacher Portal. Closed accounts are anonymized in accordance
            with institutional audit obligations. Encrypted backups are retained
            for 30 days on a rolling basis.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-serif text-2xl text-[#173f32]">
            4. Contact &amp; Grievance Officer
          </h2>
          <p>
            For data access, correction, deletion, or DPDP grievance requests,
            please contact your campus administrator or the CampusConnect
            engineering team via your institution&apos;s designated support
            email listed in the Owner Console settings.
          </p>
        </section>
      </article>
    </div>
  );
}

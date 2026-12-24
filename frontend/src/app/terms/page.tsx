import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";

export const metadata: Metadata = {
  title: "Terms of Service · CampusConnect",
  description:
    "Terms governing institutional SaaS usage, acceptable use, data ownership, and billing grace policies for CampusConnect.",
};

export default function TermsOfServicePage() {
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
          <FileText className="h-4 w-4 text-[#173f32]" />
          Institutional Agreement
        </div>
        <h1 className="font-serif text-4xl text-[#173f32]">Terms of Service</h1>
        <p className="text-xs text-[#4a584b]">Last updated: December 24, 2026</p>

        <section className="space-y-2">
          <h2 className="font-serif text-2xl text-[#173f32]">
            1. Institutional Data Ownership
          </h2>
          <p>
            Each subscribing institution retains full ownership of its faculty
            directory records, departments, rooms, timetables, and audit
            history. CampusConnect acts solely as a service provider hosting
            and presenting that data according to the institution&apos;s
            configuration.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-serif text-2xl text-[#173f32]">
            2. Acceptable Use &amp; Security
          </h2>
          <p>
            Authorized administrators and faculty must safeguard their login
            credentials, enable required two-factor authentication (TOTP for
            privileged roles), publish only accurate institutional information,
            and refrain from unauthorized scraping, tampering, or uploading
            malicious files.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-serif text-2xl text-[#173f32]">
            3. Plans, Quotas &amp; Grace Period
          </h2>
          <p>
            Faculty and administrator seat counts follow the active plan tier
            assigned to your campus. If a subscription payment fails or expires,
            the campus transitions to a <strong>grace read-only mode</strong> so
            institutional data is never abruptly deleted while renewal is
            resolved.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-serif text-2xl text-[#173f32]">
            4. Service Availability &amp; Disclaimers
          </h2>
          <p>
            CampusConnect is provided on an &ldquo;as available&rdquo; basis
            with automated health monitoring and daily encrypted backups. Unless
            covered by a separate signed enterprise SLA, uptime targets are
            best-effort and CampusConnect is not liable for indirect losses
            caused by scheduled maintenance or upstream cloud outages.
          </p>
        </section>
      </article>
    </div>
  );
}

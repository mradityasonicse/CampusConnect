"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  Compass,
  GraduationCap,
  Search,
  ShieldCheck,
  UserCheck,
} from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { api } from "@/lib/api";
import type { PublicTaxonomyCatalog } from "@/lib/types";

export default function HomePage() {
  const router = useRouter();
  const { previewMode } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [taxonomy, setTaxonomy] = useState<PublicTaxonomyCatalog | null>(null);

  useEffect(() => {
    api
      .getPublicTaxonomy()
      .then((data) => setTaxonomy(data))
      .catch(() => {
        setTaxonomy(null);
      });
  }, [previewMode]);

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    router.push(
      trimmed ? `/directory?q=${encodeURIComponent(trimmed)}` : "/directory"
    );
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Asymmetrical Search-First Hero */}
      <section className="grid grid-cols-1 gap-8 border-b border-[var(--border-hairline)] pb-12 lg:grid-cols-12 lg:items-center">
        <div className="min-w-0 lg:col-span-8">
          <p className="inline-flex items-center gap-2 rounded-full bg-[#ECFEFF] px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[#0891B2]">
            <span className="h-2 w-2 rounded-full bg-[#FACC15]" />
            CampusConnect &middot; Verified Academic Faculty Platform
          </p>
          <h1 className="mt-4 font-serif text-4xl font-extrabold leading-[1.1] tracking-[0.02em] text-[var(--ink-primary)] sm:text-5xl lg:text-[56px]">
            Find your campus faculty by subject, department, and timetable.
          </h1>
          <p className="mt-4 max-w-2xl text-lg leading-[1.6] text-[var(--ink-secondary)]">
            An authoritative college faculty directory where every profile is
            email-verified and administrator-approved before public release.
            Students and visitors explore freely; educators manage profiles and
            room schedules under strict governance.
          </p>

          <form
            onSubmit={handleHeroSearch}
            className="mt-7 flex flex-col gap-3 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search faculty by name, department, designation, or subject..."
                aria-label="Search campus faculty"
                className="h-[50px] w-full rounded-xl border-[1.5px] border-[#D4D4D4] bg-white pl-11 pr-4 text-base text-[var(--ink-primary)] placeholder:text-[#A3A3A3]"
              />
            </div>
            <button
              type="submit"
              className="btn-press sv-btn-primary inline-flex h-[50px] items-center justify-center gap-2 px-8 text-[15px] shadow-sm"
            >
              Search Directory
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {taxonomy && taxonomy.departments.length > 0 && (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] uppercase text-[var(--ink-muted)]">
                Departments:
              </span>
              {taxonomy.departments.slice(0, 6).map((dept) => (
                <Link
                  key={dept.id}
                  href={`/directory?department=${encodeURIComponent(dept.name)}`}
                  className="rounded-full border-[1.5px] border-[#D4D4D4] bg-white px-3.5 py-1 text-xs font-semibold text-[var(--ink-secondary)] hover:border-[#D946EF] hover:bg-[#FDF4FF] hover:text-[#D946EF]"
                >
                  {dept.name}
                </Link>
              ))}
            </div>
          )}
        </div>

        <aside className="editorial-card min-w-0 rounded-2xl p-6 lg:col-span-4">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF9C3] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#854D0E]">
            Privacy &amp; Trust Guarantee
          </p>
          <h2 className="mt-2 font-serif text-3xl text-[var(--ink-primary)]">
            Zero private PII in public views
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
            Only the seven owner-approved fields are ever serialized publicly:
            Full Name, Photo, Designation, Department, Qualifications, Subjects,
            and Biography.
          </p>
          <div className="mt-5 border-t border-[var(--border-hairline)] pt-4 text-xs text-[var(--ink-muted)]">
            Phone numbers, email addresses, office room coordinates, and draft
            revisions are isolated behind PostgreSQL Row Level Security.
          </div>
        </aside>
      </section>

      {/* Four Portals Overview (Asymmetrical 12-Col Bento) */}
      <section className="pt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-[var(--ink-muted)]">
              Four Role-Scoped Portals
            </p>
            <h2 className="mt-1 font-serif text-3xl text-[var(--ink-primary)]">
              Choose your CampusConnect workspace
            </h2>
          </div>
          <Link
            href="/about"
            className="text-xs font-medium text-[var(--accent-cobalt)] hover:underline"
          >
            Read platform &amp; privacy guide &rarr;
          </Link>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-12">
          <Link
            href="/student"
            className="editorial-card editorial-card-interactive rounded-2xl p-6 md:col-span-7"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-[#0891B2]">
                <GraduationCap className="h-4 w-4" />
                Student Portal
              </span>
              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                No login required
              </span>
            </div>
            <h3 className="mt-3 font-serif text-3xl text-[var(--ink-primary)]">
              Discover faculty by department &amp; course
            </h3>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              Quick department browsing, subject filters, and clean academic
              profiles designed for students finding instructors on mobile or
              desktop.
            </p>
          </Link>

          <Link
            href="/directory"
            className="editorial-card editorial-card-interactive rounded-2xl p-6 md:col-span-5"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-[#0891B2]">
                <Compass className="h-4 w-4" />
                Public Directory
              </span>
              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                A–Z Index
              </span>
            </div>
            <h3 className="mt-3 font-serif text-3xl text-[var(--ink-primary)]">
              Full campus directory
            </h3>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              Search and paginate every approved faculty member across campuses,
              departments, and designations.
            </p>
          </Link>

          <Link
            href="/teacher/dashboard"
            className="editorial-card editorial-card-interactive rounded-2xl p-6 md:col-span-6"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-[var(--ink-primary)]">
                <UserCheck className="h-4 w-4" />
                Teacher Portal
              </span>
              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                Verified Faculty
              </span>
            </div>
            <h3 className="mt-3 font-serif text-3xl text-[var(--ink-primary)]">
              Manage profile &amp; sensitive requests
            </h3>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              Publish direct updates to biography, subjects, and department
              immediately, or submit Full Name &amp; Qualification changes for
              approval.
            </p>
          </Link>

          <Link
            href="/admin/dashboard"
            className="editorial-card editorial-card-interactive rounded-2xl p-6 md:col-span-6"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-[#0891B2]">
                <ShieldCheck className="h-4 w-4" />
                Administrator Portal
              </span>
              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                Campus Admin
              </span>
            </div>
            <h3 className="mt-3 font-serif text-3xl text-[var(--ink-primary)]">
              Verify registrations &amp; audit changes
            </h3>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              Review pending faculty onboarding, approve sensitive identity
              merges, manage lifecycle states, and inspect immutable audit logs.
            </p>
          </Link>
        </div>

        <div className="mt-6 flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-white/70 px-5 py-4 text-xs text-[var(--ink-secondary)]">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[var(--accent-cobalt)]" />
            <span>
              New faculty member? Verify your institutional email and submit
              your onboarding application.
            </span>
          </div>
          <Link
            href="/auth/register"
            className="font-medium text-[var(--accent-cobalt)] hover:underline"
          >
            Apply now &rarr;
          </Link>
        </div>
      </section>
    </div>
  );
}

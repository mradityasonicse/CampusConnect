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
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-12">
      {/* Editorial White-Canvas Hero Band */}
      <section className="editorial-card grid grid-cols-1 gap-8 rounded-[12px] p-6 sm:p-10 lg:grid-cols-12 lg:items-center lg:p-12">
        <div className="min-w-0 lg:col-span-8">
          <p className="inline-flex items-center gap-2 rounded-[6px] bg-[#f5e9d4] px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[#181d26]">
            <span className="h-2 w-2 rounded-full bg-[#aa2d00]" />
            CampusConnect &middot; Verified Academic Faculty Platform
          </p>
          <h1 className="mt-5 text-4xl font-normal leading-[1.15] tracking-normal text-[#181d26] sm:text-[40px] lg:text-[48px]">
            Find your campus faculty by subject, department, and timetable.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#333840]">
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
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#41454d]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search faculty by name, department, designation, or subject..."
                aria-label="Search campus faculty"
                className="h-[48px] w-full rounded-[6px] border border-[#dddddd] bg-white pl-11 pr-4 text-sm text-[#181d26] placeholder:text-[#9297a0]"
              />
            </div>
            <button
              type="submit"
              className="btn-press sv-btn-primary inline-flex h-[48px] items-center justify-center gap-2 px-6 text-base font-medium"
            >
              Search Directory
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link
              href="/free-slots"
              className="rounded-[6px] border border-[#dddddd] bg-[#a8d8c4]/40 px-3 py-1.5 text-xs font-medium text-[#181d26] hover:bg-[#a8d8c4]/70"
            >
              Free Slots Today &rarr;
            </Link>
            <Link
              href="/timetables"
              className="rounded-[6px] border border-[#dddddd] bg-[#f5e9d4]/70 px-3 py-1.5 text-xs font-medium text-[#181d26] hover:bg-[#f5e9d4]"
            >
              Campus Timetables Hub &rarr;
            </Link>
            <Link
              href="/student"
              className="rounded-[6px] border border-[#dddddd] bg-white px-3 py-1.5 text-xs font-medium text-[#333840] hover:bg-[#f8fafc] hover:text-[#181d26]"
            >
              Student Portal
            </Link>
          </div>

          {taxonomy && taxonomy.departments.length > 0 && (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] uppercase text-[#41454d]">
                Departments:
              </span>
              {taxonomy.departments.slice(0, 6).map((dept) => (
                <Link
                  key={dept.id}
                  href={`/directory?department=${encodeURIComponent(dept.name)}`}
                  className="rounded-[6px] border border-[#dddddd] bg-white px-3 py-1 text-xs font-medium text-[#333840] hover:border-[#9297a0] hover:bg-[#f8fafc] hover:text-[#181d26]"
                >
                  {dept.name}
                </Link>
              ))}
            </div>
          )}
        </div>

        <aside className="min-w-0 rounded-[10px] border border-[#dddddd] bg-[#f8fafc] p-6 lg:col-span-4">
          <p className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#a8d8c4] px-2.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#181d26]">
            Privacy &amp; Trust Guarantee
          </p>
          <h2 className="mt-3 text-2xl font-normal leading-snug text-[#181d26]">
            Zero private PII in public views
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#333840]">
            Only the seven owner-approved fields are ever serialized publicly:
            Full Name, Photo, Designation, Department, Qualifications, Subjects,
            and Biography.
          </p>
          <div className="mt-5 border-t border-[#dddddd] pt-4 text-xs text-[#41454d]">
            Phone numbers, email addresses, private office coordinates, and
            draft revisions remain isolated behind PostgreSQL Row Level Security.
          </div>
        </aside>
      </section>

      {/* Four Portals Overview (Airtable Signature Color-Block Rhythm) */}
      <section className="pt-14">
        <div className="flex flex-wrap items-end justify-between gap-4 rounded-[10px] border border-[#dddddd] bg-white/95 px-6 py-5">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-[#41454d]">
              Four Role-Scoped Portals
            </p>
            <h2 className="mt-1 text-[32px] font-normal leading-[1.2] text-[#181d26]">
              Choose your CampusConnect workspace
            </h2>
          </div>
          <Link
            href="/about"
            className="text-sm font-medium text-[#1b61c9] hover:text-[#1a3866] hover:underline"
          >
            Read platform &amp; privacy guide &rarr;
          </Link>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-12">
          {/* Signature Forest Card */}
          <Link
            href="/student"
            className="btn-press flex flex-col justify-between rounded-[12px] bg-[#0a2e0e] p-8 text-white transition-transform hover:-translate-y-0.5 md:col-span-7 sm:p-10"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-mono text-xs font-medium uppercase tracking-wider text-[#a8d8c4]">
                  <GraduationCap className="h-4 w-4" />
                  Student Portal
                </span>
                <span className="rounded-[6px] bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-[#181d26]">
                  Open / Student Account
                </span>
              </div>
              <h3 className="mt-4 text-[28px] font-normal leading-tight text-white">
                Discover faculty by department &amp; course
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-white/95">
                Quick department browsing, subject filters, and clean academic
                profiles designed for students finding instructors on mobile or
                desktop.
              </p>
            </div>
            <span className="mt-6 inline-flex w-fit items-center gap-2 rounded-[12px] bg-white px-4 py-2 text-sm font-medium text-[#181d26]">
              Open Student Portal <ArrowRight className="h-4 w-4" />
            </span>
          </Link>

          {/* Cream Callout Card */}
          <Link
            href="/directory"
            className="btn-press flex flex-col justify-between rounded-[10px] border border-[#dddddd] bg-[#f5e9d4] p-6 text-[#181d26] transition-transform hover:-translate-y-0.5 md:col-span-5 sm:p-8"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-mono text-xs font-medium uppercase tracking-wider text-[#181d26]">
                  <Compass className="h-4 w-4" />
                  Public Directory
                </span>
                <span className="rounded-[6px] bg-[#f4d35e] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#181d26]">
                  A–Z Index
                </span>
              </div>
              <h3 className="mt-4 text-2xl font-normal leading-snug text-[#181d26]">
                Full campus directory
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#333840]">
                Search and paginate every approved faculty member across
                campuses, departments, and designations.
              </p>
            </div>
            <span className="mt-6 inline-flex w-fit items-center gap-2 rounded-[12px] border border-[#dddddd] bg-white px-4 py-2 text-sm font-medium text-[#181d26]">
              Browse Directory <ArrowRight className="h-4 w-4" />
            </span>
          </Link>

          {/* Signature Coral Card */}
          <Link
            href="/teacher/dashboard"
            className="btn-press flex flex-col justify-between rounded-[12px] bg-[#aa2d00] p-8 text-white transition-transform hover:-translate-y-0.5 md:col-span-6 sm:p-10"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-mono text-xs font-medium uppercase tracking-wider text-[#fcab79]">
                  <UserCheck className="h-4 w-4" />
                  Teacher Portal
                </span>
                <span className="rounded-[6px] bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-[#181d26]">
                  Verified Faculty
                </span>
              </div>
              <h3 className="mt-4 text-[28px] font-normal leading-tight text-white">
                Manage profile &amp; sensitive requests
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-white/95">
                Publish direct updates to biography, subjects, and department
                immediately, or submit Full Name &amp; Qualification changes for
                approval.
              </p>
            </div>
            <span className="mt-6 inline-flex w-fit items-center gap-2 rounded-[12px] bg-white px-4 py-2 text-sm font-medium text-[#181d26]">
              Teacher Workspace <ArrowRight className="h-4 w-4" />
            </span>
          </Link>

          {/* Hero Dark Navy Card */}
          <Link
            href="/admin/dashboard"
            className="btn-press flex flex-col justify-between rounded-[12px] bg-[#181d26] p-8 text-white transition-transform hover:-translate-y-0.5 md:col-span-6 sm:p-10"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-mono text-xs font-medium uppercase tracking-wider text-[#f4d35e]">
                  <ShieldCheck className="h-4 w-4" />
                  Administrator Portal
                </span>
                <span className="rounded-[6px] bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-[#181d26]">
                  Campus Admin
                </span>
              </div>
              <h3 className="mt-4 text-[28px] font-normal leading-tight text-white">
                Verify registrations &amp; audit changes
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-white/95">
                Review pending faculty onboarding, approve sensitive identity
                merges, manage lifecycle states, and inspect immutable audit logs.
              </p>
            </div>
            <span className="mt-6 inline-flex w-fit items-center gap-2 rounded-[12px] bg-white px-4 py-2 text-sm font-medium text-[#181d26]">
              Admin Queue <ArrowRight className="h-4 w-4" />
            </span>
          </Link>
        </div>

        {/* Light Gray CTA Band */}
        <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-[12px] bg-[#e0e2e6] p-8 text-[#181d26] sm:flex-row sm:items-center sm:p-10">
          <div className="flex items-start gap-3">
            <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-[#181d26]" />
            <div>
              <h3 className="text-xl font-normal text-[#181d26]">
                Students: create a free CampusConnect account
              </h3>
              <p className="mt-1 text-sm text-[#333840]">
                Sign up freely as a student (or browse without logging in).
                Faculty access is granted only by Campus Admin via invite link.
              </p>
            </div>
          </div>
          <Link
            href="/auth/register"
            className="btn-press sv-btn-primary shrink-0 px-6 py-3 text-sm font-medium"
          >
            Create Student Account &rarr;
          </Link>
        </div>
      </section>
    </div>
  );
}

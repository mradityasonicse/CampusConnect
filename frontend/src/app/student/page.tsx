"use client";

import { GraduationCap, MapPin } from "lucide-react";

import { Breadcrumbs } from "@/components/Breadcrumbs";
import { DirectoryExplorer } from "@/components/DirectoryExplorer";

export default function StudentPortalPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <Breadcrumbs items={[{ label: "Student Portal" }]} />
      <div className="mb-8 border-b border-slate-200/80 pb-6">
        <div className="flex flex-wrap items-center gap-2">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-slate-800">
            <GraduationCap className="h-3.5 w-3.5 text-slate-600" />
            Student Portal &middot; No Login Required
          </p>
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 font-mono text-[11px] text-slate-600">
            <MapPin className="h-3.5 w-3.5 text-slate-500" />
            Includes Free-Time Building &amp; Cabin Locations
          </span>
        </div>
        <h1 className="mt-3 font-serif text-4xl text-slate-900 sm:text-5xl">
          Explore Instructors, Timetables &amp; Sitting Locations
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-600">
          Open to all Rungta International Skills University students and
          visitors — search by department, subject, or name and check which
          building each teacher sits in during free time.
        </p>
      </div>

      <DirectoryExplorer mode="student" />
    </div>
  );
}

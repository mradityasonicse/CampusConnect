"use client";

import { GraduationCap, MapPin } from "lucide-react";

import { Breadcrumbs } from "@/components/Breadcrumbs";
import { DirectoryExplorer } from "@/components/DirectoryExplorer";

export default function StudentPortalPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <Breadcrumbs items={[{ label: "Student Portal" }]} />
      <div className="mb-8 border-b border-[#c8d2bd]/80 pb-6">
        <div className="flex flex-wrap items-center gap-2">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-[#c8d2bd] bg-[#edf1e6] px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[#222e26]">
            <GraduationCap className="h-3.5 w-3.5 text-[#4a584b]" />
            Student Portal
          </p>
          <span className="inline-flex items-center gap-1 rounded-full border border-[#c8d2bd] bg-white px-3 py-1 font-mono text-[11px] text-[#4a584b]">
            <MapPin className="h-3.5 w-3.5 text-[#5a6b51]" />
            Includes Free-Time Building &amp; Cabin Locations
          </span>
        </div>
        <h1 className="mt-3 font-serif text-4xl text-[#173f32] sm:text-5xl">
          Explore Instructors, Timetables &amp; Sitting Locations
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#4a584b]">
          Open to all Rungta International Skills University students and
          visitors — search by department, subject, or name and check which
          building each teacher sits in during free time.
        </p>
      </div>

      <DirectoryExplorer mode="student" />
    </div>
  );
}

"use client";

import { GraduationCap } from "lucide-react";

import { DirectoryExplorer } from "@/components/DirectoryExplorer";

export default function StudentPortalPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 border-b border-[var(--border-hairline)] pb-6">
        <p className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.18em] text-[var(--accent-cobalt)]">
          <GraduationCap className="h-4 w-4" />
          Student Portal &middot; Open Academic Access
        </p>
        <h1 className="mt-2 font-serif text-4xl text-[var(--ink-primary)] sm:text-5xl">
          Explore Instructors &amp; Academic Backgrounds
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
          Pick a department below or search by subject to review faculty
          qualifications, biographies, and courses taught. No login required.
        </p>
      </div>

      <DirectoryExplorer mode="student" />
    </div>
  );
}

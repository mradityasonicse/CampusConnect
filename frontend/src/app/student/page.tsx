"use client";

import { GraduationCap } from "lucide-react";

import { Breadcrumbs } from "@/components/Breadcrumbs";
import { DirectoryExplorer } from "@/components/DirectoryExplorer";
import { SignedInGate } from "@/components/SignedInGate";

export default function StudentPortalPage() {
  return (
    <SignedInGate
      title="Sign in to open the Student Portal"
      description="Create a free student account or sign in (or launch Demo Student on the login page) to explore faculty, free slots, and timetables."
    >
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <Breadcrumbs items={[{ label: "Student Portal" }]} />
      <div className="mb-8 border-b border-[#173f32]/15 pb-6">
        <p className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.18em] text-[#2f6b53]">
          <GraduationCap className="h-4 w-4" />
          Student Portal &middot; Open Academic Access
        </p>
        <h1 className="mt-2 font-serif text-4xl text-[#123527] sm:text-5xl">
          Explore Instructors &amp; Academic Backgrounds
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#35463c]">
          Pick a department below or search by subject to review faculty
          qualifications, biographies, and courses taught.
        </p>
      </div>

      <DirectoryExplorer mode="student" />
      </div>
    </SignedInGate>
  );
}

"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Shield } from "lucide-react";

import { Breadcrumbs } from "@/components/Breadcrumbs";
import { LoadingCredit } from "@/components/CampusConnectLoader";
import { DirectoryExplorer } from "@/components/DirectoryExplorer";

function DirectoryContent() {
  const searchParams = useSearchParams();
  return (
    <DirectoryExplorer
      mode="directory"
      initialQuery={searchParams.get("q") ?? ""}
      initialDepartment={searchParams.get("department") ?? ""}
      initialDesignation={searchParams.get("designation") ?? ""}
      initialSubject={searchParams.get("subject") ?? ""}
    />
  );
}

export default function DirectoryPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <Breadcrumbs items={[{ label: "Faculty Directory" }]} />
      <div className="mb-8 flex flex-col justify-between gap-4 border-b border-[#c8d2bd] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#222e26]">
            Public Teacher Directory &middot; Open Access (No Login)
          </p>
          <h1 className="mt-2 font-serif text-4xl text-[#173f32] sm:text-5xl">
            Verified College Faculty Directory
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#4a584b]">
            Search approved educators across departments, designations,
            subjects, and free-time sitting buildings without creating an
            account.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 self-start rounded-full border border-[#c8d2bd] bg-[#fffdf8]/90 px-3.5 py-1.5 font-mono text-xs text-[#4a584b] shadow-sm">
          <Shield className="h-3.5 w-3.5" />
          Public Allowlist &middot; Zero Private PII
        </span>
      </div>

      <Suspense
        fallback={
          <div>
            <div className="editorial-card h-64 animate-pulse rounded-xl p-8" />
            <LoadingCredit />
          </div>
        }
      >
        <DirectoryContent />
      </Suspense>
    </div>
  );
}

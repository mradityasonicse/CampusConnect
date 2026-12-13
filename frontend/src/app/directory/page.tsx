"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Shield } from "lucide-react";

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
      <div className="mb-8 flex flex-col justify-between gap-4 border-b border-[var(--border-hairline)] pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--accent-cobalt)]">
            Public Teacher Directory &middot; Name A–Z
          </p>
          <h1 className="mt-2 font-serif text-4xl text-[var(--ink-primary)] sm:text-5xl">
            Verified College Faculty Directory
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
            Search approved educators across departments, academic designations,
            and teaching subjects without creating an account.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 self-start rounded-full border border-[var(--border-hairline)] bg-white px-3 py-1 font-mono text-xs text-[var(--accent-emerald)]">
          <Shield className="h-3.5 w-3.5" />
          7-Field Public Allowlist
        </span>
      </div>

      <Suspense
        fallback={
          <div className="editorial-card h-64 animate-pulse rounded-xl p-8" />
        }
      >
        <DirectoryContent />
      </Suspense>
    </div>
  );
}

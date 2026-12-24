"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Home, RefreshCw, Wrench } from "lucide-react";

import { LoadingCredit } from "@/components/CampusConnectLoader";
import { reportClientError } from "@/lib/errorReporting";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportClientError(error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-2xl items-center justify-center px-4 py-16 sm:px-6">
      <div className="editorial-card w-full rounded-2xl p-8 text-center sm:p-12">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#173f32] text-[#faf8f1] shadow-sm">
          <Wrench className="h-6 w-6" />
        </div>
        <p className="mt-5 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#4a584b]">
          Temporary Disruption
        </p>
        <h1 className="mt-2 font-serif text-4xl text-[#173f32] sm:text-5xl">
          We&apos;ll be back to you soon
        </h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[#4a584b]">
          Something unexpected happened while loading this page. Our team is
          already looking into it — please try again in a moment.
        </p>
        {error.digest && (
          <p className="mt-4 font-mono text-[11px] text-slate-400">
            Reference ID: {error.digest}
          </p>
        )}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="btn-press sv-btn-primary inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium"
          >
            <RefreshCw className="h-4 w-4" />
            Try Again
          </button>
          <Link
            href="/"
            className="btn-press inline-flex items-center gap-2 rounded-full border border-[#c8d2bd] bg-white px-6 py-2.5 text-sm font-medium text-[#173f32] hover:bg-[#edf1e6]"
          >
            <Home className="h-4 w-4" />
            Go to Home
          </Link>
        </div>
        <LoadingCredit className="mt-8" />
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardCheck, Clock, FileDiff, History, KeyRound, Users } from "lucide-react";

import { AdminPortalShell, StatusBadge } from "@/components/PortalShells";
import { api, ApiClientError } from "@/lib/api";
import { useAdminCampus } from "@/lib/useAdminCampus";
import type { AdminAuditEvent } from "@/lib/types";

export default function AdminDashboardPage() {
  const { accessToken, selectedCampusId, setSelectedCampusId } =
    useAdminCampus();

  const [pendingApps, setPendingApps] = useState(0);
  const [pendingChanges, setPendingChanges] = useState(0);
  const [totalTeachers, setTotalTeachers] = useState(0);
  const [suspendedTeachers, setSuspendedTeachers] = useState(0);
  const [recentAudits, setRecentAudits] = useState<AdminAuditEvent[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !selectedCampusId) return;
    Promise.all([
      api.listAdminRegistrations(accessToken, selectedCampusId, "pending_approval"),
      api.listAdminProfileReviews(accessToken, selectedCampusId),
      api.listAdminTeachers(accessToken, selectedCampusId),
      api.listAuditEvents(accessToken, selectedCampusId, 1, 5),
    ])
      .then(([apps, changes, teachers, audits]) => {
        setPendingApps(apps.length);
        setPendingChanges(changes.length);
        setTotalTeachers(teachers.length);
        setSuspendedTeachers(
          teachers.filter((t) => t.publication_state === "suspended").length
        );
        setRecentAudits(audits.items);
        setError(null);
      })
      .catch((err) => {
        setError(
          err instanceof ApiClientError
            ? err.message
            : "Unable to load administrator dashboard."
        );
      });
  }, [accessToken, selectedCampusId]);

  return (
    <AdminPortalShell
      selectedCampusId={selectedCampusId}
      onSelectCampusId={setSelectedCampusId}
    >
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl text-[var(--ink-primary)]">
            Campus Administrator Dashboard
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Add or remove teachers, monitor pending registrations, sensitive
            identity changes, and undo/redo decisions within 6 hours.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1.5 font-mono text-[11px] font-semibold text-amber-900">
            <Clock className="h-3.5 w-3.5" />
            6h Redo Active
          </span>
          <Link
            href="/auth/mfa"
            className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1.5 font-mono text-[11px] font-semibold text-[#4338ca] hover:bg-indigo-100"
          >
            <KeyRound className="h-3.5 w-3.5" />
            MFA Security
          </Link>
        </div>
      </div>

      {error && (
        <div className="mb-6 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/admin/applications"
          className="editorial-card editorial-card-interactive rounded-2xl p-6"
        >
          <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase text-[var(--accent-cobalt)]">
            <ClipboardCheck className="h-4 w-4" />
            Pending Applications
          </span>
          <p className="mt-3 font-serif text-5xl text-[var(--ink-primary)]">
            {pendingApps}
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Review verified teacher requests &rarr;
          </p>
        </Link>

        <Link
          href="/admin/changes"
          className="editorial-card editorial-card-interactive rounded-2xl p-6"
        >
          <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase text-[var(--accent-terracotta)]">
            <FileDiff className="h-4 w-4" />
            Sensitive Reviews
          </span>
          <p className="mt-3 font-serif text-5xl text-[var(--ink-primary)]">
            {pendingChanges}
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Name &amp; qualification merges &rarr;
          </p>
        </Link>

        <Link
          href="/admin/teachers"
          className="editorial-card editorial-card-interactive rounded-2xl p-6"
        >
          <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase text-[var(--accent-emerald)]">
            <Users className="h-4 w-4" />
            Campus Faculty
          </span>
          <p className="mt-3 font-serif text-5xl text-[var(--ink-primary)]">
            {totalTeachers}
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {suspendedTeachers} suspended &middot; Manage &rarr;
          </p>
        </Link>

        <Link
          href="/admin/audit"
          className="editorial-card editorial-card-interactive rounded-2xl p-6"
        >
          <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase text-[var(--ink-secondary)]">
            <History className="h-4 w-4" />
            Audit Trail
          </span>
          <p className="mt-3 font-serif text-5xl text-[var(--ink-primary)]">
            {recentAudits.length}
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Inspect immutable log &rarr;
          </p>
        </Link>
      </div>

      <section className="editorial-card mt-8 rounded-2xl p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-2xl">Recent Audit Activity</h2>
          <Link
            href="/admin/audit"
            className="text-xs font-medium text-[var(--accent-cobalt)] hover:underline"
          >
            View full log &rarr;
          </Link>
        </div>
        {recentAudits.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--ink-muted)]">
            No administrative audit events recorded yet.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-[var(--border-hairline)] text-xs">
            {recentAudits.map((ev) => (
              <li
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3"
              >
                <div className="flex items-center gap-3">
                  <StatusBadge status={ev.action} />
                  <span className="text-[var(--ink-secondary)]">
                    {ev.reason || ev.entity_type}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                  {new Date(ev.occurred_at).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AdminPortalShell>
  );
}

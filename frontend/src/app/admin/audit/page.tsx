"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { AdminPortalShell, StatusBadge } from "@/components/PortalShells";
import { api, ApiClientError } from "@/lib/api";
import { useAdminCampus } from "@/lib/useAdminCampus";
import type { AdminAuditEventPage } from "@/lib/types";

export default function AdminAuditLogPage() {
  const { accessToken, selectedCampusId, setSelectedCampusId } =
    useAdminCampus();
  const [page, setPage] = useState(1);
  const [auditPage, setAuditPage] = useState<AdminAuditEventPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken || !selectedCampusId) return;
    api
      .listAuditEvents(accessToken, selectedCampusId, page, 25)
      .then((data) => {
        setAuditPage(data);
        setError(null);
      })
      .catch((err) => {
        setError(
          err instanceof ApiClientError
            ? err.message
            : "Unable to load audit log."
        );
      });
  }, [accessToken, selectedCampusId, page]);

  return (
    <AdminPortalShell
      selectedCampusId={selectedCampusId}
      onSelectCampusId={(id) => {
        setSelectedCampusId(id);
        setPage(1);
      }}
    >
      <h1 className="font-serif text-4xl text-[var(--ink-primary)]">
        Immutable Campus Audit Log
      </h1>
      <p className="mt-1 text-sm text-[var(--ink-secondary)]">
        Append-only record of registration approvals, sensitive merges,
        lifecycle actions, and taxonomy changes.
      </p>

      {error && (
        <div className="mt-4 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900">
          {error}
        </div>
      )}

      <div className="editorial-card mt-6 overflow-x-auto rounded-xl">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--border-hairline)] bg-[#FAFAF8] font-mono uppercase text-[var(--ink-muted)]">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Entity</th>
              <th className="px-4 py-3">Reason / Request ID</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)]">
            {auditPage?.items.map((ev) => (
              <tr key={ev.id}>
                <td className="px-4 py-3 font-mono text-[11px] text-[var(--ink-muted)]">
                  {new Date(ev.occurred_at).toLocaleString()}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={ev.action} />
                </td>
                <td className="px-4 py-3">
                  {ev.entity_type}
                  {ev.entity_id ? (
                    <span className="ml-1 font-mono text-[10px] text-[var(--ink-muted)]">
                      ({ev.entity_id.slice(0, 8)})
                    </span>
                  ) : null}
                </td>
                <td className="px-4 py-3 text-[var(--ink-secondary)]">
                  {ev.reason || ev.request_id}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {auditPage && auditPage.pagination.total_pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-xs">
          <span className="font-mono text-[var(--ink-muted)]">
            Page {auditPage.pagination.page} of{" "}
            {auditPage.pagination.total_pages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!auditPage.pagination.has_previous}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-white px-3 py-1.5 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            <button
              type="button"
              disabled={!auditPage.pagination.has_next}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-white px-3 py-1.5 disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </AdminPortalShell>
  );
}

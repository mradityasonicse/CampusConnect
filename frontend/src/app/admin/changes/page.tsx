"use client";

import { useCallback, useEffect, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { AdminPortalShell } from "@/components/PortalShells";
import { api, ApiClientError } from "@/lib/api";
import { useAdminCampus } from "@/lib/useAdminCampus";
import type { AdminSensitiveReviewQueueItem } from "@/lib/types";

export default function AdminSensitiveChangesPage() {
  const { me } = useAuth();
  const { accessToken, selectedCampusId, setSelectedCampusId } =
    useAdminCampus();
  const [items, setItems] = useState<AdminSensitiveReviewQueueItem[]>([]);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken || !selectedCampusId) return;
    try {
      setItems(
        await api.listAdminProfileReviews(accessToken, selectedCampusId)
      );
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load sensitive review queue."
      );
    }
  }, [accessToken, selectedCampusId]);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (
    revisionId: string,
    decision: "approved" | "rejected" | "changes_requested",
    expectedVersion?: number
  ) => {
    if (!accessToken || !selectedCampusId) return;
    setError(null);
    setNotice(null);
    try {
      await api.decideProfileReview(accessToken, selectedCampusId, revisionId, {
        decision,
        teacher_message: messages[revisionId]?.trim() || null,
        internal_notes: notes[revisionId]?.trim() || null,
        expected_request_version: expectedVersion ?? null,
      });
      setNotice(`Sensitive change marked ${decision}.`);
      await load();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to record sensitive review decision."
      );
    }
  };

  return (
    <AdminPortalShell
      selectedCampusId={selectedCampusId}
      onSelectCampusId={setSelectedCampusId}
    >
      <h1 className="font-serif text-4xl text-[var(--ink-primary)]">
        Sensitive Profile Change Queue
      </h1>
      <p className="mt-1 text-sm text-[var(--ink-secondary)]">
        Compare current published identity values against proposed Full Name or
        Educational Qualification updates.
      </p>

      {error && (
        <div className="mt-4 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-900">
          {notice}
        </div>
      )}

      <div className="mt-6 space-y-4">
        {items.length === 0 ? (
          <div className="editorial-card rounded-xl p-10 text-center text-sm text-[var(--ink-muted)]">
            No pending sensitive profile change requests.
          </div>
        ) : (
          items.map((item) => (
            <div key={item.revision_id} className="editorial-card rounded-xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
                <span className="font-mono text-xs text-[var(--accent-cobalt)]">
                  Changed fields: {item.changed_sensitive_fields.join(", ")} &middot; v
                  {item.request_version ?? 1}
                </span>
                <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                  Profile {item.profile_id}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-lg bg-[#FAFAF8] p-4">
                  <p className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                    Current Published
                  </p>
                  <p className="mt-1 font-serif text-xl">
                    {item.current_full_name}
                  </p>
                  <p className="mt-2 text-xs text-[var(--ink-secondary)]">
                    {item.current_educational_qualifications}
                  </p>
                </div>

                <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-4">
                  <p className="font-mono text-[10px] uppercase text-[var(--accent-cobalt)]">
                    Proposed Change
                  </p>
                  <p className="mt-1 font-serif text-xl">
                    {item.requested_full_name}
                  </p>
                  <p className="mt-2 text-xs text-[var(--ink-primary)]">
                    {item.requested_educational_qualifications}
                  </p>
                </div>
              </div>

              {item.profile_owner_user_id === me?.user_id ? (
                <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                  Self-review prohibited — another Campus Administrator must
                  decide this request.
                </div>
              ) : (
                <>
                  <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      placeholder="Teacher message (required for reject / changes_requested)"
                      value={messages[item.revision_id] ?? ""}
                      onChange={(e) =>
                        setMessages((p) => ({
                          ...p,
                          [item.revision_id]: e.target.value,
                        }))
                      }
                      className="rounded-lg border border-[var(--border-hairline)] bg-[#FAFAF8] px-3 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Internal notes (confidential)"
                      value={notes[item.revision_id] ?? ""}
                      onChange={(e) =>
                        setNotes((p) => ({
                          ...p,
                          [item.revision_id]: e.target.value,
                        }))
                      }
                      className="rounded-lg border border-[var(--border-hairline)] bg-[#FAFAF8] px-3 py-1.5 text-xs"
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        decide(item.revision_id, "approved", item.request_version)
                      }
                      className="btn-press rounded-md bg-[var(--accent-emerald)] px-3.5 py-1.5 text-xs font-medium text-white"
                    >
                      Approve &amp; Merge
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        decide(
                          item.revision_id,
                          "changes_requested",
                          item.request_version
                        )
                      }
                      className="btn-press rounded-md bg-amber-600 px-3.5 py-1.5 text-xs font-medium text-white"
                    >
                      Request Changes
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        decide(item.revision_id, "rejected", item.request_version)
                      }
                      className="btn-press rounded-md bg-red-700 px-3.5 py-1.5 text-xs font-medium text-white"
                    >
                      Reject
                    </button>
                  </div>
                </>
              )}
            </div>
          ))
        )}
      </div>
    </AdminPortalShell>
  );
}

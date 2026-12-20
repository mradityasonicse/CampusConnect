"use client";

import { useCallback, useEffect, useState } from "react";
import { Clock, RotateCcw } from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { AdminPortalShell, StatusBadge } from "@/components/PortalShells";
import { api, ApiClientError } from "@/lib/api";
import { getRedoWindowStatus } from "@/lib/decisionWindow";
import { useAdminCampus } from "@/lib/useAdminCampus";
import type {
  AdminSensitiveReviewHistoryItem,
  AdminSensitiveReviewQueueItem,
} from "@/lib/types";

export default function AdminSensitiveChangesPage() {
  const { me } = useAuth();
  const { accessToken, selectedCampusId, setSelectedCampusId } =
    useAdminCampus();
  const [items, setItems] = useState<AdminSensitiveReviewQueueItem[]>([]);
  const [history, setHistory] = useState<AdminSensitiveReviewHistoryItem[]>([]);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [redoReasons, setRedoReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  const load = useCallback(async () => {
    if (!accessToken || !selectedCampusId) return;
    try {
      const [pending, hist] = await Promise.all([
        api.listAdminProfileReviews(accessToken, selectedCampusId),
        api
          .listAdminProfileReviewHistory(accessToken, selectedCampusId)
          .catch(() => []),
      ]);
      setItems(pending);
      setHistory(hist);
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
      setNotice(
        `Sensitive change marked ${decision}. Undo / redo available for 6 hours below.`
      );
      await load();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to record sensitive review decision."
      );
    }
  };

  const redo = async (
    revisionId: string,
    newDecision: "reopen" | "approved" | "rejected" | "changes_requested"
  ) => {
    if (!accessToken || !selectedCampusId) return;
    const reason =
      redoReasons[revisionId]?.trim() ||
      `Admin redid sensitive change decision (${newDecision}) within 6-hour window`;
    setError(null);
    setNotice(null);
    try {
      await api.redoProfileReviewDecision(
        accessToken,
        selectedCampusId,
        revisionId,
        { new_decision: newDecision, reason }
      );
      setRedoReasons((p) => ({ ...p, [revisionId]: "" }));
      setNotice(
        newDecision === "reopen"
          ? "Decision undone — item returned to pending review queue."
          : `Decision changed to ${newDecision} within 6-hour window.`
      );
      await load();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to redo sensitive change decision."
      );
    }
  };

  return (
    <AdminPortalShell
      selectedCampusId={selectedCampusId}
      onSelectCampusId={setSelectedCampusId}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-4xl text-[var(--ink-primary)]">
            Sensitive Profile Change Queue
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Compare current published identity values against proposed Full Name
            or Qualification updates. Decided items can be redone within 6 hours.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1.5 font-mono text-[11px] font-semibold text-[#4338ca]">
          <Clock className="h-3.5 w-3.5" />
          6-Hour Redo Window
        </span>
      </div>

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
                <div className="rounded-lg bg-slate-50/90 p-4">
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

                <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-4">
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
                      className="rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs"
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
                      className="rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs"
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

      {/* Recently Decided (Redoable under 6 hours) */}
      {history.length > 0 && (
        <section className="mt-10 space-y-3">
          <h2 className="font-serif text-2xl text-[#0f2920]">
            Recently Decided Changes (6-Hour Redo)
          </h2>
          {history.map((h) => {
            const redoInfo = getRedoWindowStatus(h.reviewed_at, nowMs);
            return (
              <div
                key={h.revision_id}
                className="editorial-card flex flex-col justify-between gap-4 rounded-xl p-5 md:flex-row md:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={h.decision} />
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                        redoInfo.allowed
                          ? "bg-amber-100 text-amber-900"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      <Clock className="h-3 w-3" />
                      {redoInfo.allowed
                        ? `Redoable · ${redoInfo.remainingLabel}`
                        : redoInfo.remainingLabel}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-medium text-[#0f2920]">
                    {h.current_full_name} &rarr; {h.requested_full_name}
                  </p>
                  <p className="text-xs text-[#4b6158]">
                    {h.changed_sensitive_fields.join(", ")} &middot;{" "}
                    {new Date(h.reviewed_at).toLocaleString()}
                  </p>
                </div>

                {redoInfo.allowed && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      placeholder="Redo reason..."
                      value={redoReasons[h.revision_id] ?? ""}
                      onChange={(e) =>
                        setRedoReasons((p) => ({
                          ...p,
                          [h.revision_id]: e.target.value,
                        }))
                      }
                      className="w-44 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => redo(h.revision_id, "reopen")}
                      className="btn-press inline-flex items-center gap-1 rounded-md bg-[#4338ca] px-3 py-1.5 text-xs font-medium text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Undo &amp; Reopen
                    </button>
                    {h.decision !== "approved" && (
                      <button
                        type="button"
                        onClick={() => redo(h.revision_id, "approved")}
                        className="btn-press rounded-md bg-[#0f766e] px-3 py-1.5 text-xs font-medium text-white"
                      >
                        Approve Instead
                      </button>
                    )}
                    {h.decision !== "rejected" && (
                      <button
                        type="button"
                        onClick={() => redo(h.revision_id, "rejected")}
                        className="btn-press rounded-md bg-red-700 px-3 py-1.5 text-xs font-medium text-white"
                      >
                        Reject Instead
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}
    </AdminPortalShell>
  );
}

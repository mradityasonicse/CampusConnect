"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Clock, RotateCcw, X } from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { AdminPortalShell, StatusBadge } from "@/components/PortalShells";
import { api, ApiClientError } from "@/lib/api";
import { getRedoWindowStatus } from "@/lib/decisionWindow";
import { useAdminCampus } from "@/lib/useAdminCampus";
import type { ClosureRequest } from "@/lib/types";

export default function AdminClosureRequestsPage() {
  const { me } = useAuth();
  const { accessToken, selectedCampusId, setSelectedCampusId } =
    useAdminCampus();
  const [requests, setRequests] = useState<ClosureRequest[]>([]);
  const [messages, setMessages] = useState<Record<string, string>>({});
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
      setRequests(
        await api.listAdminClosureRequests(accessToken, selectedCampusId)
      );
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load closure requests."
      );
    }
  }, [accessToken, selectedCampusId]);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (
    closureId: string,
    decision: "approved" | "rejected"
  ) => {
    if (!accessToken || !selectedCampusId) return;
    const message = messages[closureId]?.trim();
    if (!message) {
      setError("A reviewer message is required for closure decisions.");
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await api.decideClosureRequest(
        accessToken,
        selectedCampusId,
        closureId,
        {
          decision,
          reviewer_message: message,
        }
      );
      setNotice(
        `Account closure request ${decision}. You can undo or redo this decision for the next 6 hours.`
      );
      await load();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to decide closure request."
      );
    }
  };

  const redo = async (
    closureId: string,
    newDecision: "reopen" | "approved" | "rejected"
  ) => {
    if (!accessToken || !selectedCampusId) return;
    const reason =
      redoReasons[closureId]?.trim() ||
      `Admin redid closure decision (${newDecision}) within 6-hour grace window`;
    setError(null);
    setNotice(null);
    try {
      await api.redoClosureDecision(accessToken, selectedCampusId, closureId, {
        new_decision: newDecision,
        reason,
      });
      setRedoReasons((p) => ({ ...p, [closureId]: "" }));
      setNotice(
        newDecision === "reopen"
          ? "Closure decision undone — request reopened to pending review."
          : `Closure decision updated to ${newDecision} within the 6-hour window.`
      );
      await load();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to redo closure decision."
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
            Account Closure Review Queue
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Approving or rejecting a teacher account closure logs an audit
            entry and remains <strong>reversible/redoable for 6 hours</strong>.
            Self-approval is prohibited.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1.5 font-mono text-[11px] font-semibold text-[#4338ca]">
          <Clock className="h-3.5 w-3.5" />
          6-Hour Redo Window Active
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
        {requests.length === 0 ? (
          <div className="editorial-card rounded-xl p-10 text-center text-sm text-[var(--ink-muted)]">
            No account closure requests for this campus.
          </div>
        ) : (
          requests.map((req) => {
            const redoInfo =
              req.status === "approved" || req.status === "rejected"
                ? getRedoWindowStatus(req.reviewed_at, nowMs)
                : null;
            return (
              <div key={req.id} className="editorial-card rounded-xl p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={req.status} />
                      {redoInfo && (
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
                      )}
                    </div>
                    <p className="mt-2 font-mono text-xs text-[var(--ink-muted)]">
                      User: {req.user_id}
                    </p>
                    <p className="mt-2 text-sm text-[var(--ink-primary)]">
                      Reason: {req.reason}
                    </p>
                    {req.reviewer_message && (
                      <p className="mt-2 text-xs text-[var(--ink-secondary)]">
                        Decision note: {req.reviewer_message}
                      </p>
                    )}
                    {req.reviewed_at && (
                      <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)]">
                        Decided: {new Date(req.reviewed_at).toLocaleString()}
                      </p>
                    )}
                  </div>

                  {req.status === "pending_review" &&
                    (req.user_id === me?.user_id ? (
                      <span className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
                        Self-review prohibited
                      </span>
                    ) : (
                      <div className="w-full max-w-md space-y-2">
                        <input
                          type="text"
                          placeholder="Mandatory decision message..."
                          value={messages[req.id] ?? ""}
                          onChange={(e) =>
                            setMessages((p) => ({
                              ...p,
                              [req.id]: e.target.value,
                            }))
                          }
                          className="w-full rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => decide(req.id, "approved")}
                            className="btn-press inline-flex items-center gap-1 rounded-md bg-red-700 px-3.5 py-1.5 text-xs font-medium text-white"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve &amp; Close Account
                          </button>
                          <button
                            type="button"
                            onClick={() => decide(req.id, "rejected")}
                            className="btn-press inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-white px-3.5 py-1.5 text-xs font-medium"
                          >
                            <X className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}

                  {redoInfo?.allowed && req.user_id !== me?.user_id && (
                    <div className="w-full max-w-md space-y-2 rounded-xl border border-amber-300/80 bg-amber-50/85 p-3.5">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-900">
                        6-Hour Undo / Redo Decision
                      </p>
                      <input
                        type="text"
                        placeholder="Optional redo audit reason..."
                        value={redoReasons[req.id] ?? ""}
                        onChange={(e) =>
                          setRedoReasons((p) => ({
                            ...p,
                            [req.id]: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => redo(req.id, "reopen")}
                          className="btn-press inline-flex items-center gap-1 rounded-md bg-[#4338ca] px-3 py-1.5 text-xs font-medium text-white"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Undo &amp; Reopen
                        </button>
                        {req.status === "approved" ? (
                          <button
                            type="button"
                            onClick={() => redo(req.id, "rejected")}
                            className="btn-press inline-flex items-center gap-1 rounded-md border border-[#14523e]/25 bg-white px-3 py-1.5 text-xs font-medium text-[#0f2920]"
                          >
                            Switch to Rejected
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => redo(req.id, "approved")}
                            className="btn-press inline-flex items-center gap-1 rounded-md bg-red-700 px-3 py-1.5 text-xs font-medium text-white"
                          >
                            Switch to Approved
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </AdminPortalShell>
  );
}

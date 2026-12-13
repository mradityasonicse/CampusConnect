"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, X } from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { AdminPortalShell, StatusBadge } from "@/components/PortalShells";
import { api, ApiClientError } from "@/lib/api";
import { useAdminCampus } from "@/lib/useAdminCampus";
import type { ClosureRequest } from "@/lib/types";

export default function AdminClosureRequestsPage() {
  const { me } = useAuth();
  const { accessToken, selectedCampusId, setSelectedCampusId } =
    useAdminCampus();
  const [requests, setRequests] = useState<ClosureRequest[]>([]);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
      setNotice(`Account closure request ${decision}.`);
      await load();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to decide closure request."
      );
    }
  };

  return (
    <AdminPortalShell
      selectedCampusId={selectedCampusId}
      onSelectCampusId={setSelectedCampusId}
    >
      <h1 className="font-serif text-4xl text-[var(--ink-primary)]">
        Account Closure Review Queue
      </h1>
      <p className="mt-1 text-sm text-[var(--ink-secondary)]">
        Approving a closure unpublishes the profile, clears private contacts,
        cancels pending sensitive requests, revokes teacher roles, and marks the
        account closed. Self-approval is prohibited.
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
        {requests.length === 0 ? (
          <div className="editorial-card rounded-xl p-10 text-center text-sm text-[var(--ink-muted)]">
            No account closure requests for this campus.
          </div>
        ) : (
          requests.map((req) => (
            <div key={req.id} className="editorial-card rounded-xl p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <StatusBadge status={req.status} />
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
                        className="w-full rounded-lg border border-[var(--border-hairline)] bg-[#f7f5f0] px-3 py-1.5 text-xs"
                      />
                      <div className="flex gap-2">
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
              </div>
            </div>
          ))
        )}
      </div>
    </AdminPortalShell>
  );
}

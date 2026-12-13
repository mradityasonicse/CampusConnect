"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, X } from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { AdminPortalShell, StatusBadge } from "@/components/PortalShells";
import { api, ApiClientError } from "@/lib/api";
import { useAdminCampus } from "@/lib/useAdminCampus";
import type { RegistrationApplication } from "@/lib/types";

export default function AdminApplicationsPage() {
  const { me } = useAuth();
  const { accessToken, selectedCampusId, setSelectedCampusId } =
    useAdminCampus();
  const [applications, setApplications] = useState<RegistrationApplication[]>(
    []
  );
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken || !selectedCampusId) return;
    try {
      setApplications(
        await api.listAdminRegistrations(accessToken, selectedCampusId)
      );
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load registration applications."
      );
    }
  }, [accessToken, selectedCampusId]);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (
    applicationId: string,
    decision: "approved" | "rejected"
  ) => {
    if (!accessToken || !selectedCampusId) return;
    setError(null);
    setNotice(null);
    try {
      await api.decideRegistration(accessToken, selectedCampusId, applicationId, {
        decision,
        teacher_message: messages[applicationId]?.trim() || null,
        internal_notes: notes[applicationId]?.trim() || null,
      });
      setNotice(`Application ${decision}.`);
      await load();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to record decision."
      );
    }
  };

  return (
    <AdminPortalShell
      selectedCampusId={selectedCampusId}
      onSelectCampusId={setSelectedCampusId}
    >
      <h1 className="font-serif text-4xl text-[var(--ink-primary)]">
        Teacher Registration Applications
      </h1>
      <p className="mt-1 text-sm text-[var(--ink-secondary)]">
        Approval atomically grants the teacher role, publishes the initial
        profile snapshot, and logs an audit entry. Self-review is blocked.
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
        {applications.length === 0 ? (
          <div className="editorial-card rounded-xl p-10 text-center text-sm text-[var(--ink-muted)]">
            No registration applications found for this campus.
          </div>
        ) : (
          applications.map((app) => (
            <div key={app.id} className="editorial-card rounded-xl p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <StatusBadge status={app.status} />
                  <h2 className="mt-2 font-serif text-2xl">
                    {app.initial_full_name}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                    {app.initial_educational_qualifications}
                  </p>
                  <p className="mt-2 font-mono text-[11px] text-[var(--ink-muted)]">
                    Applicant ID: {app.user_id}
                  </p>
                </div>

                {app.status === "pending_approval" &&
                  (app.user_id === me?.user_id ? (
                    <span className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
                      Self-review prohibited
                    </span>
                  ) : (
                    <div className="w-full max-w-md space-y-2">
                      <input
                        type="text"
                        placeholder="Teacher-facing message (required when rejecting)"
                        value={messages[app.id] ?? ""}
                        onChange={(e) =>
                          setMessages((p) => ({
                            ...p,
                            [app.id]: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-[var(--border-hairline)] bg-[#f7f5f0] px-3 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Internal reviewer notes (never shared with teacher)"
                        value={notes[app.id] ?? ""}
                        onChange={(e) =>
                          setNotes((p) => ({ ...p, [app.id]: e.target.value }))
                        }
                        className="w-full rounded-lg border border-[var(--border-hairline)] bg-[#f7f5f0] px-3 py-1.5 text-xs"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => decide(app.id, "approved")}
                          className="btn-press inline-flex items-center gap-1 rounded-md bg-[var(--accent-emerald)] px-3.5 py-1.5 text-xs font-medium text-white"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve &amp; Publish
                        </button>
                        <button
                          type="button"
                          onClick={() => decide(app.id, "rejected")}
                          className="btn-press inline-flex items-center gap-1 rounded-md bg-red-700 px-3.5 py-1.5 text-xs font-medium text-white"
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

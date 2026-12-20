"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Clock, Copy, MailPlus, RotateCcw, X } from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { AdminPortalShell, StatusBadge } from "@/components/PortalShells";
import { api, ApiClientError } from "@/lib/api";
import { getRedoWindowStatus } from "@/lib/decisionWindow";
import { useAdminCampus } from "@/lib/useAdminCampus";
import type { RegistrationApplication, TeacherInvitation } from "@/lib/types";

export default function AdminApplicationsPage() {
  const { me } = useAuth();
  const { accessToken, selectedCampusId, setSelectedCampusId } =
    useAdminCampus();
  const [applications, setApplications] = useState<RegistrationApplication[]>(
    []
  );
  const [invitations, setInvitations] = useState<TeacherInvitation[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteNotes, setInviteNotes] = useState("");
  const [createdToken, setCreatedToken] = useState<string | null>(null);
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
      const [apps, invs] = await Promise.all([
        api.listAdminRegistrations(accessToken, selectedCampusId),
        api.listTeacherInvitations(accessToken, selectedCampusId),
      ]);
      setApplications(apps);
      setInvitations(invs);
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
      setNotice(
        `Application ${decision}. You can undo or redo this decision for 6 hours.`
      );
      await load();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to record decision."
      );
    }
  };

  const redo = async (
    applicationId: string,
    newDecision: "reopen" | "approved" | "rejected"
  ) => {
    if (!accessToken || !selectedCampusId) return;
    const reason =
      redoReasons[applicationId]?.trim() ||
      `Admin redid registration decision (${newDecision}) within 6-hour window`;
    setError(null);
    setNotice(null);
    try {
      await api.redoRegistrationDecision(
        accessToken,
        selectedCampusId,
        applicationId,
        { new_decision: newDecision, reason }
      );
      setRedoReasons((p) => ({ ...p, [applicationId]: "" }));
      setNotice(
        newDecision === "reopen"
          ? "Decision undone — application moved back to Pending Approval."
          : `Decision updated to ${newDecision} within the 6-hour redo window.`
      );
      await load();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to redo decision."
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
            Teacher Registration Applications
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Approve or reject teacher registrations. Decisions stay{" "}
            <strong>undoable / redoable for at least 6 hours</strong> with full
            audit history.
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
        {applications.length === 0 ? (
          <div className="editorial-card rounded-xl p-10 text-center text-sm text-[var(--ink-muted)]">
            No registration applications found for this campus.
          </div>
        ) : (
          applications.map((app) => {
            const redoInfo =
              app.status === "approved" || app.status === "rejected"
                ? getRedoWindowStatus(app.reviewed_at, nowMs)
                : null;
            return (
              <div key={app.id} className="editorial-card rounded-xl p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={app.status} />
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
                          className="w-full rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          placeholder="Internal reviewer notes (never shared with teacher)"
                          value={notes[app.id] ?? ""}
                          onChange={(e) =>
                            setNotes((p) => ({ ...p, [app.id]: e.target.value }))
                          }
                          className="w-full rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs"
                        />
                        <div className="flex flex-wrap gap-2">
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

                  {redoInfo?.allowed && app.user_id !== me?.user_id && (
                    <div className="w-full max-w-md space-y-2 rounded-xl border border-amber-300/80 bg-amber-50/85 p-3.5">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-900">
                        6-Hour Undo / Redo Decision
                      </p>
                      <input
                        type="text"
                        placeholder="Optional redo audit reason..."
                        value={redoReasons[app.id] ?? ""}
                        onChange={(e) =>
                          setRedoReasons((p) => ({
                            ...p,
                            [app.id]: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => redo(app.id, "reopen")}
                          className="btn-press inline-flex items-center gap-1 rounded-md bg-[#4338ca] px-3 py-1.5 text-xs font-medium text-white"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Undo &amp; Reopen
                        </button>
                        {app.status === "approved" ? (
                          <button
                            type="button"
                            onClick={() => redo(app.id, "rejected")}
                            className="btn-press rounded-md bg-red-700 px-3 py-1.5 text-xs font-medium text-white"
                          >
                            Switch to Rejected
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => redo(app.id, "approved")}
                            className="btn-press rounded-md bg-[#0f766e] px-3 py-1.5 text-xs font-medium text-white"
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

      {/* Teacher Onboarding Invitations */}
      <section className="mt-10 space-y-4">
        <h2 className="font-serif text-3xl text-[var(--ink-primary)]">
          Teacher Onboarding Invitations
        </h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!accessToken || !selectedCampusId || !inviteEmail.trim()) return;
            setError(null);
            setNotice(null);
            try {
              const res = await api.createTeacherInvitation(
                accessToken,
                selectedCampusId,
                {
                  invited_email: inviteEmail.trim(),
                  invited_full_name: inviteName.trim() || null,
                  notes: inviteNotes.trim() || null,
                }
              );
              setCreatedToken(res.invite_token);
              setInviteEmail("");
              setInviteName("");
              setInviteNotes("");
              setNotice("Teacher invitation created.");
              await load();
            } catch (err) {
              setError(
                err instanceof ApiClientError
                  ? err.message
                  : "Unable to create teacher invitation."
              );
            }
          }}
          className="editorial-card grid grid-cols-1 gap-3 rounded-xl p-5 sm:grid-cols-4"
        >
          <input
            type="email"
            required
            placeholder="Invited institutional email"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            className="rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="Full name (optional)"
            value={inviteName}
            onChange={(e) => setInviteName(e.target.value)}
            className="rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="Notes (optional)"
            value={inviteNotes}
            onChange={(e) => setInviteNotes(e.target.value)}
            className="rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="btn-press inline-flex items-center justify-center gap-1.5 rounded-lg bg-[var(--ink-primary)] px-4 py-2 text-xs font-medium text-white"
          >
            <MailPlus className="h-3.5 w-3.5" />
            Issue Invite
          </button>
        </form>

        {createdToken && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-950">
            <span>
              Invite token (shown once):{" "}
              <code className="font-mono font-semibold">{createdToken}</code>
            </span>
            <button
              type="button"
              onClick={() => {
                const url = `${window.location.origin}/auth/register?invite=${encodeURIComponent(createdToken)}`;
                navigator.clipboard?.writeText(url);
                setNotice("Invite registration URL copied to clipboard.");
              }}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-400 bg-white px-2.5 py-1 font-medium"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Link
            </button>
          </div>
        )}

        <div className="space-y-2">
          {invitations.map((inv) => (
            <div
              key={inv.id}
              className="editorial-card flex flex-wrap items-center justify-between gap-3 rounded-xl px-5 py-3.5 text-xs"
            >
              <div>
                <span className="font-semibold text-[var(--ink-primary)]">
                  {inv.invited_email}
                </span>
                {inv.invited_full_name && (
                  <span className="ml-2 text-[var(--ink-secondary)]">
                    ({inv.invited_full_name})
                  </span>
                )}
                <p className="mt-0.5 font-mono text-[11px] text-[var(--ink-muted)]">
                  Expires {new Date(inv.expires_at).toLocaleDateString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={inv.status} />
                {inv.status === "pending" && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!accessToken || !selectedCampusId) return;
                      await api.revokeTeacherInvitation(
                        accessToken,
                        selectedCampusId,
                        inv.id
                      );
                      setNotice("Invitation revoked.");
                      await load();
                    }}
                    className="rounded-md border border-red-200 bg-white px-2.5 py-1 text-red-700 hover:bg-red-50"
                  >
                    Revoke
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </AdminPortalShell>
  );
}

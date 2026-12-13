"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  FlaskConical,
  Lock,
  ShieldCheck,
  Users,
  Vote,
  X,
} from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { StatusBadge } from "@/components/PortalShells";
import { api, ApiClientError } from "@/lib/api";
import type { CampusPublic, OwnerOverview } from "@/lib/types";

export default function OwnerGovernancePage() {
  const {
    loading,
    configured,
    previewMode,
    enablePreviewMode,
    accessToken,
  } = useAuth();

  const [overview, setOverview] = useState<OwnerOverview | null>(null);
  const [campuses, setCampuses] = useState<CampusPublic[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [proposalType, setProposalType] = useState<
    | "appoint_campus_admin"
    | "revoke_campus_admin"
    | "add_owner"
    | "remove_owner"
    | "recover_owner"
    | "depart_owner"
  >("appoint_campus_admin");
  const [targetUserId, setTargetUserId] = useState("");
  const [campusId, setCampusId] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!accessToken) return;
    try {
      const [data, campusList] = await Promise.all([
        api.getOwnerOverview(accessToken),
        api.listCampuses(),
      ]);
      setOverview(data);
      setCampuses(campusList);
      if (campusList.length > 0 && !campusId) {
        setCampusId(campusList[0].id);
      }
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Project Owner authority is required to view this console."
      );
    }
  }, [accessToken, campusId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !targetUserId.trim() || !reason.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.createOwnerProposal(accessToken, {
        proposal_type: proposalType,
        target_user_id: targetUserId.trim(),
        campus_id:
          proposalType === "appoint_campus_admin" ||
          proposalType === "revoke_campus_admin"
            ? campusId || null
            : null,
        reason: reason.trim(),
      });
      setOverview(updated);
      setTargetUserId("");
      setReason("");
      setNotice("Governance proposal created and initial vote recorded.");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to create governance proposal."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleVote = async (
    proposalId: string,
    vote: "approve" | "reject"
  ) => {
    if (!accessToken) return;
    setError(null);
    setNotice(null);
    try {
      const updated = await api.castOwnerVote(accessToken, proposalId, { vote });
      setOverview(updated);
      setNotice(`Vote (${vote}) recorded.`);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Unable to cast vote."
      );
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="editorial-card h-72 animate-pulse rounded-2xl p-8" />
      </div>
    );
  }

  if (!accessToken || (!overview && error)) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
        <div className="editorial-card rounded-2xl p-10">
          <Lock className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
          <h1 className="mt-4 font-serif text-4xl text-[var(--ink-primary)]">
            Project Owner Governance Console
          </h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            {error ||
              "Only active MFA-verified Project Owners can view the 3-owner roster and vote on administrator appointments."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/auth/login"
              className="btn-press rounded-lg bg-[var(--ink-primary)] px-5 py-2.5 text-sm font-medium text-white"
            >
              Sign In
            </Link>
            {!configured && !previewMode && (
              <button
                type="button"
                onClick={enablePreviewMode}
                className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-5 py-2.5 text-sm font-medium text-amber-950"
              >
                <FlaskConical className="h-4 w-4" />
                Open Sample UI Preview
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="border-b border-[var(--border-hairline)] pb-6">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--accent-cobalt)]">
          Three-Owner Governance &amp; Authority Separation
        </p>
        <h1 className="mt-2 font-serif text-4xl text-[var(--ink-primary)] sm:text-5xl">
          Project Owner Governance Console
        </h1>
        <p className="mt-2 max-w-3xl text-sm text-[var(--ink-secondary)]">
          Campus Administrator appointments and revocations require 2/3 owner
          approval; owner roster changes and recovery require unanimous approval.
          Owner authority is separated from routine teacher personal data.
        </p>
      </div>

      {error && (
        <div className="mt-5 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-5 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-900">
          {notice}
        </div>
      )}

      {overview && (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left: Owner Roster & Active Admins */}
          <div className="space-y-6 lg:col-span-5">
            <section className="editorial-card rounded-2xl p-6">
              <h2 className="flex items-center gap-2 font-serif text-2xl">
                <ShieldCheck className="h-5 w-5 text-[var(--accent-emerald)]" />
                Project Owner Roster ({overview.owners.length})
              </h2>
              <ul className="mt-4 space-y-3">
                {overview.owners.map((o) => (
                  <li
                    key={o.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[#f7f5f0] p-3.5 text-xs"
                  >
                    <div>
                      <p className="font-medium text-[var(--ink-primary)]">
                        {o.display_name}
                      </p>
                      <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                        {o.mfa_verified_at ? "MFA Verified" : "MFA Pending"}
                      </p>
                    </div>
                    <StatusBadge status={o.status} />
                  </li>
                ))}
              </ul>
            </section>

            <section className="editorial-card rounded-2xl p-6">
              <h2 className="flex items-center gap-2 font-serif text-2xl">
                <Users className="h-5 w-5 text-[var(--accent-cobalt)]" />
                Active Campus Administrators
              </h2>
              <ul className="mt-4 space-y-2.5 text-xs">
                {overview.active_campus_admins.map((admin) => (
                  <li
                    key={admin.id}
                    className="flex items-center justify-between rounded-xl bg-[#f7f5f0] px-3.5 py-2.5"
                  >
                    <span className="font-mono">{admin.id.slice(0, 8)}...</span>
                    <span className="text-[var(--ink-secondary)]">
                      {admin.campus_name}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 text-xs text-amber-950">
              <h3 className="font-semibold">Open Owner Decisions (§18)</h3>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-amber-900">
                <li>Retention duration &amp; legal hold schedule</li>
                <li>Production email notification provider &amp; retry quotas</li>
                <li>Photo bucket lifecycle &amp; cryptographically verified DB identity</li>
              </ul>
            </section>
          </div>

          {/* Right: Create Proposal & Vote */}
          <div className="space-y-6 lg:col-span-7">
            <form
              onSubmit={handleCreateProposal}
              className="editorial-card space-y-4 rounded-2xl p-6"
            >
              <h2 className="flex items-center gap-2 font-serif text-2xl">
                <Vote className="h-5 w-5 text-[var(--accent-cobalt)]" />
                New Governance Proposal
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium uppercase text-[var(--ink-muted)]">
                    Proposal Type
                  </label>
                  <select
                    value={proposalType}
                    onChange={(e) =>
                      setProposalType(
                        e.target.value as typeof proposalType
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f7f5f0] px-3 py-2 text-xs"
                  >
                    <option value="appoint_campus_admin">
                      Appoint Campus Admin (2/3)
                    </option>
                    <option value="revoke_campus_admin">
                      Revoke Campus Admin (2/3)
                    </option>
                    <option value="add_owner">Add Project Owner (Unanimous)</option>
                    <option value="remove_owner">
                      Remove Project Owner (Unanimous)
                    </option>
                    <option value="recover_owner">
                      Recover Owner Account (Unanimous)
                    </option>
                  </select>
                </div>

                {(proposalType === "appoint_campus_admin" ||
                  proposalType === "revoke_campus_admin") && (
                  <div>
                    <label className="block text-xs font-medium uppercase text-[var(--ink-muted)]">
                      Campus
                    </label>
                    <select
                      value={campusId}
                      onChange={(e) => setCampusId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f7f5f0] px-3 py-2 text-xs"
                    >
                      {campuses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium uppercase text-[var(--ink-muted)]">
                  Target User UUID
                </label>
                <input
                  type="text"
                  required
                  placeholder="00000000-0000-4000-8000-000000000000"
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f7f5f0] px-3 py-2 font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium uppercase text-[var(--ink-muted)]">
                  Governance Justification
                </label>
                <textarea
                  rows={2}
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Document why this authority change is proposed..."
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f7f5f0] px-3 py-2 text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="btn-press rounded-lg bg-[var(--ink-primary)] px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
              >
                {busy ? "Submitting..." : "Create Proposal & Vote Approve"}
              </button>
            </form>

            <section className="space-y-3">
              <h2 className="font-serif text-2xl">Governance Proposals</h2>
              {overview.proposals.map((p) => {
                const approvals = p.votes.filter(
                  (v) => v.vote === "approve"
                ).length;
                const activeOwners = overview.owners.filter(
                  (o) => o.status === "active"
                ).length;
                const needed =
                  p.required_threshold === "two_thirds"
                    ? Math.ceil((2 * activeOwners) / 3)
                    : activeOwners;
                return (
                  <div key={p.id} className="editorial-card rounded-xl p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-semibold uppercase text-[var(--accent-cobalt)]">
                          {p.proposal_type.replace(/_/g, " ")}
                        </span>
                        <span className="ml-2 font-mono text-[11px] text-[var(--ink-muted)]">
                          Threshold: {approvals}/{needed} ({p.required_threshold})
                        </span>
                      </div>
                      <StatusBadge status={p.status} />
                    </div>
                    <p className="mt-2 text-sm text-[var(--ink-primary)]">
                      {p.reason}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-[var(--ink-muted)]">
                      Target: {p.target_user_id}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3">
                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        {p.votes.map((v) => (
                          <span
                            key={v.id}
                            className="rounded bg-[#f7f5f0] px-2 py-0.5 font-mono"
                          >
                            {v.owner_name}: {v.vote}
                          </span>
                        ))}
                      </div>
                      {p.status === "open" && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleVote(p.id, "approve")}
                            className="btn-press inline-flex items-center gap-1 rounded-md bg-[var(--accent-emerald)] px-3 py-1 text-xs font-medium text-white"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVote(p.id, "reject")}
                            className="btn-press inline-flex items-center gap-1 rounded-md bg-red-700 px-3 py-1 text-xs font-medium text-white"
                          >
                            <X className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Send, XCircle } from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { StatusBadge, TeacherPortalShell } from "@/components/PortalShells";
import { api, ApiClientError } from "@/lib/api";
import type { TeacherPortalState } from "@/lib/types";

export default function TeacherSensitiveChangesPage() {
  const { accessToken, me } = useAuth();
  const [portal, setPortal] = useState<TeacherPortalState | null>(null);
  const [fullNameInput, setFullNameInput] = useState("");
  const [qualsInput, setQualsInput] = useState("");
  const [busyField, setBusyField] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const hydrate = useCallback((state: TeacherPortalState) => {
    const activeList = state.active_sensitive_requests ?? [];
    const rev = state.published_revision;
    const nameReq = activeList.find((r) =>
      r.changed_sensitive_fields.includes("full_name")
    );
    const qualReq = activeList.find((r) =>
      r.changed_sensitive_fields.includes("educational_qualifications")
    );
    setFullNameInput(nameReq?.full_name ?? rev?.full_name ?? "");
    setQualsInput(
      qualReq?.educational_qualifications ??
        rev?.educational_qualifications ??
        ""
    );
  }, []);

  useEffect(() => {
    if (!accessToken || !me?.teacher_profile_id) return;
    api
      .getTeacherPortal(accessToken)
      .then((state) => {
        setPortal(state);
        hydrate(state);
      })
      .catch((err) => {
        setError(
          err instanceof ApiClientError
            ? err.message
            : "Unable to load sensitive change requests."
        );
      });
  }, [accessToken, me?.teacher_profile_id, hydrate]);

  const submitField = async (
    field: "full_name" | "educational_qualifications",
    submitNow: boolean
  ) => {
    if (!accessToken || !portal?.published_revision) return;
    const value =
      field === "full_name" ? fullNameInput.trim() : qualsInput.trim();
    if (!value) {
      setError("Proposed value must not be empty.");
      return;
    }
    setBusyField(field);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.upsertPerFieldSensitiveRequest(accessToken, {
        field_name: field,
        base_published_revision_id: portal.published_revision.id,
        proposed_value: value,
        submit_now: submitNow,
      });
      setPortal(updated);
      hydrate(updated);
      setNotice(
        submitNow
          ? `Submitted ${field.replace("_", " ")} change request for Campus Admin review.`
          : `Saved draft for ${field.replace("_", " ")}.`
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to save sensitive change request."
      );
    } finally {
      setBusyField(null);
    }
  };

  const cancelRequest = async (revisionId: string) => {
    if (!accessToken) return;
    setBusyField(revisionId);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.cancelSensitiveRequest(accessToken, revisionId);
      setPortal(updated);
      hydrate(updated);
      setNotice("Sensitive change request cancelled.");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to cancel sensitive request."
      );
    } finally {
      setBusyField(null);
    }
  };

  const activeList = portal?.active_sensitive_requests ?? [];
  const nameReq = activeList.find((r) =>
    r.changed_sensitive_fields.includes("full_name")
  );
  const qualReq = activeList.find((r) =>
    r.changed_sensitive_fields.includes("educational_qualifications")
  );
  const historyList = portal?.sensitive_request_history ?? [];

  return (
    <TeacherPortalShell>
      {error && (
        <div className="mb-4 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-900">
          <Check className="h-4 w-4 shrink-0" />
          {notice}
        </div>
      )}

      {!portal ? (
        <div className="editorial-card h-64 animate-pulse rounded-2xl p-8" />
      ) : (
        <div className="space-y-8">
          <div>
            <h1 className="font-serif text-4xl text-[var(--ink-primary)]">
              Sensitive Field Change Requests
            </h1>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Full Name and Educational Qualifications support independent
              per-field requests. Current published values stay live until
              approved; non-sensitive updates remain preserved on merge.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Independent Full Name Card */}
            <div className="editorial-card space-y-4 rounded-2xl p-6">
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
                <div>
                  <h2 className="font-serif text-2xl">Full Name</h2>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Current live: {portal.published_revision?.full_name}
                  </p>
                </div>
                {nameReq && <StatusBadge status={nameReq.review_status} />}
              </div>

              <input
                type="text"
                disabled={portal.publication_state === "archived"}
                value={fullNameInput}
                onChange={(e) => setFullNameInput(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[#FAFAFA] px-3 py-2 text-sm"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={
                    busyField === "full_name" ||
                    portal.publication_state === "archived"
                  }
                  onClick={() => submitField("full_name", false)}
                  className="btn-press rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-2 text-xs font-medium"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={
                    busyField === "full_name" ||
                    portal.publication_state === "archived"
                  }
                  onClick={() => submitField("full_name", true)}
                  className="btn-press inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-cobalt)] px-3.5 py-2 text-xs font-medium text-white"
                >
                  <Send className="h-3.5 w-3.5" />
                  {nameReq ? "Update & Resubmit" : "Submit Full Name Request"}
                </button>
                {nameReq && (
                  <button
                    type="button"
                    disabled={busyField === nameReq.id}
                    onClick={() => cancelRequest(nameReq.id)}
                    className="btn-press inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Cancel Request
                  </button>
                )}
              </div>
            </div>

            {/* Independent Educational Qualifications Card */}
            <div className="editorial-card space-y-4 rounded-2xl p-6">
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
                <div>
                  <h2 className="font-serif text-2xl">
                    Educational Qualifications
                  </h2>
                  <p className="line-clamp-1 text-xs text-[var(--ink-muted)]">
                    Current live:{" "}
                    {portal.published_revision?.educational_qualifications}
                  </p>
                </div>
                {qualReq && <StatusBadge status={qualReq.review_status} />}
              </div>

              <textarea
                rows={3}
                disabled={portal.publication_state === "archived"}
                value={qualsInput}
                onChange={(e) => setQualsInput(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[#FAFAFA] px-3 py-2 text-sm"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={
                    busyField === "educational_qualifications" ||
                    portal.publication_state === "archived"
                  }
                  onClick={() =>
                    submitField("educational_qualifications", false)
                  }
                  className="btn-press rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-2 text-xs font-medium"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={
                    busyField === "educational_qualifications" ||
                    portal.publication_state === "archived"
                  }
                  onClick={() =>
                    submitField("educational_qualifications", true)
                  }
                  className="btn-press inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-cobalt)] px-3.5 py-2 text-xs font-medium text-white"
                >
                  <Send className="h-3.5 w-3.5" />
                  {qualReq ? "Update & Resubmit" : "Submit Qualifications Request"}
                </button>
                {qualReq && (
                  <button
                    type="button"
                    disabled={busyField === qualReq.id}
                    onClick={() => cancelRequest(qualReq.id)}
                    className="btn-press inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Cancel Request
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Read-Only Sensitive Request History & Decisions (§3.3) */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="editorial-card rounded-2xl p-6">
              <h2 className="font-serif text-2xl">
                Sensitive Request History (Read-Only)
              </h2>
              {historyList.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--ink-muted)]">
                  No sensitive change versions recorded yet.
                </p>
              ) : (
                <ul className="mt-4 space-y-2.5 text-xs">
                  {historyList.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[#FAFAFA] p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-medium">
                          Rev #{item.revision_no} &middot;{" "}
                          {item.changed_sensitive_fields.join(", ")}
                        </span>
                        <StatusBadge status={item.review_status} />
                      </div>
                      <p className="mt-1 text-[var(--ink-secondary)]">
                        {item.changed_sensitive_fields.includes("full_name")
                          ? item.full_name
                          : item.educational_qualifications}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="editorial-card rounded-2xl p-6">
              <h2 className="font-serif text-2xl">Administrator Decisions</h2>
              {portal.recent_reviews.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--ink-muted)]">
                  No administrator review decisions recorded yet.
                </p>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {portal.recent_reviews.map((rev) => (
                    <li
                      key={rev.id}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[#FAFAFA] p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <StatusBadge status={rev.decision} />
                        <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                          {new Date(rev.reviewed_at).toLocaleDateString()}
                        </span>
                      </div>
                      {rev.teacher_message && (
                        <p className="mt-2 text-[var(--ink-primary)]">
                          {rev.teacher_message}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </TeacherPortalShell>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MailCheck,
  UserPlus,
} from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { StatusBadge } from "@/components/PortalShells";
import { api, ApiClientError } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import type {
  CampusPublic,
  RegistrationApplication,
  TeacherInvitationVerify,
} from "@/lib/types";

export default function RegisterAndOnboardingPage() {
  const { configured, loading, accessToken, userEmail, me, authError, refreshMe } =
    useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authFormError, setAuthFormError] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState(false);

  const [campuses, setCampuses] = useState<CampusPublic[]>([]);
  const [applications, setApplications] = useState<RegistrationApplication[]>([]);
  const [campusId, setCampusId] = useState("");
  const [inviteToken, setInviteToken] = useState("");
  const [inviteInfo, setInviteInfo] = useState<TeacherInvitationVerify | null>(
    null
  );
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [initialFullName, setInitialFullName] = useState("");
  const [initialQualifications, setInitialQualifications] = useState("");
  const [regError, setRegError] = useState<string | null>(null);
  const [regSuccess, setRegSuccess] = useState<string | null>(null);
  const [submittingReg, setSubmittingReg] = useState(false);

  useEffect(() => {
    const rawInvite =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("invite")
        : null;
    if (rawInvite && rawInvite.trim().length >= 16) {
      const cleaned = rawInvite.trim();
      setInviteToken(cleaned);
      api
        .verifyTeacherInvitation(cleaned)
        .then((info) => {
          setInviteInfo(info);
          setCampusId(info.campus_id);
          if (info.invited_full_name) {
            setInitialFullName((prev) => prev || info.invited_full_name || "");
          }
          setEmail((prev) => prev || info.invited_email);
          setInviteError(null);
        })
        .catch((err) => {
          setInviteError(
            err instanceof ApiClientError
              ? err.message
              : "Invitation link is invalid or expired."
          );
        });
    }
  }, []);

  useEffect(() => {
    api
      .listCampuses()
      .then((list) => {
        setCampuses(list);
        if (list.length > 0) {
          setCampusId((prev) => prev || list[0].id);
        }
      })
      .catch(() => {
        // Optional when backend is unconfigured
      });
  }, []);

  const loadRegistrations = useCallback(async () => {
    if (!accessToken) {
      setApplications([]);
      return;
    }
    try {
      const list = await api.listMyRegistrations(accessToken);
      setApplications(list);
    } catch {
      // Handled via authError
    }
  }, [accessToken]);

  useEffect(() => {
    loadRegistrations();
  }, [loadRegistrations]);

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    setSubmittingAuth(true);
    setAuthFormError(null);
    setAuthNotice(null);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
      });
      if (error) {
        setAuthFormError(error.message);
      } else if (!data.session) {
        setAuthNotice(
          "Account created. Check your inbox and verify your email before submitting your faculty application."
        );
      } else {
        await refreshMe();
      }
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleRegistrationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;

    setSubmittingReg(true);
    setRegError(null);
    setRegSuccess(null);

    const latestRejected = applications.find((a) => a.status === "rejected");

    try {
      await api.submitRegistration(accessToken, {
        campus_id: campusId,
        initial_full_name: initialFullName.trim(),
        initial_educational_qualifications: initialQualifications.trim(),
        supersedes_application_id: latestRejected?.id ?? null,
        invite_token: inviteToken.trim() || null,
      });
      setRegSuccess(
        "Registration application submitted. A campus administrator will review your credentials."
      );
      setInitialFullName("");
      setInitialQualifications("");
      await Promise.all([refreshMe(), loadRegistrations()]);
    } catch (err) {
      setRegError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to submit teacher registration."
      );
    } finally {
      setSubmittingReg(false);
    }
  };

  const hasActivePending = applications.some(
    (a) => a.status === "pending_approval" || a.status === "pending_verification"
  );
  const isApprovedTeacher = Boolean(me?.teacher_profile_id);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--accent-cobalt)]">
            Verified Faculty Onboarding
          </p>
          <h1 className="mt-2 font-serif text-4xl text-[var(--ink-primary)] sm:text-5xl">
            Faculty Registration &amp; Application
          </h1>
        </div>
        {!accessToken && (
          <Link
            href="/auth/login"
            className="text-xs font-medium text-[var(--accent-cobalt)] hover:underline"
          >
            Already have an account? Sign in &rarr;
          </Link>
        )}
      </div>

      {inviteInfo && (
        <div className="mb-6 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-950">
          <p className="font-semibold">
            Verified Campus Invitation &middot; {inviteInfo.campus_name}
          </p>
          <p className="mt-1">
            Issued for <strong>{inviteInfo.invited_email}</strong> &middot; Status:{" "}
            <span className="font-mono uppercase">{inviteInfo.status}</span>
          </p>
        </div>
      )}
      {inviteError && (
        <div className="mb-6 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900">
          {inviteError}
        </div>
      )}

      {!configured && (
        <div className="mb-8 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p className="text-xs">
            Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in{" "}
            <code>frontend/.env.local</code> to enable account creation and
            email verification.
          </p>
        </div>
      )}

      {loading ? (
        <div className="editorial-card h-64 animate-pulse rounded-xl p-8" />
      ) : !accessToken ? (
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          <form
            onSubmit={handleSignUp}
            className="editorial-card space-y-4 rounded-2xl p-6 sm:p-8 md:col-span-7"
          >
            <h2 className="font-serif text-2xl">Step 1: Create your account</h2>
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                Institutional Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="faculty@campus.edu"
                className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#FAFAFA] px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#FAFAFA] px-3.5 py-2.5 text-sm"
              />
            </div>

            {authFormError && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
                {authFormError}
              </p>
            )}
            {authNotice && (
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                {authNotice}
              </p>
            )}

            <button
              type="submit"
              disabled={!configured || submittingAuth}
              className="btn-press inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--ink-primary)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              {submittingAuth ? "Creating account..." : "Register Account"}
            </button>
          </form>

          <div className="editorial-card rounded-2xl p-6 md:col-span-5">
            <h2 className="font-serif text-2xl">Onboarding Sequence</h2>
            <ol className="mt-4 space-y-3 text-sm text-[var(--ink-secondary)]">
              <li>1. Create your account and confirm your email address.</li>
              <li>2. Submit your Full Name and Educational Qualifications.</li>
              <li>3. Await Campus Administrator review and approval.</li>
            </ol>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          <div className="editorial-card rounded-2xl p-6 md:col-span-5">
            <h2 className="font-serif text-2xl text-[var(--ink-primary)]">
              Account Summary
            </h2>
            {authError && (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
                {authError}
              </p>
            )}
            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="font-mono text-[11px] uppercase text-[var(--ink-muted)]">
                  Email
                </dt>
                <dd className="mt-0.5 font-medium">
                  {userEmail ?? "Authenticated"}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[11px] uppercase text-[var(--ink-muted)]">
                  Verification
                </dt>
                <dd className="mt-1">
                  {me?.email_verified ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                      <MailCheck className="h-3.5 w-3.5" />
                      Email Verified
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                      <Clock className="h-3.5 w-3.5" />
                      Verification Required
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[11px] uppercase text-[var(--ink-muted)]">
                  Active Roles
                </dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {me?.roles && me.roles.length > 0 ? (
                    me.roles.map((role) => (
                      <span
                        key={role.id}
                        className="rounded-md border border-[var(--border-hairline)] bg-[#FAFAFA] px-2 py-0.5 font-mono text-xs"
                      >
                        {role.role_key} @ {role.campus_slug}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-[var(--ink-muted)]">
                      Pending role assignment
                    </span>
                  )}
                </dd>
              </div>
            </dl>

            <div className="mt-6 flex flex-wrap gap-2 border-t border-[var(--border-hairline)] pt-4">
              {isApprovedTeacher && (
                <Link
                  href="/teacher/dashboard"
                  className="btn-press rounded-md bg-[var(--ink-primary)] px-3.5 py-2 text-xs font-medium text-white"
                >
                  Open Teacher Portal
                </Link>
              )}
              {me?.roles.some((r) => r.role_key === "campus_admin") && (
                <Link
                  href="/admin/dashboard"
                  className="btn-press rounded-md border border-[var(--border-hairline)] bg-white px-3.5 py-2 text-xs font-medium"
                >
                  Open Admin Portal
                </Link>
              )}
            </div>
          </div>

          <div className="space-y-6 md:col-span-7">
            {!isApprovedTeacher && !hasActivePending && (
              <div className="editorial-card rounded-2xl p-6">
                <h2 className="font-serif text-2xl">
                  Submit Faculty Application
                </h2>
                {!me?.email_verified && (
                  <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Confirm your email address in your inbox before submitting
                    this application.
                  </p>
                )}

                <form onSubmit={handleRegistrationSubmit} className="mt-4 space-y-4">
                  <div>
                    <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                      Campus
                    </label>
                    <select
                      required
                      value={campusId}
                      onChange={(e) => setCampusId(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#FAFAFA] px-3 py-2 text-sm"
                    >
                      {campuses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                      Invitation Token (Required for invite-only campuses)
                    </label>
                    <input
                      type="text"
                      value={inviteToken}
                      onChange={(e) => setInviteToken(e.target.value)}
                      placeholder="Paste admin-issued invite token if applicable"
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#FAFAFA] px-3.5 py-2 text-xs font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                      Full Name (Public &amp; Sensitive)
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      value={initialFullName}
                      onChange={(e) => setInitialFullName(e.target.value)}
                      placeholder="e.g., Dr. Asha Rao"
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#FAFAFA] px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                      Educational Qualifications (Required)
                    </label>
                    <textarea
                      required
                      rows={3}
                      maxLength={10000}
                      value={initialQualifications}
                      onChange={(e) => setInitialQualifications(e.target.value)}
                      placeholder="e.g., Ph.D. in Computer Science, M.Tech"
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#FAFAFA] px-3 py-2 text-sm"
                    />
                  </div>

                  {regError && (
                    <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
                      {regError}
                    </p>
                  )}
                  {regSuccess && (
                    <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                      {regSuccess}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={
                      submittingReg || !me?.email_verified || campuses.length === 0
                    }
                    className="btn-press rounded-lg bg-[var(--ink-primary)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
                  >
                    {submittingReg
                      ? "Submitting..."
                      : "Submit Registration Application"}
                  </button>
                </form>
              </div>
            )}

            <div className="editorial-card rounded-2xl p-6">
              <h2 className="font-serif text-2xl">Application History</h2>
              {applications.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--ink-muted)]">
                  No registration applications submitted yet.
                </p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {applications.map((app) => (
                    <li
                      key={app.id}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[#FAFAFA] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium">
                          {app.initial_full_name}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          {app.status === "approved" && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                          )}
                          <StatusBadge status={app.status} />
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                        {app.initial_educational_qualifications}
                      </p>
                      {app.teacher_message && (
                        <p className="mt-2 rounded-md border border-[var(--border-hairline)] bg-white px-3 py-2 text-xs">
                          Reviewer message: {app.teacher_message}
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
    </div>
  );
}

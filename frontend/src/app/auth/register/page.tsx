"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Lock,
  MailCheck,
  ShieldCheck,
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

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authFormError, setAuthFormError] = useState<string | null>(null);
  const [submittingAuth, setSubmittingAuth] = useState(false);

  const [hasInviteParam, setHasInviteParam] = useState(false);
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
    if (rawInvite && rawInvite.trim().length > 0) {
      setHasInviteParam(true);
      const cleaned = rawInvite.trim();
      setInviteToken(cleaned);
      if (cleaned.length < 16) {
        setInviteError(
          "This faculty invitation link is invalid. Contact your Campus Administrator for a new invite."
        );
        return;
      }
      api
        .verifyTeacherInvitation(cleaned)
        .then((info) => {
          setInviteInfo(info);
          setCampusId(info.campus_id);
          if (info.invited_full_name) {
            setInitialFullName((prev) => prev || info.invited_full_name || "");
            setFullName((prev) => prev || info.invited_full_name || "");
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
    if (!accessToken || !hasInviteParam) {
      setApplications([]);
      return;
    }
    try {
      const list = await api.listMyRegistrations(accessToken);
      setApplications(list);
    } catch {
      // Handled via authError
    }
  }, [accessToken, hasInviteParam]);

  useEffect(() => {
    void loadRegistrations();
  }, [loadRegistrations]);

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteValid) {
      setAuthFormError(
        "A valid campus invitation link is required to create a faculty account."
      );
      return;
    }
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    setSubmittingAuth(true);
    setAuthFormError(null);
    setAuthNotice(null);
    try {
      const cleanedName = fullName.trim();
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: cleanedName ? { data: { display_name: cleanedName } } : undefined,
      });
      if (error) {
        setAuthFormError(error.message);
      } else if (!data.session) {
        setAuthNotice(
          "Account created. Check your inbox and verify your email to finish your faculty invite onboarding."
        );
      } else {
        if (cleanedName) {
          try {
            await api.updateDisplayName(data.session.access_token, cleanedName);
          } catch {
            // Non-blocking: account is already created
          }
        }
        await refreshMe();
      }
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleRegistrationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !inviteInfo) return;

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
        invite_token: inviteToken.trim(),
      });
      setRegSuccess(
        "Faculty onboarding details submitted. A Campus Administrator will complete your approval."
      );
      setInitialFullName("");
      setInitialQualifications("");
      await Promise.all([refreshMe(), loadRegistrations()]);
    } catch (err) {
      setRegError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to submit faculty onboarding application."
      );
    } finally {
      setSubmittingReg(false);
    }
  };

  const hasActivePending = applications.some(
    (a) => a.status === "pending_approval" || a.status === "pending_verification"
  );
  const isApprovedTeacher = Boolean(me?.teacher_profile_id);
  const isAdmin = Boolean(me?.roles.some((r) => r.role_key === "campus_admin"));
  const inviteValid = Boolean(hasInviteParam && inviteInfo && !inviteError);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.18em] text-[#173f32]">
            <ShieldCheck className="h-4 w-4" />
            Invite-Only Faculty Onboarding
          </p>
          <h1 className="mt-2 font-serif text-4xl text-[#222e26] sm:text-5xl">
            {hasInviteParam
              ? "Accept Faculty Invitation"
              : "Invite-Only Faculty Access"}
          </h1>
        </div>
        {!accessToken && (
          <Link
            href="/auth/login"
            className="text-xs font-medium text-[#173f32] hover:underline"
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
            Account registration is temporarily unavailable. Please try again
            later or contact your campus administrator.
          </p>
        </div>
      )}

      {loading ? (
        <div className="editorial-card h-64 animate-pulse rounded-xl p-8" />
      ) : !accessToken ? (
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          {!inviteValid ? (
            <div className="editorial-card rounded-2xl p-6 sm:p-8 md:col-span-7">
              <Lock className="h-8 w-8 text-[#72512d]" />
              <h2 className="mt-3 text-2xl font-medium text-[#222e26]">
                {hasInviteParam
                  ? "This invitation link is invalid or expired"
                  : "Public account registration is disabled"}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#4a584b]">
                Students browse faculty directories, default cabins, free slots,
                and timetables directly in the Student Portal with no account
                needed. Faculty and administrator accounts are created only
                through a private invitation link issued by your campus
                administrator.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href="/student"
                  className="btn-press rounded-full bg-[#173f32] px-5 py-2.5 text-sm font-medium text-[#faf8f1]"
                >
                  Open Student Portal
                </Link>
                <Link
                  href="/auth/login"
                  className="inline-flex items-center rounded-full border border-[#c8d2bd] bg-[#fffdf8] px-5 py-2.5 text-sm font-medium text-[#173f32] hover:bg-[#edf1e6]"
                >
                  Staff Sign In
                </Link>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSignUp}
              className="editorial-card space-y-4 rounded-2xl p-6 sm:p-8 md:col-span-7"
            >
              <h2 className="text-2xl font-medium text-[#222e26]">
                Step 1: Activate your invited faculty account
              </h2>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g., Aarav Sharma"
                  className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-email"
                  className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]"
                >
                  Email Address
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  autoComplete="email"
                  readOnly={inviteValid}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="faculty@rungta.edu"
                  className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3.5 py-2.5 text-sm read-only:opacity-80"
                />
              </div>

              <div>
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]"
                >
                  Password (min 8 chars)
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="reg-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] py-2.5 pl-3.5 pr-11 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[#5d6b61] hover:bg-[#e4ebdf] hover:text-[#123527]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {password.length > 0 && (
                  <p
                    role="status"
                    aria-live="polite"
                    className={`mt-1 text-[11px] ${
                      password.length >= 8
                        ? "text-[#173f32]"
                        : "text-[#b8432a]"
                    }`}
                  >
                    {password.length >= 8
                      ? "Strong length ready."
                      : `Use at least 8 characters (${password.length}/8).`}
                  </p>
                )}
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
                {submittingAuth
                  ? "Activating account..."
                  : "Activate Invited Account"}
              </button>
            </form>
          )}

          <div className="editorial-card space-y-4 rounded-2xl p-6 md:col-span-5">
            <h2 className="text-xl font-medium text-[#222e26]">Access Policy</h2>
            <ul className="space-y-3 text-sm leading-relaxed text-[#4a584b]">
              <li>
                <strong className="text-[#222e26]">Students:</strong> No account
                required. Browse verified faculty, default cabins, free slots,
                and timetables directly in{" "}
                <Link
                  href="/student"
                  className="font-medium text-[#173f32] underline underline-offset-2"
                >
                  Student Portal
                </Link>
                .
              </li>
              <li>
                <strong className="text-[#222e26]">Faculty / Teachers:</strong>{" "}
                Invite-only. Campus administration sends an official invite link
                to onboard verified instructors.
              </li>
              <li>
                <strong className="text-[#222e26]">Campus Staff:</strong> Sign
                in directly at{" "}
                <Link
                  href="/auth/login"
                  className="font-medium text-[#173f32] underline underline-offset-2"
                >
                  /auth/login
                </Link>
                .
              </li>
            </ul>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12">
          <div className="editorial-card rounded-2xl p-6 md:col-span-5">
            <h2 className="text-2xl font-medium text-[var(--ink-primary)]">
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
                  Name
                </dt>
                <dd className="mt-0.5 font-medium">
                  {me?.display_name ?? "CampusConnect User"}
                </dd>
              </div>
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
                  Account Role
                </dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {me?.roles && me.roles.length > 0 ? (
                    me.roles.map((role) => (
                      <span
                        key={role.id}
                        className="rounded-md border border-[var(--border-hairline)] bg-[#f8fafc] px-2 py-0.5 font-mono text-xs"
                      >
                        {role.role_key} @ {role.campus_slug}
                      </span>
                    ))
                  ) : (
                    <span className="rounded-md bg-[#a8d8c4]/60 px-2 py-0.5 font-mono text-xs text-[#181d26]">
                      Student
                    </span>
                  )}
                </dd>
              </div>
            </dl>

            <div className="mt-6 flex flex-wrap gap-2 border-t border-[var(--border-hairline)] pt-4">
              <Link
                href="/student"
                className="btn-press rounded-md bg-[var(--ink-primary)] px-3.5 py-2 text-xs font-medium text-white"
              >
                Open Student Portal
              </Link>
              {isApprovedTeacher && (
                <Link
                  href="/teacher/dashboard"
                  className="btn-press rounded-md border border-[var(--border-hairline)] bg-white px-3.5 py-2 text-xs font-medium"
                >
                  Open Teacher Portal
                </Link>
              )}
              {isAdmin && (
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
            {inviteValid && !isApprovedTeacher && !hasActivePending ? (
              <div className="editorial-card rounded-2xl p-6">
                <h2 className="text-2xl font-medium">
                  Complete Faculty Onboarding
                </h2>
                {!me?.email_verified && (
                  <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    Confirm your email address in your inbox before submitting
                    your invited onboarding form.
                  </p>
                )}

                <form
                  onSubmit={handleRegistrationSubmit}
                  className="mt-4 space-y-4"
                >
                  <div>
                    <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                      Campus
                    </label>
                    <select
                      required
                      disabled
                      value={campusId}
                      onChange={(e) => setCampusId(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm disabled:opacity-80"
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
                      Full Name (Public &amp; Sensitive)
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      value={initialFullName}
                      onChange={(e) => setInitialFullName(e.target.value)}
                      placeholder="e.g., Dr. Asha Rao"
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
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
                      className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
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
                      : "Submit Invited Onboarding"}
                  </button>
                </form>
              </div>
            ) : (
              <div className="editorial-card rounded-2xl p-6">
                <h2 className="text-xl font-medium text-[#181d26]">
                  Explore CampusConnect
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#41454d]">
                  You are signed in. Browse approved faculty, check published
                  free slots, or inspect weekly timetables with building and
                  room numbers. Faculty access is granted exclusively by Campus
                  Admin via invite link.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link
                    href="/directory"
                    className="btn-press rounded-md border border-[#dddddd] bg-white px-3.5 py-2 text-xs font-medium text-[#181d26] hover:bg-[#f8fafc]"
                  >
                    Faculty Directory
                  </Link>
                  <Link
                    href="/free-slots"
                    className="btn-press rounded-md border border-[#dddddd] bg-white px-3.5 py-2 text-xs font-medium text-[#181d26] hover:bg-[#f8fafc]"
                  >
                    Free Slots
                  </Link>
                  <Link
                    href="/timetables"
                    className="btn-press rounded-md border border-[#dddddd] bg-white px-3.5 py-2 text-xs font-medium text-[#181d26] hover:bg-[#f8fafc]"
                  >
                    Timetables Hub
                  </Link>
                </div>
              </div>
            )}

            {hasInviteParam && applications.length > 0 && (
              <div className="editorial-card rounded-2xl p-6">
                <h2 className="text-xl font-medium">Onboarding History</h2>
                <ul className="mt-4 space-y-3">
                  {applications.map((app) => (
                    <li
                      key={app.id}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[#f8fafc] p-4"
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
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

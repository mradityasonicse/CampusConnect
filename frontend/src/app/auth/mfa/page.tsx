"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  KeyRound,
  Mail,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { getSupabaseBrowserClient } from "@/lib/supabase";

interface TotpFactor {
  id: string;
  friendly_name?: string;
  factor_type: string;
  status: string;
}

export default function MfaSecurityPage() {
  const router = useRouter();
  const { configured, accessToken, userEmail, me, refreshMe } = useAuth();
  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [aal, setAal] = useState<string>("aal1");
  const [emailOtpCode, setEmailOtpCode] = useState("");
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [enrolling, setEnrolling] = useState<{
    id: string;
    qrCode: string;
    secret: string;
  } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const t = window.setTimeout(() => setOtpCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [otpCooldown]);

  const sendEmailOtp = async () => {
    const supabase = getSupabaseBrowserClient();
    const targetEmail = (userEmail || "").trim();
    if (!supabase || !targetEmail || otpCooldown > 0) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        email: targetEmail,
        options: { shouldCreateUser: false },
      });
      if (otpErr) {
        setError(
          otpErr.status === 429
            ? "Too many OTP requests. Please wait 60 seconds and try again."
            : otpErr.message
        );
        return;
      }
      setEmailOtpSent(true);
      setOtpCooldown(60);
      setNotice(`6-digit OTP sent to ${userEmail}. Check your inbox (and spam folder).`);
    } finally {
      setBusy(false);
    }
  };

  const verifyEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !userEmail || emailOtpCode.trim().length !== 6) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const { error: vErr } = await supabase.auth.verifyOtp({
        email: userEmail,
        token: emailOtpCode.trim(),
        type: "email",
      });
      if (vErr) {
        setError(vErr.message);
        return;
      }
      setEmailOtpCode("");
      setNotice("Email OTP verified! Redirecting to your portal...");
      await refreshMe();
      router.replace(portalPath);
    } finally {
      setBusy(false);
    }
  };

  const isPrivileged = Boolean(
    me?.is_owner || me?.roles.some((r) => r.role_key === "campus_admin")
  );
  const portalPath = me?.is_owner
    ? "/owner"
    : me?.roles.some((r) => r.role_key === "campus_admin")
      ? "/admin/dashboard"
      : me?.teacher_profile_id
        ? "/teacher/dashboard"
        : "/student";
  const isSessionVerified = isPrivileged
    ? aal === "aal2" || Boolean(me?.mfa_verified)
    : aal === "aal2" || Boolean(me?.mfa_verified || me?.email_otp_verified);

  const loadFactors = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !accessToken) return;
    const [{ data: factorData, error: fErr }, { data: aalData }] =
      await Promise.all([
        supabase.auth.mfa.listFactors(),
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      ]);
    if (fErr) {
      setError(fErr.message);
      return;
    }
    setFactors((factorData?.totp ?? []) as TotpFactor[]);
    setAal(aalData?.currentLevel ?? "aal1");
  }, [accessToken]);

  useEffect(() => {
    void loadFactors();
  }, [loadFactors]);

  const startEnroll = async () => {
    setError(null);
    setNotice(null);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    try {
      const { data, error: enrollErr } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "CampusConnect Authenticator",
      });
      if (enrollErr) {
        setError(enrollErr.message);
        return;
      }
      setEnrolling({
        id: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
      });
    } finally {
      setBusy(false);
    }
  };

  const verifyEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrolling || code.trim().length !== 6) return;
    setError(null);
    setNotice(null);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    try {
      const { data: challenge, error: cErr } =
        await supabase.auth.mfa.challenge({ factorId: enrolling.id });
      if (cErr) {
        setError(cErr.message);
        return;
      }
      const { error: vErr } = await supabase.auth.mfa.verify({
        factorId: enrolling.id,
        challengeId: challenge.id,
        code: code.trim(),
      });
      if (vErr) {
        setError(vErr.message);
        return;
      }
      setEnrolling(null);
      setCode("");
      setNotice("Two-factor authentication verified. Redirecting to your portal...");
      await loadFactors();
      await refreshMe();
      router.replace(portalPath);
    } finally {
      setBusy(false);
    }
  };

  const removeFactor = async (factorId: string) => {
    setError(null);
    setNotice(null);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    try {
      const { error: uErr } = await supabase.auth.mfa.unenroll({ factorId });
      if (uErr) {
        setError(uErr.message);
        return;
      }
      setNotice("Authenticator factor removed.");
      await loadFactors();
      await refreshMe();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <Link
        href={
          me?.is_owner
            ? "/owner"
            : me?.roles.some((r) => r.role_key === "campus_admin")
              ? "/admin/dashboard"
              : me?.teacher_profile_id
                ? "/teacher/profile"
                : "/auth/login"
        }
        className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3.5 py-1.5 text-xs font-medium text-slate-900 shadow-sm hover:bg-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Portal
      </Link>

      <div className="editorial-card mt-6 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/80 pb-5">
          <div>
            <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-700">
              <KeyRound className="h-3.5 w-3.5" />
              Two-Factor Authentication (Authenticator App)
            </p>
            <h1 className="mt-2 font-serif text-4xl text-slate-900">
              Security &amp; MFA Setup
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Add a 6-digit authenticator app (Google Authenticator, Microsoft
              Authenticator, Authy) for Owner, Admin, and Teacher accounts.
            </p>
          </div>
          <Image
            src="/rungta-logo.jpg"
            alt="Rungta International Skills University"
            width={116}
            height={40}
            className="h-8 w-auto object-contain"
          />
        </div>

        {/* Assurance Level Banner */}
        <div
          className={`mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-xs ${
            isSessionVerified
              ? "border-emerald-300 bg-emerald-50/90 text-emerald-950"
              : "border-amber-300 bg-amber-50/90 text-amber-950"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {isSessionVerified ? (
              <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-700" />
            ) : (
              <ShieldAlert className="h-5 w-5 shrink-0 text-amber-700" />
            )}
            <div>
              <p className="font-semibold">
                Security Status:{" "}
                {isSessionVerified
                  ? aal === "aal2" || me?.mfa_verified
                    ? "Authenticator Verified (AAL2)"
                    : "Email OTP Verified"
                  : isPrivileged
                    ? "Authenticator App (TOTP) Required"
                    : "Two-Factor Verification Required"}
              </p>
              <p className="text-[11px] opacity-85">
                {isSessionVerified
                  ? "Your current session meets the security requirement for your portal."
                  : isPrivileged
                    ? "Owner and Campus Admin accounts must enroll and verify an Authenticator App (TOTP / AAL2). Email OTP alone cannot unlock privileged APIs."
                    : "Verify with an Authenticator App or a 6-digit Email OTP to access the Teacher Portal."}
              </p>
            </div>
          </div>
        </div>

        {/* Email OTP (Teacher accounts only — never bypasses Owner/Admin AAL2) */}
        {accessToken && userEmail && !isPrivileged && (
          <div className="mt-5 rounded-xl border border-[#b6c8ab] bg-[#f4f7f1] p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#173f32]">
              <Mail className="h-4 w-4" />
              Email OTP Verification (Teacher Portal)
            </div>
            <p className="mt-1 text-xs text-[#4a584b]">
              We&apos;ll send a 6-digit one-time code to{" "}
              <strong className="text-[#173f32]">{userEmail}</strong>.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy || otpCooldown > 0}
                onClick={sendEmailOtp}
                className="btn-press rounded-lg bg-[#173f32] px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
              >
                {otpCooldown > 0
                  ? `Resend OTP in ${otpCooldown}s`
                  : emailOtpSent
                    ? "Resend 6-Digit Email OTP"
                    : "Send 6-Digit Email OTP"}
              </button>
            </div>
            <form onSubmit={verifyEmailOtp} className="mt-4 flex flex-wrap items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="123456"
                value={emailOtpCode}
                onChange={(e) =>
                  setEmailOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                className="w-44 rounded-lg border border-[#b6c8ab] bg-white px-3 py-2 text-center font-mono text-lg tracking-[0.28em]"
              />
              <button
                type="submit"
                disabled={busy || emailOtpCode.length !== 6}
                className="btn-press sv-btn-primary px-5 py-2 text-xs font-medium disabled:opacity-50"
              >
                {busy ? "Verifying..." : "Verify Email OTP"}
              </button>
            </form>
          </div>
        )}

        {!configured && (
          <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
            Security settings are temporarily unavailable. Please contact your
            campus administrator.
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-red-300 bg-red-50 p-3.5 text-xs text-red-900">
            {error}
          </div>
        )}
        {notice && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-xs text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice}
          </div>
        )}

        {/* Active factors */}
        {factors.length > 0 && !enrolling && (
          <div className="mt-6 space-y-3">
            <h2 className="font-mono text-xs uppercase tracking-wider text-slate-500">
              Enrolled Authenticator Factors
            </h2>
            {factors.map((f) => (
              <div
                key={f.id}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white/85 px-4 py-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    {f.friendly_name || "TOTP Authenticator"}
                  </p>
                  <p className="font-mono text-[10px] uppercase text-slate-500">
                    {f.status}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void removeFactor(f.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Enrollment Step */}
        {!enrolling && accessToken && (
          <div className="mt-6">
            <button
              type="button"
              disabled={busy}
              onClick={() => void startEnroll()}
              className="btn-press sv-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {busy ? "Generating QR code..." : "Add TOTP Authenticator (MFA)"}
            </button>
          </div>
        )}

        {!accessToken && (
          <div className="mt-6">
            <Link
              href="/auth/login"
              className="btn-press sv-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium"
            >
              Sign in first to enroll MFA
            </Link>
          </div>
        )}

        {enrolling && (
          <form
            onSubmit={verifyEnroll}
            className="mt-6 space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-5"
          >
            <h2 className="font-serif text-2xl text-slate-900">
              Scan QR Code in Your Authenticator App
            </h2>
            {enrolling.qrCode ? (
              <div className="w-fit rounded-xl bg-white p-3 shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={enrolling.qrCode}
                  alt="TOTP MFA QR Code"
                  className="h-44 w-44"
                />
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-xs text-slate-600">
                QR code preview unavailable — enter the manual secret key below
                into your authenticator app and verify with the 6-digit code.
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono text-slate-500">Manual secret:</span>
              <code className="rounded bg-white px-2 py-1 font-mono font-semibold text-slate-900">
                {enrolling.secret}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(enrolling.secret);
                  setNotice("Secret key copied to clipboard.");
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 font-medium text-slate-700"
              >
                <Copy className="h-3 w-3" />
                Copy
              </button>
            </div>
            <div>
              <label
                htmlFor="mfa-code"
                className="block font-mono text-[11px] uppercase text-slate-500"
              >
                Enter 6-digit verification code
              </label>
              <input
                id="mfa-code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="mt-1 w-48 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-lg tracking-[0.25em]"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy || code.length !== 6}
                className="btn-press sv-btn-primary px-5 py-2 text-xs font-medium disabled:opacity-50"
              >
                {busy ? "Verifying..." : "Verify & Enable MFA"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEnrolling(null);
                  setCode("");
                }}
                className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Quick Setup Checklist */}
        <div className="mt-8 rounded-xl border border-white/85 bg-white/75 p-5 text-xs text-slate-700">
          <h2 className="font-semibold text-slate-900">
            How to Protect Your Account
          </h2>
          <ol className="mt-2 list-decimal space-y-1.5 pl-4">
            <li>
              Sign in and click <strong>Add Authenticator App</strong> above.
            </li>
            <li>
              Scan the QR code using Google Authenticator, Microsoft
              Authenticator, or Authy.
            </li>
            <li>
              Enter the 6-digit code whenever prompted during sign-in.
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
}

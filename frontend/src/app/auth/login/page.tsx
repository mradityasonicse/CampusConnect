"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  RefreshCw,
} from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { getSupabaseBrowserClient } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const {
    configured,
    accessToken,
    me,
    authError,
    refreshMe,
  } = useAuth();

  const [view, setView] = useState<
    "signin" | "forgot" | "recovery" | "mfa" | "email_otp"
  >("signin");
  const [mfaFactorId, setMfaFactorId] = useState<string>("");
  const [mfaCode, setMfaCode] = useState<string>("");
  const [otpCooldown, setOtpCooldown] = useState<number>(0);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (otpCooldown <= 0) return;
    const t = window.setTimeout(() => setOtpCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [otpCooldown]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setView("recovery");
      }
    });
    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (accessToken && me && view === "signin") {
      const isPrivileged = Boolean(
        me.is_owner || me.roles.some((r) => r.role_key === "campus_admin")
      );
      if (isPrivileged && !me.mfa_verified) {
        router.replace("/auth/mfa?required=1");
        return;
      }
      if (me.teacher_profile_id && !me.mfa_verified && !me.email_otp_verified) {
        router.replace("/auth/mfa?required=1");
        return;
      }
      if (me.is_owner) {
        router.replace("/owner");
      } else if (me.roles.some((r) => r.role_key === "campus_admin")) {
        router.replace("/admin/dashboard");
      } else if (me.teacher_profile_id) {
        router.replace("/teacher/dashboard");
      } else {
        router.replace("/student");
      }
    }
  }, [accessToken, me, view, router]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInErr) {
        setError(signInErr.message);
      } else {
        // Enforce 2FA for every authenticated account (TOTP if enrolled, else Email OTP)
        const { data: aalData } =
          await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aalData?.currentLevel === "aal2") {
          await refreshMe();
          return;
        }
        if (aalData?.nextLevel === "aal2") {
          const { data: factorData } = await supabase.auth.mfa.listFactors();
          const verifiedTotp = factorData?.totp?.find(
            (f) => f.status === "verified"
          );
          if (verifiedTotp) {
            setMfaFactorId(verifiedTotp.id);
            setView("mfa");
            return;
          }
        }
        const trimmedEmail = email.trim();
        const { error: otpErr } = await supabase.auth.signInWithOtp({
          email: trimmedEmail,
          options: { shouldCreateUser: false },
        });
        setMfaCode("");
        setView("email_otp");
        if (otpErr) {
          setError(
            otpErr.status === 429
              ? "Too many OTP requests right now. Please wait 60 seconds and click Resend OTP."
              : otpErr.message
          );
        } else {
          setOtpCooldown(60);
          setNotice(`6-digit OTP sent to ${trimmedEmail}. Check your inbox (and spam folder).`);
        }
        return;
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const redirectTo =
        typeof window !== "undefined"
          ? `${window.location.origin}/auth/login`
          : undefined;
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo }
      );
      if (resetErr) {
        setError(resetErr.message);
      } else {
        setNotice(
          "Password reset instructions sent. Check your inbox and open the recovery link."
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updateErr) {
        setError(updateErr.message);
      } else {
        setNotice("Your password has been updated.");
        setNewPassword("");
        setView("signin");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleMfaVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !mfaFactorId) return;
    setBusy(true);
    setError(null);
    try {
      const { data: challenge, error: cErr } = await supabase.auth.mfa.challenge(
        { factorId: mfaFactorId }
      );
      if (cErr) {
        setError(cErr.message);
        return;
      }
      const { error: vErr } = await supabase.auth.mfa.verify({
        factorId: mfaFactorId,
        challengeId: challenge.id,
        code: mfaCode.trim(),
      });
      if (vErr) {
        setError(vErr.message);
        return;
      }
      await refreshMe();
      setView("signin");
    } finally {
      setBusy(false);
    }
  };

  const handleResendEmailOtp = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || otpCooldown > 0) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const trimmedEmail = email.trim();
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        email: trimmedEmail,
        options: { shouldCreateUser: false },
      });
      if (otpErr) {
        setError(
          otpErr.status === 429
            ? "Rate limit reached. Wait 60 seconds before requesting another OTP."
            : otpErr.message
        );
      } else {
        setOtpCooldown(60);
        setNotice(`New 6-digit OTP sent to ${trimmedEmail}.`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEmailOtpVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase || mfaCode.trim().length !== 6) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error: vErr } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: mfaCode.trim(),
        type: "email",
      });
      if (vErr) {
        setError(vErr.message);
        return;
      }
      await refreshMe();
      setMfaCode("");
      setView("signin");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-12 sm:px-6">
      <div className="mb-4 inline-flex items-center gap-2.5 rounded-2xl bg-white/88 px-3.5 py-2 shadow-sm">
        <Image
          src="/rungta-logo.jpg"
          alt="Rungta International Skills University"
          width={126}
          height={44}
          className="h-8 w-auto object-contain"
        />
      </div>
      <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#222e26]">
        CampusConnect Staff &amp; Governance Login
      </p>
      <h1 className="mt-2 font-serif text-5xl text-[#173f32]">
        {view === "signin" && "Sign in to your portal"}
        {view === "email_otp" && "Verify Email OTP"}
        {view === "mfa" && "Enter 6-digit MFA code"}
        {view === "forgot" && "Reset your password"}
        {view === "recovery" && "Set a new password"}
      </h1>
      <p className="mt-2 text-xs text-[#4a584b]">
        Students do <strong>not</strong> need to log in —{" "}
        <Link href="/student" className="font-semibold text-[#222e26] underline">
          open the Student Portal directly &rarr;
        </Link>
      </p>

      {!configured && (
        <div className="mt-6 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Sign-in is temporarily unavailable. Please contact your campus
            administrator for assistance.
          </p>
        </div>
      )}

      {authError && (
        <div className="mt-6 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900">
          Session status: {authError}
        </div>
      )}

      <div className="editorial-card mt-6 rounded-2xl p-6 sm:p-8">
        {view === "signin" && (
          <form onSubmit={handleSignIn} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]"
              >
                Email Address
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@campus.edu"
                className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3.5 py-2.5 text-sm focus:border-[var(--accent-cobalt)] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] py-2.5 pl-3.5 pr-11 text-sm focus:border-[var(--accent-cobalt)] focus:bg-white focus:outline-none"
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
              {password.length > 0 && password.length < 8 && (
                <p
                  role="status"
                  aria-live="polite"
                  className="mt-1 text-[11px] text-[#b8432a]"
                >
                  Password must be at least 8 characters ({password.length}/8).
                </p>
              )}
            </div>

            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
                {error}
              </p>
            )}
            {notice && (
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                {notice}
              </p>
            )}

            <button
              type="submit"
              disabled={!configured || busy}
              className="btn-press inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--ink-primary)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#232936] disabled:opacity-50"
            >
              <KeyRound className="h-4 w-4" />
              {busy ? "Signing in..." : "Sign In"}
            </button>

            <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-4 text-xs">
              <button
                type="button"
                onClick={() => {
                  setView("forgot");
                  setError(null);
                  setNotice(null);
                }}
                className="font-medium text-[#173f32] hover:underline"
              >
                Forgot password?
              </button>
              <Link
                href="/student"
                className="font-medium text-[#4a584b] hover:text-[#173f32] hover:underline"
              >
                Student Portal &rarr;
              </Link>
            </div>
            <p className="rounded-lg border border-[#c8d2bd] bg-[#edf1e6] px-3 py-2 text-[11px] leading-relaxed text-[#4a584b]">
              Faculty and administrator accounts are issued by campus
              administration via private invitation.
            </p>
          </form>
        )}

        {view === "email_otp" && (
          <form onSubmit={handleEmailOtpVerify} className="space-y-4">
            <p className="text-xs text-[#4a584b]">
              Enter the 6-digit verification code sent to{" "}
              <strong className="text-[#173f32]">{email.trim()}</strong> to
              complete two-factor sign-in.
            </p>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              autoFocus
              placeholder="123456"
              value={mfaCode}
              onChange={(e) =>
                setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              className="w-full rounded-lg border border-[#b6c8ab] bg-white px-4 py-3 text-center font-mono text-2xl tracking-[0.35em]"
            />
            {notice && (
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                {notice}
              </p>
            )}
            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy || mfaCode.length !== 6}
              className="btn-press sv-btn-primary w-full py-2.5 text-sm font-medium disabled:opacity-50"
            >
              {busy ? "Verifying OTP..." : "Verify Email OTP & Continue"}
            </button>
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                disabled={busy || otpCooldown > 0}
                onClick={handleResendEmailOtp}
                className="font-medium text-[#173f32] hover:underline disabled:opacity-50"
              >
                {otpCooldown > 0
                  ? `Resend OTP in ${otpCooldown}s`
                  : "Resend Email OTP"}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const supabase = getSupabaseBrowserClient();
                  if (supabase) await supabase.auth.signOut();
                  setView("signin");
                  setMfaCode("");
                  setError(null);
                  setNotice(null);
                }}
                className="text-[var(--ink-secondary)] hover:underline"
              >
                Cancel / Sign Out
              </button>
            </div>
          </form>
        )}

        {view === "mfa" && (
          <form onSubmit={handleMfaVerify} className="space-y-4">
            <p className="text-xs text-[#4a584b]">
              Open your authenticator app and enter the 6-digit verification
              code to complete two-factor sign-in.
            </p>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              placeholder="123456"
              value={mfaCode}
              onChange={(e) =>
                setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              className="w-full rounded-lg border border-[#b6c8ab] bg-white px-4 py-3 text-center font-mono text-2xl tracking-[0.35em]"
            />
            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy || mfaCode.length !== 6}
              className="btn-press sv-btn-primary w-full py-2.5 text-sm font-medium disabled:opacity-50"
            >
              {busy ? "Verifying MFA..." : "Verify & Continue"}
            </button>
          </form>
        )}

        {view === "forgot" && (
          <form onSubmit={handlePasswordResetRequest} className="space-y-4">
            <div>
              <label
                htmlFor="forgot-email"
                className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]"
              >
                Account Email
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@campus.edu"
                className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3.5 py-2.5 text-sm"
              />
            </div>

            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
                {error}
              </p>
            )}
            {notice && (
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                {notice}
              </p>
            )}

            <button
              type="submit"
              disabled={!configured || busy}
              className="btn-press inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--ink-primary)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            >
              <Mail className="h-4 w-4" />
              {busy ? "Sending link..." : "Send Password Reset Email"}
            </button>

            <button
              type="button"
              onClick={() => {
                setView("signin");
                setError(null);
              }}
              className="text-xs font-medium text-[var(--ink-secondary)] hover:underline"
            >
              &larr; Back to Sign In
            </button>
          </form>
        )}

        {view === "recovery" && (
          <form onSubmit={handlePasswordUpdate} className="space-y-4">
            <div>
              <label
                htmlFor="recovery-password"
                className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]"
              >
                New Password (min 8 chars)
              </label>
              <input
                id="recovery-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3.5 py-2.5 text-sm"
              />
            </div>

            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="btn-press inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--ink-primary)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            >
              <RefreshCw className="h-4 w-4" />
              {busy ? "Updating..." : "Update Password"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

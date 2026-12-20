"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, KeyRound, Mail, RefreshCw } from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { getSupabaseBrowserClient } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const { configured, accessToken, me, authError, refreshMe } = useAuth();

  const [view, setView] = useState<"signin" | "forgot" | "recovery">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
      if (me.roles.some((r) => r.role_key === "campus_admin")) {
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
        await refreshMe();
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

  return (
    <div className="mx-auto max-w-xl px-4 py-12 sm:px-6">
      <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--accent-cobalt)]">
        CampusConnect Authentication
      </p>
      <h1 className="mt-2 font-serif text-4xl text-[var(--ink-primary)]">
        {view === "signin" && "Sign in to your portal"}
        {view === "forgot" && "Reset your password"}
        {view === "recovery" && "Set a new password"}
      </h1>

      {!configured && (
        <div className="mt-6 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Supabase Auth is not configured yet. Add{" "}
            <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in{" "}
            <code>frontend/.env.local</code>.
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
              <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                Institutional Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="faculty@campus.edu"
                className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3.5 py-2.5 text-sm focus:border-[var(--accent-cobalt)] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3.5 py-2.5 text-sm focus:border-[var(--accent-cobalt)] focus:bg-white focus:outline-none"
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
                className="font-medium text-[var(--accent-cobalt)] hover:underline"
              >
                Forgot password?
              </button>
              <Link
                href="/auth/register"
                className="font-medium text-[var(--ink-primary)] hover:underline"
              >
                Create student account &rarr;
              </Link>
            </div>
            <p className="rounded-lg border border-[#dddddd] bg-[#f8fafc] px-3 py-2 text-[11px] leading-relaxed text-[#41454d]">
              Faculty &amp; Admin accounts have no public sign-up. Access is
              granted directly by Campus Admin via an official invite link.
            </p>
          </form>
        )}

        {view === "forgot" && (
          <form onSubmit={handlePasswordResetRequest} className="space-y-4">
            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                Account Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="faculty@campus.edu"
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
              <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                New Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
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

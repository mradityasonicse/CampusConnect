"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Eye,
  EyeOff,
  FlaskConical,
  GraduationCap,
  KeyRound,
  Mail,
  RefreshCw,
  ShieldCheck,
  UserCheck,
} from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { getSupabaseBrowserClient } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const {
    configured,
    previewMode,
    enablePreviewMode,
    disablePreviewMode,
    accessToken,
    me,
    authError,
    refreshMe,
  } = useAuth();

  const [view, setView] = useState<"signin" | "forgot" | "recovery">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
      if (previewMode) disablePreviewMode();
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
      <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#2f6b53]">
        CampusConnect Authentication
      </p>
      <h1 className="mt-2 font-serif text-5xl text-[#123527]">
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

      {/* Dedicated Interactive Demo Portals Launcher (isolated in browser) */}
      <div className="editorial-card mt-6 rounded-2xl border-[#173f32]/20 bg-[#f4f6ee] p-6">
        <div className="flex items-center gap-2 text-[#123527]">
          <FlaskConical className="h-4 w-4 shrink-0 text-[#2f6b53]" />
          <h2 className="font-serif text-2xl">
            Try Interactive Demo Portals
          </h2>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-[#35463c]">
          Fictional sample data only. Each role opens its own separate portal in
          your browser without touching the real database.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => {
              enablePreviewMode("admin");
              window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
              router.push("/admin/dashboard");
            }}
            className="btn-press flex flex-col items-start gap-1 rounded-xl bg-[#173f32] px-4 py-3 text-left text-[#faf8f1] hover:bg-[#0f2018]"
          >
            <span className="inline-flex items-center gap-1.5 text-sm font-medium">
              <ShieldCheck className="h-4 w-4 text-[#d0df83]" />
              Demo Admin
            </span>
            <span className="text-[11px] text-[#e4ebdf]">/admin/dashboard</span>
          </button>
          <button
            type="button"
            onClick={() => {
              enablePreviewMode("teacher");
              window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
              router.push("/teacher/dashboard");
            }}
            className="btn-press flex flex-col items-start gap-1 rounded-xl bg-[#b8432a] px-4 py-3 text-left text-[#fffdf8] hover:bg-[#963520]"
          >
            <span className="inline-flex items-center gap-1.5 text-sm font-medium">
              <UserCheck className="h-4 w-4 text-[#fcab79]" />
              Demo Teacher
            </span>
            <span className="text-[11px] text-white/85">/teacher/dashboard</span>
          </button>
          <button
            type="button"
            onClick={() => {
              enablePreviewMode("student");
              window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
              router.push("/student");
            }}
            className="btn-press flex flex-col items-start gap-1 rounded-xl bg-[#d0df83] px-4 py-3 text-left text-[#123527] hover:bg-[#c2d46e]"
          >
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
              <GraduationCap className="h-4 w-4 text-[#173f32]" />
              Demo Student
            </span>
            <span className="text-[11px] text-[#35463c]">/student</span>
          </button>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  FlaskConical,
  KeyRound,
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
  const { configured, previewMode, accessToken, me, refreshMe } = useAuth();
  const [factors, setFactors] = useState<TotpFactor[]>([]);
  const [aal, setAal] = useState<string>("aal1");
  const [enrolling, setEnrolling] = useState<{
    id: string;
    qrCode: string;
    secret: string;
  } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [demoMfaOn, setDemoMfaOn] = useState(true);

  const loadFactors = useCallback(async () => {
    if (previewMode) {
      setAal(demoMfaOn ? "aal2" : "aal1");
      return;
    }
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
  }, [previewMode, demoMfaOn, accessToken]);

  useEffect(() => {
    void loadFactors();
  }, [loadFactors]);

  const startEnroll = async () => {
    setError(null);
    setNotice(null);
    if (previewMode) {
      setEnrolling({
        id: "demo-totp-factor",
        qrCode: "",
        secret: "JBSWY3DPEHPK3PXP-DEMO",
      });
      return;
    }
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
    if (previewMode) {
      setDemoMfaOn(true);
      setEnrolling(null);
      setCode("");
      setAal("aal2");
      setNotice("Demo MFA enabled and session upgraded to AAL2.");
      return;
    }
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
      setNotice("TOTP MFA verified! Your session is now AAL2 protected.");
      await loadFactors();
      await refreshMe();
    } finally {
      setBusy(false);
    }
  };

  const removeFactor = async (factorId: string) => {
    setError(null);
    setNotice(null);
    if (previewMode) {
      setDemoMfaOn(false);
      setAal("aal1");
      setNotice("Demo MFA disabled (simulated AAL1).");
      return;
    }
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
        className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3.5 py-1.5 text-xs font-medium text-[#0f2920] shadow-sm hover:bg-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Portal
      </Link>

      <div className="editorial-card mt-6 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#14523e]/12 pb-5">
          <div>
            <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#4338ca]">
              <KeyRound className="h-3.5 w-3.5" />
              Multi-Factor Authentication (TOTP / AAL2)
            </p>
            <h1 className="mt-2 font-serif text-4xl text-[#0f2920]">
              Security &amp; MFA Setup
            </h1>
            <p className="mt-1 text-sm text-[#2c433a]">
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
            aal === "aal2"
              ? "border-emerald-300 bg-emerald-50/90 text-emerald-950"
              : "border-amber-300 bg-amber-50/90 text-amber-950"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {aal === "aal2" ? (
              <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-700" />
            ) : (
              <ShieldAlert className="h-5 w-5 shrink-0 text-amber-700" />
            )}
            <div>
              <p className="font-semibold">
                Current Session Level: {aal.toUpperCase()}{" "}
                {aal === "aal2" ? "(MFA Verified)" : "(Password Only)"}
              </p>
              <p className="text-[11px] opacity-85">
                {previewMode
                  ? "Demo simulation active — changes stay in your browser."
                  : "Enforced on backend when REQUIRE_PRIVILEGED_MFA=true."}
              </p>
            </div>
          </div>
          {previewMode && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
              <FlaskConical className="h-3 w-3" />
              DEMO
            </span>
          )}
        </div>

        {!configured && !previewMode && (
          <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
            Live Supabase Auth is not configured yet in{" "}
            <code>frontend/.env.local</code>. Add{" "}
            <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to enroll a real
            authenticator app.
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
        {(factors.length > 0 || (previewMode && demoMfaOn)) && !enrolling && (
          <div className="mt-6 space-y-3">
            <h2 className="font-mono text-xs uppercase tracking-wider text-[#4b6158]">
              Enrolled Authenticator Factors
            </h2>
            {previewMode ? (
              <div className="flex items-center justify-between rounded-xl border border-[#14523e]/15 bg-white/85 px-4 py-3 text-xs">
                <div>
                  <p className="font-semibold text-[#0f2920]">
                    CampusConnect Authenticator (Demo TOTP)
                  </p>
                  <p className="font-mono text-[10px] text-emerald-700">
                    Verified · AAL2 Active
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void removeFactor("demo")}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              </div>
            ) : (
              factors.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between rounded-xl border border-[#14523e]/15 bg-white/85 px-4 py-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#0f2920]">
                      {f.friendly_name || "TOTP Authenticator"}
                    </p>
                    <p className="font-mono text-[10px] uppercase text-[#4b6158]">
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
              ))
            )}
          </div>
        )}

        {/* Enrollment Step */}
        {!enrolling && (previewMode ? !demoMfaOn : accessToken) && (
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

        {!accessToken && !previewMode && (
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
            className="mt-6 space-y-4 rounded-2xl border border-[#4338ca]/20 bg-indigo-50/75 p-5"
          >
            <h2 className="font-serif text-2xl text-[#1e1b4b]">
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
              <div className="rounded-xl border border-dashed border-[#4338ca]/40 bg-white p-4 text-xs text-[#2c433a]">
                Demo Mode QR placeholder — use secret key below or enter any
                6-digit code (e.g. <code>123456</code>) to test verification.
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono text-[#4b6158]">Manual secret:</span>
              <code className="rounded bg-white px-2 py-1 font-mono font-semibold text-[#0f2920]">
                {enrolling.secret}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(enrolling.secret);
                  setNotice("Secret key copied to clipboard.");
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#4338ca]/25 bg-white px-2 py-1 font-medium text-[#4338ca]"
              >
                <Copy className="h-3 w-3" />
                Copy
              </button>
            </div>
            <div>
              <label
                htmlFor="mfa-code"
                className="block font-mono text-[11px] uppercase text-[#4b6158]"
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
                className="mt-1 w-48 rounded-lg border border-[#4338ca]/30 bg-white px-3 py-2 font-mono text-lg tracking-[0.25em]"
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
                className="rounded-full border border-[#14523e]/20 bg-white px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Quick Setup Checklist */}
        <div className="mt-8 rounded-xl border border-white/85 bg-white/75 p-5 text-xs text-[#22372f]">
          <h2 className="font-semibold text-[#0f2920]">
            Production MFA Activation Checklist
          </h2>
          <ol className="mt-2 list-decimal space-y-1.5 pl-4">
            <li>
              Open <strong>Supabase Dashboard &rarr; Authentication &rarr; MFA</strong>{" "}
              and enable <strong>TOTP (Authenticator App)</strong>.
            </li>
            <li>
              Set <code>REQUIRE_PRIVILEGED_MFA=true</code> in{" "}
              <code>backend/.env</code> (enforced on Owner &amp; Admin routes).
            </li>
            <li>
              Every Owner and Admin signs in, visits <code>/auth/mfa</code>, and
              verifies their authenticator app to unlock <strong>AAL2</strong>.
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
}

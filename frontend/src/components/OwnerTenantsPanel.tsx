"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, Plus, RefreshCw } from "lucide-react";

import { api, ApiClientError } from "@/lib/api";
import type {
  OwnerCampusTenant,
  PlanTier,
  SubscriptionStatus,
} from "@/lib/types";

const PLAN_PRESETS: Record<PlanTier, { teachers: number; admins: number }> = {
  free: { teachers: 50, admins: 2 },
  starter: { teachers: 150, admins: 5 },
  growth: { teachers: 500, admins: 15 },
  enterprise: { teachers: 2500, admins: 50 },
};

export function OwnerTenantsPanel({ accessToken }: { accessToken: string }) {
  const [tenants, setTenants] = useState<OwnerCampusTenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [planTier, setPlanTier] = useState<PlanTier>("starter");
  const [brandColor, setBrandColor] = useState("#173f32");
  const [billingEmail, setBillingEmail] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.listOwnerCampuses(accessToken);
      setTenants(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Unable to load campuses."
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !slug.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const preset = PLAN_PRESETS[planTier];
      await api.createOwnerCampus(accessToken, {
        name: name.trim(),
        slug: slug.trim().toLowerCase(),
        timezone: "Asia/Kolkata",
        plan_tier: planTier,
        subscription_status: "trialing",
        max_teachers: preset.teachers,
        max_admins: preset.admins,
        trial_days: 30,
        brand_color: brandColor,
        billing_contact_email: billingEmail.trim() || null,
      });
      setName("");
      setSlug("");
      setBillingEmail("");
      setNotice("New college tenant onboarded with a 30-day trial.");
      await load();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Unable to create campus."
      );
    } finally {
      setBusy(false);
    }
  };

  const patchTenant = async (
    campusId: string,
    patch: {
      is_active?: boolean;
      plan_tier?: PlanTier;
      subscription_status?: SubscriptionStatus;
      max_teachers?: number;
      max_admins?: number;
    }
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api.updateOwnerCampus(accessToken, campusId, patch);
      setNotice("Campus tenant configuration updated.");
      await load();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Unable to update campus."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          {notice}
        </div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-serif text-2xl text-slate-900">
              <Building2 className="h-5 w-5 text-[#173f32]" />
              Onboard New College Tenant
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Create isolated SaaS campuses directly from the UI with zero manual SQL.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        <form
          onSubmit={handleCreate}
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6"
        >
          <input
            type="text"
            required
            placeholder="College name"
            value={name}
            onChange={(e) => {
              const val = e.target.value;
              setName(val);
              if (!slug) {
                setSlug(
                  val
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, "-")
                    .replace(/^-|-$/g, "")
                    .slice(0, 64)
                );
              }
            }}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs lg:col-span-2"
          />
          <input
            type="text"
            required
            placeholder="slug (e.g. nit-raipur)"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs"
          />
          <select
            value={planTier}
            onChange={(e) => setPlanTier(e.target.value as PlanTier)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
          >
            <option value="free">Free (50 faculty)</option>
            <option value="starter">Starter (150 faculty)</option>
            <option value="growth">Growth (500 faculty)</option>
            <option value="enterprise">Enterprise (2500 faculty)</option>
          </select>
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5">
            <input
              type="color"
              value={brandColor}
              onChange={(e) => setBrandColor(e.target.value)}
              className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
              aria-label="Brand color"
            />
            <span className="font-mono text-[11px] text-slate-600">{brandColor}</span>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="btn-press inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#173f32] px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Campus
          </button>
          <input
            type="email"
            placeholder="Billing contact email (optional)"
            value={billingEmail}
            onChange={(e) => setBillingEmail(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs sm:col-span-2 lg:col-span-3"
          />
        </form>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {loading ? (
          <div className="h-36 animate-pulse rounded-2xl bg-slate-100 md:col-span-2" />
        ) : (
          tenants.map((t) => {
            const teacherPct = Math.min(
              100,
              Math.round((t.teacher_count / Math.max(1, t.max_teachers)) * 100)
            );
            return (
              <div
                key={t.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-4 w-4 shrink-0 rounded-full border border-slate-200"
                      style={{ backgroundColor: t.brand_color }}
                    />
                    <div>
                      <h3 className="font-serif text-xl text-slate-900">
                        {t.name}
                      </h3>
                      <p className="font-mono text-[11px] text-slate-500">
                        /{t.slug} &middot; {t.timezone}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                      t.is_active
                        ? "bg-emerald-100 text-emerald-900"
                        : "bg-red-100 text-red-900"
                    }`}
                  >
                    {t.is_active ? "Active" : "Suspended"}
                  </span>
                </div>

                <div className="mt-4 space-y-2 text-xs text-slate-700">
                  <div>
                    <div className="flex justify-between">
                      <span>Faculty quota</span>
                      <span className="font-mono">
                        {t.teacher_count} / {t.max_teachers}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-[#173f32]"
                        style={{ width: `${teacherPct}%` }}
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Admins: <strong className="font-mono">{t.admin_count}/{t.max_admins}</strong>
                    {t.billing_contact_email ? ` · Billing: ${t.billing_contact_email}` : ""}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <select
                    value={t.plan_tier}
                    disabled={busy}
                    onChange={(e) => {
                      const next = e.target.value as PlanTier;
                      const preset = PLAN_PRESETS[next];
                      void patchTenant(t.id, {
                        plan_tier: next,
                        max_teachers: preset.teachers,
                        max_admins: preset.admins,
                      });
                    }}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
                  >
                    <option value="free">Free</option>
                    <option value="starter">Starter</option>
                    <option value="growth">Growth</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                  <select
                    value={t.subscription_status}
                    disabled={busy}
                    onChange={(e) =>
                      void patchTenant(t.id, {
                        subscription_status: e.target.value as SubscriptionStatus,
                      })
                    }
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
                  >
                    <option value="trialing">trialing</option>
                    <option value="active">active</option>
                    <option value="past_due">past_due</option>
                    <option value="grace_readonly">grace_readonly</option>
                    <option value="suspended">suspended</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void patchTenant(t.id, { is_active: !t.is_active })
                    }
                    className="ml-auto rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {t.is_active ? "Suspend" : "Activate"}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}

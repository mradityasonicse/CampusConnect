"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Activity,
  BarChart3,
  Check,
  CheckCircle2,
  Crown,
  FlaskConical,
  History,
  KeyRound,
  Lock,
  Power,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserCog,
  UserPlus,
  Users,
  Vote,
  X,
} from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { StatusBadge } from "@/components/PortalShells";
import { TotalUsersGraph } from "@/components/TotalUsersGraph";
import { api, ApiClientError } from "@/lib/api";
import type {
  CampusPublic,
  OwnerConsoleData,
  OwnerOverview,
} from "@/lib/types";

type OwnerTab =
  | "overview"
  | "admins"
  | "roles"
  | "faculty"
  | "changes"
  | "audit"
  | "health"
  | "settings";

const ALL_PERMISSIONS = [
  "manage_admins",
  "assign_roles",
  "approve_system_changes",
  "manage_settings",
  "manage_teachers",
  "approve_registrations",
  "approve_sensitive_changes",
  "manage_closures",
  "redo_decisions_6h",
  "manage_timetables",
  "manage_taxonomy",
  "view_audit_logs",
  "edit_own_profile",
  "edit_own_timetable",
  "set_free_time_building",
  "browse_directory",
  "view_timetables",
  "view_free_slots",
];

const ROLE_LABELS: Record<string, string> = {
  owner: "Project Owner",
  campus_admin: "Campus Admin",
  dept_admin: "Department Admin",
  teacher: "Teacher",
  student: "Student (Open)",
};

export default function OwnerGovernancePage() {
  const { loading, previewMode, enablePreviewMode, accessToken } = useAuth();

  const [tab, setTab] = useState<OwnerTab>("overview");
  const [overview, setOverview] = useState<OwnerOverview | null>(null);
  const [consoleData, setConsoleData] = useState<OwnerConsoleData | null>(null);
  const [campuses, setCampuses] = useState<CampusPublic[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [livePing, setLivePing] = useState<{ ok: boolean; latencyMs: number } | null>(null);

  // Proposal form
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

  // Create Admin Account form
  const [newAdminName, setNewAdminName] = useState("");
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [newAdminRole, setNewAdminRole] = useState<"campus_admin" | "dept_admin">(
    "campus_admin"
  );
  const [newAdminDept, setNewAdminDept] = useState("");

  // Audit filter
  const [auditSearch, setAuditSearch] = useState("");

  const load = useCallback(async () => {
    if (!accessToken) return;
    try {
      const [data, campusList, extra] = await Promise.all([
        api.getOwnerOverview(accessToken),
        api.listCampuses(),
        api.getOwnerConsoleData(accessToken).catch(() => null),
      ]);
      setOverview(data);
      setCampuses(campusList);
      setConsoleData(extra);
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

  const filteredAudits = useMemo(() => {
    const logs = consoleData?.system_audit_logs ?? [];
    const q = auditSearch.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.entity_type.toLowerCase().includes(q) ||
        (l.reason ?? "").toLowerCase().includes(q)
    );
  }, [consoleData?.system_audit_logs, auditSearch]);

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

  const runLivePing = async () => {
    const res = await api.pingApiHealth();
    setLivePing(res);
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
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#4338ca] to-[#7c3aed] text-white shadow-md">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-serif text-4xl text-[#0f2920]">
            Project Owner Control Console
          </h1>
          <p className="mt-2 text-sm text-[#2c433a]">
            {error ||
              "Only active MFA-verified Project Owners can manage admin accounts, assign RBAC roles, view audit logs, monitor API health, and configure institution settings."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/auth/login"
              className="btn-press sv-btn-primary px-6 py-2.5 text-sm font-medium"
            >
              Sign In as Owner
            </Link>
            <Link
              href="/auth/mfa"
              className="btn-press inline-flex items-center gap-1.5 rounded-full border border-[#4338ca]/30 bg-white px-5 py-2.5 text-sm font-medium text-[#4338ca]"
            >
              <KeyRound className="h-4 w-4" />
              Configure MFA
            </Link>
            {!previewMode && (
              <button
                type="button"
                onClick={() => enablePreviewMode("owner")}
                className="btn-press inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-5 py-2.5 text-sm font-medium text-amber-950"
              >
                <FlaskConical className="h-4 w-4" />
                Try Demo Owner Console
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: OwnerTab; label: string; icon: React.ReactNode }> = [
    { id: "overview", label: "Overview & Users Graph", icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { id: "admins", label: "Admin Accounts", icon: <UserPlus className="h-3.5 w-3.5" /> },
    { id: "roles", label: "Roles & Permissions", icon: <KeyRound className="h-3.5 w-3.5" /> },
    { id: "faculty", label: "Teachers & Dept Admins", icon: <Users className="h-3.5 w-3.5" /> },
    { id: "changes", label: "System Changes", icon: <Vote className="h-3.5 w-3.5" /> },
    { id: "audit", label: "System Audit Logs", icon: <History className="h-3.5 w-3.5" /> },
    { id: "health", label: "Health & API Usage", icon: <Activity className="h-3.5 w-3.5" /> },
    { id: "settings", label: "Settings & MFA Guide", icon: <Settings className="h-3.5 w-3.5" /> },
  ];

  const activeAdminCount =
    consoleData?.admin_accounts.filter((a) => a.status === "active").length ??
    overview?.active_campus_admins.length ??
    0;
  const pendingChangesCount =
    (consoleData?.system_change_requests.filter((c) => c.status === "pending").length ?? 0) +
    (overview?.proposals.filter((p) => p.status === "open").length ?? 0);
  const latestTotalUsers =
    consoleData?.user_growth["7d"]?.[consoleData.user_growth["7d"].length - 1]?.total ?? 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#14523e]/15 pb-6 lg:flex-row lg:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#4338ca] to-[#7c3aed] px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-white">
              <Crown className="h-3.5 w-3.5 text-[#fde68a]" />
              Owner Control Console
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 font-mono text-[10px] font-semibold text-emerald-900">
              <ShieldCheck className="h-3.5 w-3.5" />
              MFA / AAL2 Ready
            </span>
          </div>
          <h1 className="mt-3 font-serif text-4xl text-[#0f2920] sm:text-5xl">
            Institution Governance &amp; Control
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-[#2c433a]">
            Create &amp; deactivate admin accounts, assign RBAC roles &amp;
            permissions, manage teachers &amp; department admins, approve system
            changes, audit logs, monitor API health, and track total users.
          </p>
        </div>
        <div className="inline-flex w-fit items-center gap-2.5 rounded-2xl bg-white/88 px-3.5 py-2 shadow-sm">
          <Image
            src="/rungta-logo.jpg"
            alt="Rungta International Skills University"
            width={116}
            height={40}
            className="h-7 w-auto object-contain"
          />
          <Link
            href="/auth/mfa"
            className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-[#4338ca] hover:bg-indigo-100"
          >
            MFA Setup &rarr;
          </Link>
        </div>
      </div>

      {/* Tab Navigation */}
      <nav
        className="mt-6 flex flex-nowrap gap-2 overflow-x-auto pb-2 lg:flex-wrap lg:overflow-visible"
        aria-label="Owner Portal Sections"
      >
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`btn-press inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 py-2 text-xs font-medium ${
                active
                  ? "border-transparent bg-gradient-to-r from-[#4338ca] via-[#0f766e] to-[#14523e] text-white shadow-md"
                  : "border-white/85 bg-white/78 text-[#0f2920] shadow-sm hover:bg-white"
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          );
        })}
      </nav>

      {error && (
        <div className="mt-5 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-5 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {notice}
        </div>
      )}

      {/* TAB 1: OVERVIEW & TOTAL USERS GRAPH */}
      {tab === "overview" && (
        <div className="mt-6 space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="editorial-card rounded-2xl border-l-4 border-l-[#4338ca] p-5">
              <p className="font-mono text-[11px] uppercase text-[#4338ca]">
                Total Users
              </p>
              <p className="mt-2 font-serif text-4xl text-[#0f2920]">
                {latestTotalUsers.toLocaleString()}
              </p>
              <p className="text-xs text-[#4b6158]">Students, Teachers &amp; Admins</p>
            </div>
            <div className="editorial-card rounded-2xl border-l-4 border-l-[#10b981] p-5">
              <p className="font-mono text-[11px] uppercase text-[#0f766e]">
                Active Admins
              </p>
              <p className="mt-2 font-serif text-4xl text-[#0f2920]">
                {activeAdminCount}
              </p>
              <p className="text-xs text-[#4b6158]">Campus &amp; Dept Admins</p>
            </div>
            <div className="editorial-card rounded-2xl border-l-4 border-l-[#c81e2b] p-5">
              <p className="font-mono text-[11px] uppercase text-[#c81e2b]">
                Pending Approvals
              </p>
              <p className="mt-2 font-serif text-4xl text-[#0f2920]">
                {pendingChangesCount}
              </p>
              <p className="text-xs text-[#4b6158]">System &amp; Quorum Changes</p>
            </div>
            <div className="editorial-card rounded-2xl border-l-4 border-l-[#f59e0b] p-5">
              <p className="font-mono text-[11px] uppercase text-[#b45309]">
                Avg API Uptime
              </p>
              <p className="mt-2 font-serif text-4xl text-[#0f2920]">99.95%</p>
              <p className="text-xs text-[#4b6158]">All 4 core services healthy</p>
            </div>
          </div>

          {consoleData && <TotalUsersGraph data={consoleData.user_growth} />}

          {overview && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section className="editorial-card rounded-2xl p-6">
                <h2 className="flex items-center gap-2 font-serif text-2xl">
                  <ShieldCheck className="h-5 w-5 text-[#0f766e]" />
                  Project Owner Roster ({overview.owners.length})
                </h2>
                <ul className="mt-4 space-y-2.5">
                  {overview.owners.map((o) => (
                    <li
                      key={o.id}
                      className="flex items-center justify-between rounded-xl border border-[#14523e]/12 bg-white/80 p-3.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[#0f2920]">
                          {o.display_name}
                        </p>
                        <p className="font-mono text-[10px] text-[#4b6158]">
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
                  <UserCog className="h-5 w-5 text-[#4338ca]" />
                  Quick Owner Actions
                </h2>
                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setTab("admins")}
                    className="btn-press rounded-xl border border-[#4338ca]/20 bg-indigo-50/80 p-3.5 text-left text-xs font-medium text-[#1e1b4b] hover:bg-indigo-100"
                  >
                    + Create / Deactivate Admin
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("roles")}
                    className="btn-press rounded-xl border border-[#10b981]/25 bg-emerald-50/80 p-3.5 text-left text-xs font-medium text-[#064e3b] hover:bg-emerald-100"
                  >
                    Edit RBAC Permissions
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("changes")}
                    className="btn-press rounded-xl border border-[#c81e2b]/20 bg-rose-50/80 p-3.5 text-left text-xs font-medium text-[#881337] hover:bg-rose-100"
                  >
                    Approve System Changes ({pendingChangesCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("health")}
                    className="btn-press rounded-xl border border-amber-300 bg-amber-50/80 p-3.5 text-left text-xs font-medium text-amber-950 hover:bg-amber-100"
                  >
                    Inspect API Health &amp; Logs
                  </button>
                </div>
              </section>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CREATE & DEACTIVATE ADMIN ACCOUNTS */}
      {tab === "admins" && consoleData && (
        <div className="mt-6 space-y-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!accessToken || !newAdminName.trim() || !newAdminEmail.trim()) return;
              setError(null);
              setNotice(null);
              try {
                const updated = await api.createOwnerAdminAccount(accessToken, {
                  full_name: newAdminName.trim(),
                  email: newAdminEmail.trim(),
                  role_key: newAdminRole,
                  department_name: newAdminDept.trim() || null,
                  permissions: consoleData.role_permissions[newAdminRole] ?? [],
                });
                setConsoleData(updated);
                setNewAdminName("");
                setNewAdminEmail("");
                setNewAdminDept("");
                setNotice(
                  `Admin account created for ${newAdminName.trim()}. They should enroll MFA at /auth/mfa upon first login.`
                );
              } catch (err) {
                setError(
                  err instanceof ApiClientError
                    ? err.message
                    : "Unable to create admin account."
                );
              }
            }}
            className="editorial-card rounded-2xl p-6"
          >
            <h2 className="flex items-center gap-2 font-serif text-2xl">
              <UserPlus className="h-5 w-5 text-[#4338ca]" />
              1. Create New Admin Account
            </h2>
            <p className="mt-1 text-xs text-[#2c433a]">
              Admins cannot sign up publicly. Create and control Campus Admins
              and Department Admins directly here from the Owner Portal.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <input
                type="text"
                required
                placeholder="Full name"
                value={newAdminName}
                onChange={(e) => setNewAdminName(e.target.value)}
                className="rounded-lg border border-[#14523e]/20 bg-white px-3 py-2 text-xs"
              />
              <input
                type="email"
                required
                placeholder="Official email"
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                className="rounded-lg border border-[#14523e]/20 bg-white px-3 py-2 text-xs"
              />
              <select
                value={newAdminRole}
                onChange={(e) =>
                  setNewAdminRole(e.target.value as "campus_admin" | "dept_admin")
                }
                className="rounded-lg border border-[#14523e]/20 bg-white px-3 py-2 text-xs"
              >
                <option value="campus_admin">Campus Admin</option>
                <option value="dept_admin">Department Admin</option>
              </select>
              <input
                type="text"
                placeholder="Department (optional)"
                value={newAdminDept}
                onChange={(e) => setNewAdminDept(e.target.value)}
                className="rounded-lg border border-[#14523e]/20 bg-white px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="btn-press sv-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Create Admin
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {consoleData.admin_accounts.map((adm) => (
              <div
                key={adm.id}
                className="editorial-card flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-serif text-2xl text-[#0f2920]">
                      {adm.full_name}
                    </h3>
                    <StatusBadge
                      status={adm.status === "active" ? "approved" : "suspended"}
                    />
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#4338ca]">
                      {adm.role_key.replace("_", " ")}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
                        adm.mfa_enabled
                          ? "bg-emerald-100 text-emerald-900"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {adm.mfa_enabled ? "MFA On" : "MFA Off"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#2c433a]">
                    {adm.email} &middot; {adm.department_name || "All Departments"} &middot;{" "}
                    {adm.permissions.length} permissions
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (!accessToken) return;
                    const updated = await api.toggleOwnerAdminStatus(
                      accessToken,
                      adm.id
                    );
                    setConsoleData(updated);
                    setNotice(
                      `${adm.full_name} has been ${adm.status === "active" ? "deactivated" : "reactivated"}.`
                    );
                  }}
                  className={`btn-press inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium ${
                    adm.status === "active"
                      ? "bg-red-700 text-white hover:bg-red-800"
                      : "bg-[#0f766e] text-white hover:bg-[#115e59]"
                  }`}
                >
                  <Power className="h-3.5 w-3.5" />
                  {adm.status === "active" ? "Deactivate" : "Reactivate"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: ASSIGN ROLES & PERMISSIONS */}
      {tab === "roles" && consoleData && (
        <section className="editorial-card mt-6 overflow-x-auto rounded-2xl p-6">
          <h2 className="font-serif text-2xl text-[#0f2920]">
            2. RBAC Roles &amp; Permissions Matrix
          </h2>
          <p className="mt-1 text-xs text-[#2c433a]">
            Click any cell to grant or revoke permissions per role. All changes
            are recorded in the system-wide audit log.
          </p>
          <table className="mt-5 w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#14523e]/15 font-mono uppercase text-[#4b6158]">
                <th className="py-3 pr-4">Permission</th>
                {Object.keys(consoleData.role_permissions).map((roleKey) => (
                  <th key={roleKey} className="px-3 py-3 text-center">
                    {ROLE_LABELS[roleKey] ?? roleKey}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#14523e]/10">
              {ALL_PERMISSIONS.map((perm) => (
                <tr key={perm} className="hover:bg-white/50">
                  <td className="py-2.5 pr-4 font-mono text-[11px] text-[#0f2920]">
                    {perm}
                  </td>
                  {Object.keys(consoleData.role_permissions).map((roleKey) => {
                    const enabled =
                      consoleData.role_permissions[roleKey]?.includes(perm) ??
                      false;
                    return (
                      <td key={roleKey} className="px-3 py-2 text-center">
                        <button
                          type="button"
                          onClick={async () => {
                            if (!accessToken) return;
                            const updated = await api.updateRolePermissions(
                              accessToken,
                              roleKey,
                              perm
                            );
                            setConsoleData(updated);
                            setNotice(
                              `${enabled ? "Revoked" : "Granted"} ${perm} for ${ROLE_LABELS[roleKey] ?? roleKey}.`
                            );
                          }}
                          className={`inline-flex h-6 w-12 items-center justify-center rounded-full font-mono text-[10px] font-semibold transition-colors ${
                            enabled
                              ? "bg-[#10b981] text-white"
                              : "bg-slate-200 text-slate-600 hover:bg-slate-300"
                          }`}
                        >
                          {enabled ? "ON" : "OFF"}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* TAB 4: MANAGE TEACHERS & DEPARTMENT ADMINISTRATORS */}
      {tab === "faculty" && consoleData && (
        <section className="mt-6 space-y-3">
          <div className="editorial-card rounded-2xl p-5">
            <h2 className="font-serif text-2xl text-[#0f2920]">
              3. Manage Teachers &amp; Department Administrators
            </h2>
            <p className="mt-1 text-xs text-[#2c433a]">
              Promote verified faculty to Department Admin or revoke department
              admin privileges directly. View each teacher&apos;s free-time
              sitting building.
            </p>
          </div>
          {consoleData.faculty_and_dept_admins.map((m) => (
            <div
              key={m.id}
              className="editorial-card flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-serif text-2xl text-[#0f2920]">
                    {m.full_name}
                  </h3>
                  {m.is_dept_admin && (
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#4338ca]">
                      Department Admin
                    </span>
                  )}
                  <StatusBadge status={m.status === "active" ? "published" : m.status} />
                </div>
                <p className="mt-1 text-xs text-[#2c433a]">
                  {m.designation} &middot; {m.department} &middot; {m.email}
                </p>
                {m.free_time_building && (
                  <p className="mt-1 text-xs font-medium text-[#4338ca]">
                    Free-time sitting: {m.free_time_building}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={async () => {
                  if (!accessToken) return;
                  const updated = await api.toggleDeptAdmin(accessToken, m.id);
                  setConsoleData(updated);
                  setNotice(
                    `${m.full_name} ${m.is_dept_admin ? "removed from" : "promoted to"} Department Admin.`
                  );
                }}
                className={`btn-press rounded-full px-4 py-2 text-xs font-medium ${
                  m.is_dept_admin
                    ? "border border-red-300 bg-white text-red-700 hover:bg-red-50"
                    : "bg-[#4338ca] text-white hover:bg-[#3730a3]"
                }`}
              >
                {m.is_dept_admin ? "Revoke Dept Admin" : "Promote to Dept Admin"}
              </button>
            </div>
          ))}
        </section>
      )}

      {/* TAB 5: APPROVE IMPORTANT SYSTEM CHANGES & PROPOSALS */}
      {tab === "changes" && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="space-y-4 lg:col-span-6">
            <h2 className="font-serif text-2xl text-[#0f2920]">
              4. Important System Change Approvals
            </h2>
            {consoleData?.system_change_requests.map((req) => (
              <div key={req.id} className="editorial-card rounded-2xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                      req.impact === "critical"
                        ? "bg-red-100 text-red-800"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {req.impact} impact &middot; {req.category.replace("_", " ")}
                  </span>
                  <StatusBadge status={req.status} />
                </div>
                <h3 className="mt-2 font-serif text-xl text-[#0f2920]">
                  {req.title}
                </h3>
                <p className="mt-1 text-xs text-[#2c433a]">{req.summary}</p>
                {req.status === "pending" && (
                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!accessToken) return;
                        const updated = await api.decideSystemChange(
                          accessToken,
                          req.id,
                          "approved"
                        );
                        setConsoleData(updated);
                        setNotice(`Approved: ${req.title}`);
                      }}
                      className="btn-press inline-flex items-center gap-1 rounded-full bg-[#0f766e] px-3.5 py-1.5 text-xs font-medium text-white"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve Change
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!accessToken) return;
                        const updated = await api.decideSystemChange(
                          accessToken,
                          req.id,
                          "rejected"
                        );
                        setConsoleData(updated);
                        setNotice(`Rejected: ${req.title}`);
                      }}
                      className="btn-press inline-flex items-center gap-1 rounded-full bg-red-700 px-3.5 py-1.5 text-xs font-medium text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))}
          </section>

          <section className="space-y-4 lg:col-span-6">
            <h2 className="font-serif text-2xl text-[#0f2920]">
              Multi-Owner Quorum Proposals (2/3 &amp; Unanimous)
            </h2>
            <form
              onSubmit={handleCreateProposal}
              className="editorial-card space-y-3 rounded-2xl p-5"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <select
                  value={proposalType}
                  onChange={(e) =>
                    setProposalType(e.target.value as typeof proposalType)
                  }
                  className="rounded-lg border border-[#14523e]/20 bg-white px-3 py-2 text-xs"
                >
                  <option value="appoint_campus_admin">Appoint Campus Admin (2/3)</option>
                  <option value="revoke_campus_admin">Revoke Campus Admin (2/3)</option>
                  <option value="add_owner">Add Project Owner (Unanimous)</option>
                  <option value="remove_owner">Remove Project Owner (Unanimous)</option>
                  <option value="recover_owner">Recover Owner (Unanimous)</option>
                </select>
                {(proposalType === "appoint_campus_admin" ||
                  proposalType === "revoke_campus_admin") && (
                  <select
                    value={campusId}
                    onChange={(e) => setCampusId(e.target.value)}
                    className="rounded-lg border border-[#14523e]/20 bg-white px-3 py-2 text-xs"
                  >
                    {campuses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <input
                type="text"
                required
                placeholder="Target User UUID"
                value={targetUserId}
                onChange={(e) => setTargetUserId(e.target.value)}
                className="w-full rounded-lg border border-[#14523e]/20 bg-white px-3 py-2 font-mono text-xs"
              />
              <textarea
                rows={2}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Governance justification..."
                className="w-full rounded-lg border border-[#14523e]/20 bg-white px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="btn-press sv-btn-primary px-4 py-2 text-xs font-medium disabled:opacity-50"
              >
                {busy ? "Submitting..." : "Create Quorum Proposal"}
              </button>
            </form>

            {overview?.proposals.map((p) => {
              const approvals = p.votes.filter((v) => v.vote === "approve").length;
              const activeOwners = overview.owners.filter((o) => o.status === "active").length;
              const needed =
                p.required_threshold === "two_thirds"
                  ? Math.ceil((2 * activeOwners) / 3)
                  : activeOwners;
              return (
                <div key={p.id} className="editorial-card rounded-2xl p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold uppercase text-[#4338ca]">
                      {p.proposal_type.replace(/_/g, " ")} ({approvals}/{needed})
                    </span>
                    <StatusBadge status={p.status} />
                  </div>
                  <p className="mt-2 text-xs text-[#0f2920]">{p.reason}</p>
                  {p.status === "open" && (
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleVote(p.id, "approve")}
                        className="btn-press inline-flex items-center gap-1 rounded-full bg-[#0f766e] px-3 py-1 text-xs font-medium text-white"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVote(p.id, "reject")}
                        className="btn-press inline-flex items-center gap-1 rounded-full bg-red-700 px-3 py-1 text-xs font-medium text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        </div>
      )}

      {/* TAB 6: SYSTEM-WIDE AUDIT LOGS */}
      {tab === "audit" && consoleData && (
        <section className="editorial-card mt-6 rounded-2xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-2xl text-[#0f2920]">
                5. System-Wide Immutable Audit Logs
              </h2>
              <p className="text-xs text-[#2c433a]">
                Cross-campus record of admin creations, RBAC edits, 6-hour
                decision redos, and institution settings changes.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#4b6158]" />
              <input
                type="text"
                placeholder="Filter action or reason..."
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                className="w-full rounded-full border border-[#14523e]/20 bg-white py-1.5 pl-8 pr-3 text-xs"
              />
            </div>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="border-b border-[#14523e]/15 font-mono uppercase text-[#4b6158]">
                <tr>
                  <th className="px-3 py-2.5">Timestamp</th>
                  <th className="px-3 py-2.5">Action</th>
                  <th className="px-3 py-2.5">Entity</th>
                  <th className="px-3 py-2.5">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#14523e]/10">
                {filteredAudits.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-[#4b6158]">
                      {new Date(ev.occurred_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={ev.action} />
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px]">
                      {ev.entity_type}
                    </td>
                    <td className="px-3 py-2.5 text-[#0f2920]">
                      {ev.reason || ev.request_id}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 7: MONITOR SYSTEM HEALTH & API USAGE */}
      {tab === "health" && consoleData && (
        <div className="mt-6 space-y-6">
          <div className="editorial-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5">
            <div>
              <h2 className="font-serif text-2xl text-[#0f2920]">
                6. System Health &amp; API Usage Monitor
              </h2>
              <p className="text-xs text-[#2c433a]">
                Real-time service status, latency, error rate, and endpoint
                volume.
              </p>
            </div>
            <div className="flex items-center gap-3">
              {livePing && (
                <span
                  className={`rounded-full px-3 py-1 font-mono text-[11px] font-semibold ${
                    livePing.ok
                      ? "bg-emerald-100 text-emerald-900"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {livePing.ok
                    ? `Live API OK · ${livePing.latencyMs}ms`
                    : "API offline / demo mode"}
                </span>
              )}
              <button
                type="button"
                onClick={() => void runLivePing()}
                className="btn-press inline-flex items-center gap-1.5 rounded-full bg-[#4338ca] px-4 py-2 text-xs font-medium text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Ping /api/v1/health
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {consoleData.system_health.map((svc) => (
              <div key={svc.id} className="editorial-card rounded-2xl p-5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase text-[#4b6158]">
                    {svc.uptime_pct}% uptime
                  </span>
                  <StatusBadge status={svc.status === "healthy" ? "approved" : "suspended"} />
                </div>
                <h3 className="mt-2 text-base font-semibold text-[#0f2920]">
                  {svc.service}
                </h3>
                <p className="mt-2 font-mono text-xs text-[#2c433a]">
                  {svc.latency_ms}ms avg &middot; {svc.requests_24h.toLocaleString()} req/24h
                </p>
                <p className="font-mono text-[11px] text-[#0f766e]">
                  Error rate: {svc.error_rate_pct}%
                </p>
              </div>
            ))}
          </div>

          <section className="editorial-card rounded-2xl p-6">
            <h3 className="font-serif text-2xl text-[#0f2920]">
              API Endpoint Usage (Last 24 Hours)
            </h3>
            <div className="mt-4 space-y-3">
              {consoleData.api_usage.map((u) => {
                const maxCalls = Math.max(
                  ...consoleData.api_usage.map((x) => x.calls_24h),
                  1
                );
                const pct = Math.max(4, Math.round((u.calls_24h / maxCalls) * 100));
                return (
                  <div key={`${u.method}-${u.endpoint}`} className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-medium text-[#0f2920]">
                        <span className="mr-2 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-[#4338ca]">
                          {u.method}
                        </span>
                        {u.endpoint}
                      </span>
                      <span className="font-mono text-[11px] text-[#4b6158]">
                        {u.calls_24h.toLocaleString()} calls &middot; {u.avg_ms}ms &middot;{" "}
                        {u.error_pct}% err
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200/75">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#4338ca] via-[#0ea5e9] to-[#10b981]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* TAB 8: INSTITUTION-WIDE SETTINGS & MFA SECURITY GUIDE */}
      {tab === "settings" && consoleData && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="editorial-card space-y-4 rounded-2xl p-6 lg:col-span-7">
            <h2 className="font-serif text-2xl text-[#0f2920]">
              7. Institution-Wide Settings
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block font-mono text-[10px] uppercase text-[#4b6158]">
                  Institution Name
                </label>
                <input
                  type="text"
                  value={consoleData.settings.institution_name}
                  onChange={async (e) => {
                    if (!accessToken) return;
                    const updated = await api.updateOwnerSettings(accessToken, {
                      institution_name: e.target.value,
                    });
                    setConsoleData(updated);
                  }}
                  className="mt-1 w-full rounded-lg border border-[#14523e]/20 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block font-mono text-[10px] uppercase text-[#4b6158]">
                  Admin Decision Redo Window (Hours)
                </label>
                <input
                  type="number"
                  min={6}
                  max={72}
                  value={consoleData.settings.admin_redo_window_hours}
                  onChange={async (e) => {
                    if (!accessToken) return;
                    const hrs = Math.max(6, Number(e.target.value) || 6);
                    const updated = await api.updateOwnerSettings(accessToken, {
                      admin_redo_window_hours: hrs,
                    });
                    setConsoleData(updated);
                    setNotice(`Admin redo window set to ${hrs} hours.`);
                  }}
                  className="mt-1 w-full rounded-lg border border-[#14523e]/20 bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              {(
                [
                  ["student_portal_open_access", "Open Student Portal (No Login Required)"],
                  ["faculty_invite_only", "Faculty Accounts Invite-Only"],
                  ["require_mfa_owner", "Require TOTP MFA for Project Owners (AAL2)"],
                  ["require_mfa_admin", "Require TOTP MFA for Campus Admins (AAL2)"],
                  ["require_mfa_teacher", "Require TOTP MFA for Teachers"],
                  ["maintenance_mode", "Maintenance Mode Banner"],
                ] as const
              ).map(([key, label]) => {
                const enabled = Boolean(consoleData.settings[key]);
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between rounded-xl border border-[#14523e]/12 bg-white/80 px-4 py-3 text-xs"
                  >
                    <span className="font-medium text-[#0f2920]">{label}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!accessToken) return;
                        const updated = await api.updateOwnerSettings(
                          accessToken,
                          { [key]: !enabled }
                        );
                        setConsoleData(updated);
                        setNotice(`${label}: ${!enabled ? "Enabled" : "Disabled"}`);
                      }}
                      className={`rounded-full px-3 py-1 font-mono text-[10px] font-semibold ${
                        enabled
                          ? "bg-[#10b981] text-white"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {enabled ? "ENABLED" : "DISABLED"}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="editorial-card space-y-4 rounded-2xl border border-[#4338ca]/20 bg-gradient-to-br from-indigo-50/90 to-white/90 p-6 lg:col-span-5">
            <h2 className="flex items-center gap-2 font-serif text-2xl text-[#1e1b4b]">
              <ShieldAlert className="h-5 w-5 text-[#4338ca]" />
              How Owner, Admin &amp; MFA Work
            </h2>
            <ol className="space-y-3 text-xs leading-relaxed text-[#22372f]">
              <li>
                <strong>1. First Owner Bootstrap:</strong> Insert the first
                Owner UUID directly in Supabase SQL into{" "}
                <code className="rounded bg-white px-1">
                  campus_private.project_owners
                </code>{" "}
                (status = <code>&apos;active&apos;</code>). Nobody can self-register
                as Owner or Admin.
              </li>
              <li>
                <strong>2. Owner Controls Admins:</strong> Use the{" "}
                <strong>Admin Accounts</strong> tab here to create, activate, or
                deactivate Campus Admins and Department Admins.
              </li>
              <li>
                <strong>3. Admin Controls Teachers:</strong> Admins add/remove
                teachers in <code>/admin/teachers</code> and can undo/redo
                approvals, rejections, or closures within <strong>6 hours</strong>.
              </li>
              <li>
                <strong>4. Teacher Self-Edit:</strong> Teachers edit their own
                bio, timetable, and free-time sitting building in{" "}
                <code>/teacher/profile</code>.
              </li>
              <li>
                <strong>5. Enable TOTP MFA (AAL2):</strong>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  <li>
                    In Supabase Dashboard: <em>Auth &rarr; MFA &rarr; Enable TOTP</em>
                  </li>
                  <li>
                    In backend <code>.env</code>: set{" "}
                    <code>REQUIRE_PRIVILEGED_MFA=true</code>
                  </li>
                  <li>
                    Every Owner/Admin scans QR code at{" "}
                    <Link
                      href="/auth/mfa"
                      className="font-semibold text-[#4338ca] underline"
                    >
                      /auth/mfa
                    </Link>
                  </li>
                </ul>
              </li>
            </ol>
            <Link
              href="/auth/mfa"
              className="btn-press sv-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium"
            >
              <KeyRound className="h-4 w-4" />
              Open MFA Enrollment &amp; Verification
            </Link>
          </section>
        </div>
      )}
    </div>
  );
}

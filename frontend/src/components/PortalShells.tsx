"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Calendar,
  ClipboardCheck,
  FileDiff,
  History,
  KeyRound,
  LayoutDashboard,
  Lock,
  ShieldAlert,
  UserCog,
  UserX,
  Users,
} from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { LoadingCredit } from "@/components/CampusConnectLoader";

export function MfaRequiredGate({
  roleLabel,
  requireTotp = true,
}: {
  roleLabel: string;
  requireTotp?: boolean;
}) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
      <div className="editorial-card rounded-2xl p-10">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="mt-4 font-serif text-4xl text-[var(--ink-primary)]">
          Two-Factor Authentication Required
        </h1>
        <p className="mx-auto mt-2 max-w-lg text-sm text-[var(--ink-secondary)]">
          {requireTotp
            ? `Every ${roleLabel} account on CampusConnect must verify with an Authenticator App (TOTP / AAL2) before accessing this portal. Email OTP alone is not accepted for privileged access.`
            : `Every ${roleLabel} account on CampusConnect must verify with an Authenticator App or a 6-digit Email OTP before accessing this portal.`}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/auth/mfa?required=1"
            className="btn-press inline-flex items-center gap-2 rounded-full bg-slate-900 px-6 py-2.5 text-sm font-medium text-white"
          >
            <KeyRound className="h-4 w-4" />
            {requireTotp ? "Set Up / Verify Authenticator" : "Verify Two-Factor Auth"}
          </Link>
        </div>
      </div>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const palette: Record<string, string> = {
    published: "bg-[#a8d8c4] text-[#006400] border-[#39bf45]/40",
    approved: "bg-[#a8d8c4] text-[#006400] border-[#39bf45]/40",
    pending_approval: "bg-[#f4d35e] text-[#181d26] border-[#d9a441]",
    pending_review: "bg-[#f4d35e] text-[#181d26] border-[#d9a441]",
    pending: "bg-[#f4d35e] text-[#181d26] border-[#d9a441]",
    changes_requested: "bg-[#fcab79] text-[#181d26] border-[#aa2d00]/30",
    unpublished: "bg-[#f8fafc] text-[#333840] border-[#dddddd]",
    draft: "bg-[#f8fafc] text-[#333840] border-[#dddddd]",
    suspended: "bg-[#aa2d00] text-white border-[#aa2d00]",
    rejected: "bg-[#aa2d00] text-white border-[#aa2d00]",
    revoked: "bg-[#aa2d00] text-white border-[#aa2d00]",
    expired: "bg-[#aa2d00] text-white border-[#aa2d00]",
    archived: "bg-[#e0e2e6] text-[#181d26] border-[#9297a0]",
  };
  const cls =
    palette[status] ?? "bg-[#f8fafc] text-[#181d26] border-[#dddddd]";
  return (
    <span
      className={`inline-flex items-center rounded-[6px] border px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider ${cls}`}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}

export function TeacherPortalShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { loading, accessToken, me } = useAuth();

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="editorial-card h-72 animate-pulse rounded-2xl p-8" />
        <LoadingCredit />
      </div>
    );
  }

  if (!accessToken) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
        <div className="editorial-card rounded-2xl p-10">
          <Lock className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
          <h1 className="mt-4 font-serif text-4xl text-[var(--ink-primary)]">
            Teacher Portal requires authentication
          </h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Sign in with your verified university account to manage your
            faculty profile and track sensitive change requests.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/auth/login"
              className="btn-press rounded-full bg-slate-900 px-6 py-2.5 text-sm font-medium text-white"
            >
              Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!me?.teacher_profile_id) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
        <div className="editorial-card rounded-2xl p-10">
          <h1 className="font-serif text-4xl text-[var(--ink-primary)]">
            No approved teacher profile yet
          </h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            An approved teacher registration is required before accessing the
            Teacher Portal.
          </p>
          <Link
            href="/student"
            className="btn-press mt-6 inline-block rounded-full bg-[#173f32] px-5 py-2.5 text-sm font-medium text-[#faf8f1]"
          >
            Back to Student Portal
          </Link>
        </div>
      </div>
    );
  }

  if (!me.mfa_verified && !me.email_otp_verified) {
    return <MfaRequiredGate roleLabel="Teacher" requireTotp={false} />;
  }

  const links = [
    {
      href: "/teacher/dashboard",
      label: "Dashboard",
      icon: <LayoutDashboard className="h-4 w-4" />,
    },
    {
      href: "/teacher/profile",
      label: "Profile Editor",
      icon: <UserCog className="h-4 w-4" />,
    },
    {
      href: "/teacher/timetable",
      label: "Timetable",
      icon: <Calendar className="h-4 w-4" />,
    },
    {
      href: "/teacher/changes",
      label: "Sensitive Changes",
      icon: <FileDiff className="h-4 w-4" />,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col gap-3 border-b border-[#173f32]/15 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <nav
          className="flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
          aria-label="Teacher Portal Navigation"
        >
          {links.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`btn-press inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-xs font-medium ${
                  active
                    ? "border-[#173f32] bg-[#173f32] text-[#faf8f1]"
                    : "border-[#173f32]/20 bg-[#fbfbf7] text-[#123527] hover:bg-[#e4ebdf]"
                }`}
              >
                {item.icon}
                {item.label}
              </Link>
            );
          })}
        </nav>
        <Link
          href={`/teachers/${me.teacher_profile_id}`}
          className="text-xs font-medium text-[#173f32] hover:underline"
        >
          View Public Directory Card &rarr;
        </Link>
      </div>
      <div className="editorial-card rounded-2xl p-5 sm:p-8">
        {children}
      </div>
    </div>
  );
}

export function AdminPortalShell({
  selectedCampusId,
  onSelectCampusId,
  children,
}: {
  selectedCampusId: string;
  onSelectCampusId: (campusId: string) => void;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { loading, accessToken, me } = useAuth();
  const adminRoles = me?.roles.filter((r) => r.role_key === "campus_admin") ?? [];

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="editorial-card h-72 animate-pulse rounded-2xl p-8" />
        <LoadingCredit />
      </div>
    );
  }

  if (!accessToken || adminRoles.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
        <div className="editorial-card rounded-2xl p-10">
          <Lock className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
          <h1 className="mt-4 font-serif text-4xl text-[var(--ink-primary)]">
            Campus Administrator access required
          </h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Only accounts with an active <code>campus_admin</code> assignment
            can access administrative review queues and audit history.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/auth/login"
              className="btn-press inline-block rounded-full bg-slate-900 px-6 py-2.5 text-sm font-medium text-white"
            >
              Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!me?.mfa_verified) {
    return <MfaRequiredGate roleLabel="Campus Admin" />;
  }

  const links = [
    {
      href: "/admin/dashboard",
      label: "Dashboard",
      icon: <LayoutDashboard className="h-4 w-4" />,
    },
    {
      href: "/admin/applications",
      label: "Applications",
      icon: <ClipboardCheck className="h-4 w-4" />,
    },
    {
      href: "/admin/changes",
      label: "Sensitive Changes",
      icon: <FileDiff className="h-4 w-4" />,
    },
    {
      href: "/admin/teachers",
      label: "Teachers & Taxonomy",
      icon: <Users className="h-4 w-4" />,
    },
    {
      href: "/admin/timetables",
      label: "Timetables",
      icon: <Calendar className="h-4 w-4" />,
    },
    {
      href: "/admin/closures",
      label: "Closures",
      icon: <UserX className="h-4 w-4" />,
    },
    {
      href: "/admin/audit",
      label: "Audit Log",
      icon: <History className="h-4 w-4" />,
    },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col gap-3 border-b border-[#173f32]/15 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <nav
          className="flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
          aria-label="Administrator Portal Navigation"
        >
          {links.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`btn-press inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-xs font-medium ${
                  active
                    ? "border-[#173f32] bg-[#173f32] text-[#faf8f1]"
                    : "border-[#173f32]/20 bg-[#fbfbf7] text-[#123527] hover:bg-[#e4ebdf]"
                }`}
              >
                {item.icon}
                {item.label}
              </Link>
            );
          })}
        </nav>

        <select
          value={selectedCampusId}
          onChange={(e) => onSelectCampusId(e.target.value)}
          aria-label="Select campus"
          className="rounded-full border border-[#173f32]/20 bg-[#fbfbf7] px-4 py-2 text-xs font-medium text-[#123527]"
        >
          {adminRoles.map((role) => (
            <option key={role.campus_id} value={role.campus_id}>
              {role.campus_name}
            </option>
          ))}
        </select>
      </div>
      <div className="editorial-card rounded-2xl p-5 sm:p-8">
        {children}
      </div>
    </div>
  );
}

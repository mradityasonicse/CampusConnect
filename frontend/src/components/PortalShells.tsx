"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Calendar,
  ClipboardCheck,
  FileDiff,
  FlaskConical,
  History,
  LayoutDashboard,
  Lock,
  UserCog,
  UserX,
  Users,
} from "lucide-react";

import { useAuth } from "@/components/AuthProvider";

export function StatusBadge({ status }: { status: string }) {
  const palette: Record<string, string> = {
    published: "bg-[#C8E6C9] text-[#2E7D32] border-emerald-200",
    approved: "bg-[#C8E6C9] text-[#2E7D32] border-emerald-200",
    pending_approval: "bg-[#FFF9C4] text-[#7A632D] border-amber-200",
    pending_review: "bg-[#FFF9C4] text-[#7A632D] border-amber-200",
    pending: "bg-[#FFF9C4] text-[#7A632D] border-amber-200",
    changes_requested: "bg-[#FFF9C4] text-[#7A632D] border-amber-200",
    unpublished: "bg-[#F5F5F3] text-[#4A4A4A] border-[#E0E0DE]",
    draft: "bg-[#F5F5F3] text-[#4A4A4A] border-[#E0E0DE]",
    suspended: "bg-[#FFCDD2] text-[#C62828] border-red-200",
    rejected: "bg-[#FFCDD2] text-[#C62828] border-red-200",
    revoked: "bg-[#FFCDD2] text-[#C62828] border-red-200",
    expired: "bg-[#FFCDD2] text-[#C62828] border-red-200",
    archived: "bg-[#EEEEEC] text-[#2D2D2D] border-[#BDBDBB]",
  };
  const cls =
    palette[status] ?? "bg-[#F5F5F3] text-[var(--ink-primary)] border-[var(--border-hairline)]";
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider ${cls}`}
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
  const { loading, configured, previewMode, enablePreviewMode, accessToken, me } =
    useAuth();

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="editorial-card h-72 animate-pulse rounded-2xl p-8" />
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
            Sign in with your verified Supabase Auth account to manage your
            faculty profile and track sensitive change requests.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/auth/login"
              className="btn-press rounded-lg bg-[var(--ink-primary)] px-5 py-2.5 text-sm font-medium text-white"
            >
              Sign In
            </Link>
            <Link
              href="/auth/register"
              className="btn-press rounded-lg border border-[var(--border-hairline)] bg-white px-5 py-2.5 text-sm font-medium text-[var(--ink-primary)]"
            >
              Apply as Faculty
            </Link>
            {!configured && !previewMode && (
              <button
                type="button"
                onClick={enablePreviewMode}
                className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-5 py-2.5 text-sm font-medium text-amber-950 hover:bg-amber-100"
              >
                <FlaskConical className="h-4 w-4" />
                Open Sample UI Preview
              </button>
            )}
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
            href="/auth/register"
            className="btn-press mt-6 inline-block rounded-lg bg-[var(--ink-primary)] px-5 py-2.5 text-sm font-medium text-white"
          >
            Check Application Status
          </Link>
        </div>
      </div>
    );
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
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <nav className="flex flex-wrap gap-2" aria-label="Teacher Portal Navigation">
          {links.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`btn-press inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-bold ${
                  active
                    ? "border-[#006B3F] bg-[#006B3F] text-white shadow-xs"
                    : "border-[#E0E0DE] bg-white text-[#4A4A4A] hover:bg-[#EEEEEC] hover:text-[#1A1A1A]"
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
          className="text-xs font-medium text-[var(--accent-cobalt)] hover:underline"
        >
          View Public Directory Card &rarr;
        </Link>
      </div>
      {children}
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
  const { loading, configured, previewMode, enablePreviewMode, accessToken, me } =
    useAuth();
  const adminRoles = me?.roles.filter((r) => r.role_key === "campus_admin") ?? [];

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="editorial-card h-72 animate-pulse rounded-2xl p-8" />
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
              className="btn-press inline-block rounded-lg bg-[var(--ink-primary)] px-5 py-2.5 text-sm font-medium text-white"
            >
              Sign In / Check Roles
            </Link>
            {!configured && !previewMode && (
              <button
                type="button"
                onClick={enablePreviewMode}
                className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-5 py-2.5 text-sm font-medium text-amber-950 hover:bg-amber-100"
              >
                <FlaskConical className="h-4 w-4" />
                Open Sample UI Preview
              </button>
            )}
          </div>
        </div>
      </div>
    );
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
      <div className="mb-6 flex flex-col justify-between gap-4 border-b border-[var(--border-hairline)] pb-4 sm:flex-row sm:items-center">
        <nav className="flex flex-wrap gap-2" aria-label="Administrator Portal Navigation">
          {links.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`btn-press inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-bold ${
                  active
                    ? "border-[#006B3F] bg-[#006B3F] text-white shadow-xs"
                    : "border-[#E0E0DE] bg-white text-[#4A4A4A] hover:bg-[#EEEEEC] hover:text-[#1A1A1A]"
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
          className="rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-2 text-xs font-medium"
        >
          {adminRoles.map((role) => (
            <option key={role.campus_id} value={role.campus_id}>
              {role.campus_name}
            </option>
          ))}
        </select>
      </div>
      {children}
    </div>
  );
}

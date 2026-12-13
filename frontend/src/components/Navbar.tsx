"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  FlaskConical,
  LogOut,
  Menu,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";

import { useAuth } from "@/components/AuthProvider";

export function Navbar() {
  const pathname = usePathname();
  const {
    configured,
    previewMode,
    previewPersona,
    enablePreviewMode,
    disablePreviewMode,
    changePreviewPersona,
    me,
    accessToken,
    signOut,
  } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isTeacher = Boolean(
    me?.roles.some((r) => r.role_key === "teacher") || me?.teacher_profile_id
  );
  const isAdmin = Boolean(me?.roles.some((r) => r.role_key === "campus_admin"));
  const isOwner = Boolean(
    previewMode && (previewPersona === "owner" || previewPersona === "dual")
  );

  const navLinks = [
    { href: "/", label: "Home", show: true },
    { href: "/directory", label: "Directory", show: true },
    { href: "/student", label: "Student Portal", show: true },
    {
      href: "/teacher/dashboard",
      label: "Teacher Portal",
      show: !accessToken || isTeacher,
    },
    {
      href: "/admin/dashboard",
      label: "Admin Portal",
      show: isAdmin,
    },
    {
      href: "/owner",
      label: "Owner Console",
      show: isOwner || !accessToken,
    },
    { href: "/about", label: "About", show: true },
  ].filter((item) => item.show);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[#f7f5f0]/95 backdrop-blur-md">
      {previewMode && (
        <div className="border-b border-amber-300 bg-amber-100/90 px-4 py-1.5 text-xs text-amber-950">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <FlaskConical className="h-3.5 w-3.5 shrink-0" />
              SAMPLE UI PREVIEW — Fictional demo data. Real backend auth &amp;
              RLS remain fail-closed.
            </span>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium">
                Portal Role:
                <select
                  value={previewPersona}
                  onChange={(e) =>
                    changePreviewPersona(
                      e.target.value as
                        | "dual"
                        | "teacher"
                        | "admin"
                        | "student"
                        | "owner"
                    )
                  }
                  className="rounded border border-amber-400 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-950"
                >
                  <option value="dual">All Portals (Teacher + Admin + Owner)</option>
                  <option value="student">Student / Public Visitor</option>
                  <option value="teacher">Teacher Only</option>
                  <option value="admin">Campus Admin Only</option>
                  <option value="owner">Project Owner Only</option>
                </select>
              </label>
              <button
                type="button"
                onClick={disablePreviewMode}
                className="rounded border border-amber-400 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-amber-950 hover:bg-amber-50"
              >
                Exit Preview
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className="group flex min-w-0 items-center gap-3"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--ink-primary)] text-[#f7f5f0] transition-transform duration-200 group-hover:scale-105">
            <BookOpen className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <span className="font-serif text-xl tracking-tight text-[var(--ink-primary)]">
              CampusConnect
            </span>
            <span className="ml-2 hidden rounded border border-[var(--border-hairline)] bg-white/70 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] xl:inline-block">
              Verified Faculty Atlas
            </span>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav
          className="hidden items-center gap-1 md:flex"
          aria-label="Primary"
        >
          {navLinks.map((link) => {
            const active =
              link.href === "/"
                ? pathname === "/"
                : pathname.startsWith(
                    link.href.split("/").slice(0, 2).join("/")
                  );
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-[var(--ink-primary)] text-white"
                    : "text-[var(--ink-secondary)] hover:bg-black/5 hover:text-[var(--ink-primary)]"
                }`}
              >
                {link.label}
              </Link>
            );
          })}

          {!configured && !previewMode && (
            <button
              type="button"
              onClick={enablePreviewMode}
              className="btn-press ml-1 inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              UI Preview
            </button>
          )}

          {accessToken && me ? (
            <div className="ml-2 flex items-center gap-2 border-l border-[var(--border-hairline)] pl-3">
              <Link
                href="/auth/register"
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--accent-cobalt)]"
              >
                {isAdmin ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-cobalt)]" />
                ) : (
                  <UserCheck className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                )}
                <span className="max-w-[140px] truncate">{me.display_name}</span>
              </Link>
              <button
                type="button"
                onClick={signOut}
                className="btn-press inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:border-red-300 hover:text-red-700"
                title={previewMode ? "Exit Preview" : "Sign out"}
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>{previewMode ? "Exit" : "Sign out"}</span>
              </button>
            </div>
          ) : (
            <Link
              href="/auth/login"
              className="btn-press ml-2 rounded-md border border-[var(--ink-primary)] bg-white px-3.5 py-1.5 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--ink-primary)] hover:text-white"
            >
              Sign in
            </Link>
          )}
        </nav>

        {/* Mobile Controls */}
        <div className="flex items-center gap-2 md:hidden">
          {!accessToken && (
            <Link
              href="/auth/login"
              className="btn-press rounded-md border border-[var(--ink-primary)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)]"
            >
              Sign in
            </Link>
          )}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
            className="rounded-md border border-[var(--border-hairline)] bg-white p-2 text-[var(--ink-primary)]"
          >
            {mobileOpen ? (
              <X className="h-4 w-4" />
            ) : (
              <Menu className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      {mobileOpen && (
        <div className="border-t border-[var(--border-hairline)] bg-[#f7f5f0] px-4 py-3 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {navLinks.map((link) => {
              const active =
                link.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(
                      link.href.split("/").slice(0, 2).join("/")
                    );
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className={`rounded-md px-3 py-2 text-sm font-medium ${
                    active
                      ? "bg-[var(--ink-primary)] text-white"
                      : "text-[var(--ink-secondary)] hover:bg-black/5"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
            {!configured && !previewMode && (
              <button
                type="button"
                onClick={() => {
                  enablePreviewMode();
                  setMobileOpen(false);
                }}
                className="mt-1 inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-left text-xs font-medium text-amber-900"
              >
                <FlaskConical className="h-3.5 w-3.5" />
                Open Sample UI Preview
              </button>
            )}
            {accessToken && me && (
              <div className="mt-2 flex items-center justify-between border-t border-[var(--border-hairline)] pt-2">
                <Link
                  href="/auth/register"
                  onClick={() => setMobileOpen(false)}
                  className="text-xs font-medium text-[var(--ink-primary)]"
                >
                  {me.display_name}
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    signOut();
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {previewMode ? "Exit" : "Sign out"}
                </button>
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}

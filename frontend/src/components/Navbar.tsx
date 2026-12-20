"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  FlaskConical,
  LogOut,
  Menu,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { motion } from "motion/react";

import { useAuth } from "@/components/AuthProvider";

const DEMO_HOME: Record<string, string> = {
  student: "/student",
  teacher: "/teacher/dashboard",
  admin: "/admin/dashboard",
  owner: "/owner",
  dual: "/",
};

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    previewMode,
    previewPersona,
    disablePreviewMode,
    changePreviewPersona,
    me,
    accessToken,
    signOut,
  } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [hoveredHref, setHoveredHref] = useState<string | null>(null);

  const isTeacher = Boolean(
    me?.roles.some((r) => r.role_key === "teacher") || me?.teacher_profile_id
  );
  const isAdmin = Boolean(me?.roles.some((r) => r.role_key === "campus_admin"));
  const isOwner = Boolean(
    previewMode && (previewPersona === "owner" || previewPersona === "dual")
  );

  const isSignedIn = Boolean(accessToken || previewMode);
  const isStudent = isSignedIn && !isTeacher && !isAdmin && !isOwner;

  const navLinks = [
    { href: "/", label: "Home", show: true },
    { href: "/directory", label: "Directory", show: isSignedIn },
    { href: "/free-slots", label: "Free Slots", show: isSignedIn },
    { href: "/timetables", label: "Timetables", show: isSignedIn },
    {
      href: "/student",
      label: "Student",
      show: isStudent || (previewMode && previewPersona === "dual"),
    },
    { href: "/teacher/dashboard", label: "Teacher", show: isTeacher },
    { href: "/admin/dashboard", label: "Admin", show: isAdmin },
    { href: "/owner", label: "Owner", show: isOwner },
    { href: "/about", label: "About", show: true },
  ].filter((item) => item.show);

  const isActive = (href: string) =>
    href === "/"
      ? pathname === "/"
      : pathname.startsWith(href.split("/").slice(0, 2).join("/"));

  return (
    <header className="sticky top-0 z-40">
      {previewMode && (
        <div className="border-b border-amber-300 bg-amber-100/95 px-4 py-1.5 text-xs text-amber-950">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <FlaskConical className="h-3.5 w-3.5 shrink-0" />
              DEMO MODE — Fictional sample data only. Changes stay in your
              browser and never touch the real database.
            </span>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium">
                Demo Portal:
                <select
                  value={previewPersona}
                  onChange={(e) => {
                    const next = e.target.value as
                      | "dual"
                      | "teacher"
                      | "admin"
                      | "student"
                      | "owner";
                    changePreviewPersona(next);
                    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
                    router.push(DEMO_HOME[next] ?? "/");
                  }}
                  className="rounded border border-amber-400 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-950"
                >
                  <option value="dual">All Portals (Switch Freely)</option>
                  <option value="student">Student Portal</option>
                  <option value="teacher">Teacher Portal</option>
                  <option value="admin">Campus Admin Portal</option>
                  <option value="owner">Project Owner Console</option>
                </select>
              </label>
              <button
                type="button"
                onClick={() => {
                  disablePreviewMode();
                  router.push("/");
                }}
                className="rounded border border-amber-400 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-amber-950 hover:bg-amber-50"
              >
                Exit Demo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Glass Pill Navigation Bar with Smooth Sliding Active Indicator */}
      <div className="mx-auto max-w-7xl px-3 pt-3 sm:px-6 lg:px-8">
        <div className="flex h-14 items-center justify-between gap-3 rounded-full border border-[#173f32]/15 bg-[#fbfbf7]/92 px-3 shadow-[0_10px_35px_-12px_rgba(18,53,39,0.22),inset_0_1px_0_rgba(255,255,255,0.75)] backdrop-blur-md sm:px-4">
          <Link
            href="/"
            onClick={() => setMobileOpen(false)}
            className="group flex min-w-0 shrink-0 items-center gap-2.5 pl-1"
          >
            <Image
              src="/campusconnect-mark.png"
              alt="CampusConnect Logo"
              width={32}
              height={32}
              priority
              className="h-8 w-8 shrink-0 rounded-full border border-[#173f32]/15 bg-white object-contain p-0.5"
            />
            <span className="font-serif text-xl font-normal tracking-tight text-[#123527] sm:text-2xl">
              CampusConnect
            </span>
            <span className="hidden rounded-full bg-[#d0df83] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#123527] xl:inline-block">
              Verified Atlas
            </span>
          </Link>

          {/* Desktop Sliding Pill Links */}
          <nav
            className="hidden items-center gap-0.5 rounded-full border border-[#173f32]/10 bg-[#faf8f1]/70 p-1 lg:flex"
            aria-label="Primary"
            onMouseLeave={() => setHoveredHref(null)}
          >
            {navLinks.map((link) => {
              const active = isActive(link.href);
              const hovered = hoveredHref === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onMouseEnter={() => setHoveredHref(link.href)}
                  className={`relative shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "text-[#faf8f1]"
                      : "text-[#35463c] hover:text-[#123527]"
                  }`}
                >
                  {hovered && !active && (
                    <motion.span
                      layoutId="nav-hover-pill"
                      className="absolute inset-0 z-0 rounded-full bg-[#e4ebdf]"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 32,
                      }}
                    />
                  )}
                  {active && (
                    <motion.span
                      layoutId="nav-active-pill"
                      className="absolute inset-0 z-0 rounded-full bg-[#173f32] shadow-[0_4px_14px_-4px_rgba(23,63,50,0.55)]"
                      transition={{
                        type: "spring",
                        stiffness: 380,
                        damping: 30,
                      }}
                    />
                  )}
                  <span className="relative z-10">{link.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Desktop Auth / Role Actions */}
          <div className="hidden shrink-0 items-center gap-2 lg:flex">
            {isSignedIn && me ? (
              <>
                <Link
                  href={
                    isAdmin
                      ? "/admin/dashboard"
                      : isTeacher
                        ? "/teacher/dashboard"
                        : "/student"
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#173f32]/15 bg-white/90 px-3 py-1.5 text-xs font-medium text-[#123527] hover:border-[#173f32]"
                >
                  {isAdmin ? (
                    <ShieldCheck className="h-3.5 w-3.5 text-[#2f6b53]" />
                  ) : (
                    <UserCheck className="h-3.5 w-3.5 text-[#173f32]" />
                  )}
                  <span className="max-w-[130px] truncate">
                    {me.display_name}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    void signOut().then(() => router.push("/"));
                  }}
                  className="btn-press inline-flex items-center gap-1 rounded-full border border-[#173f32]/15 bg-white/90 px-3 py-1.5 text-xs font-medium text-[#35463c] hover:border-[#b8432a] hover:text-[#b8432a]"
                  title={previewMode ? "Exit Demo" : "Sign out"}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{previewMode ? "Exit" : "Sign out"}</span>
                </button>
              </>
            ) : isSignedIn && previewMode ? (
              <button
                type="button"
                onClick={() => {
                  disablePreviewMode();
                  router.push("/");
                }}
                className="btn-press inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-medium text-amber-950 hover:bg-amber-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                Exit Demo
              </button>
            ) : (
              <Link
                href="/auth/login"
                className="btn-press inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-[#173f32] px-5 py-2 text-sm font-medium text-[#faf8f1] shadow-[0_6px_16px_-6px_rgba(23,63,50,0.5)] hover:bg-[#0f2018]"
              >
                Sign in
              </Link>
            )}
          </div>

          {/* Mobile Controls */}
          <div className="flex items-center gap-2 lg:hidden">
            {!accessToken && !previewMode && (
              <Link
                href="/auth/login"
                className="btn-press rounded-full bg-[#173f32] px-4 py-1.5 text-xs font-medium text-[#faf8f1] hover:bg-[#0f2018]"
              >
                Sign in
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
              className="rounded-full border border-[#173f32]/15 bg-white/90 p-2 text-[#123527]"
            >
              {mobileOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Glass Dropdown Menu */}
        {mobileOpen && (
          <div className="mt-2 rounded-3xl border border-[#173f32]/15 bg-[#fbfbf7]/96 p-3 shadow-[0_18px_40px_-14px_rgba(18,53,39,0.28)] backdrop-blur-md lg:hidden">
            <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
              {navLinks.map((link) => {
                const active = isActive(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setMobileOpen(false)}
                    className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                      active
                        ? "bg-[#173f32] text-[#faf8f1]"
                        : "text-[#35463c] hover:bg-[#e4ebdf]"
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
              {isSignedIn && me && (
                <div className="mt-2 flex items-center justify-between border-t border-[#173f32]/15 pt-2.5 px-2">
                  <Link
                    href={
                      isAdmin
                        ? "/admin/dashboard"
                        : isTeacher
                          ? "/teacher/dashboard"
                          : "/student"
                    }
                    onClick={() => setMobileOpen(false)}
                    className="text-xs font-medium text-[#123527]"
                  >
                    {me.display_name}
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      void signOut().then(() => router.push("/"));
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[#b8432a]/30 bg-white px-3 py-1 text-xs font-medium text-[#b8432a]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {previewMode ? "Exit" : "Sign out"}
                  </button>
                </div>
              )}
              {isSignedIn && !me && previewMode && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    disablePreviewMode();
                    router.push("/");
                  }}
                  className="mt-2 inline-flex w-fit items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-medium text-amber-950"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Exit Demo
                </button>
              )}
            </nav>
          </div>
        )}
      </div>
    </header>
  );
}

"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Menu, ShieldCheck, UserCheck, X } from "lucide-react";
import { motion } from "motion/react";

import { useAuth } from "@/components/AuthProvider";
import { SwipeButton } from "@/components/SwipeButton";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { me, accessToken, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [hoveredHref, setHoveredHref] = useState<string | null>(null);

  const isTeacher = Boolean(
    me?.roles.some((r) => r.role_key === "teacher") || me?.teacher_profile_id
  );
  const isAdmin = Boolean(me?.roles.some((r) => r.role_key === "campus_admin"));
  const isOwner = Boolean(me?.is_owner);
  const isSignedIn = Boolean(accessToken);

  const navLinks = [
    { href: "/", label: "Home", show: true },
    { href: "/student", label: "Student", show: true },
    { href: "/directory", label: "Directory", show: true },
    { href: "/free-slots", label: "Free Slots", show: true },
    { href: "/timetables", label: "Timetables", show: true },
    { href: "/teacher/dashboard", label: "Teacher", show: isTeacher },
    { href: "/admin/dashboard", label: "Admin", show: isAdmin },
    { href: "/owner", label: "Owner", show: isOwner },
    { href: "/about", label: "About", show: true },
  ].filter((item) => item.show);

  const isActive = (href: string) =>
    href === "/"
      ? pathname === "/"
      : pathname.startsWith(href.split("/").slice(0, 2).join("/"));

  const accountHref = isOwner
    ? "/owner"
    : isAdmin
      ? "/admin/dashboard"
      : isTeacher
        ? "/teacher/dashboard"
        : "/student";

  return (
    <header className="sticky top-0 z-40">
      <div className="mx-auto max-w-7xl px-3 pt-3 sm:px-6 lg:px-8">
        <div className="flex h-14 items-center justify-between gap-3 rounded-full border border-[#173f32]/15 bg-[#fffdf8]/90 px-3 shadow-[0_6px_20px_-14px_rgba(23,63,50,0.2)] backdrop-blur-xl sm:px-4">
          <Link
            href="/"
            onClick={() => setMobileOpen(false)}
            className="group flex min-w-0 shrink-0 items-center gap-2.5 pl-1"
          >
            <Image
              src="/campusconnect-mark.png"
              alt="CampusConnect Logo"
              width={36}
              height={36}
              priority
              className="h-9 w-9 shrink-0 rounded-full border border-[#c8d2bd] bg-[#fffdf8] object-contain p-0.5"
            />
            <span className="font-serif text-xl font-normal tracking-tight text-[#173f32] sm:text-2xl">
              CampusConnect
            </span>
          </Link>

          <nav
            className="hidden items-center gap-0.5 rounded-full border border-[#173f32]/12 bg-[#f7f4eb]/90 p-1 lg:flex"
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
                      : "text-[#4a584b] hover:text-[#173f32]"
                  }`}
                >
                  {hovered && !active && (
                    <motion.span
                      layoutId="nav-hover-pill"
                      className="absolute inset-0 z-0 rounded-full bg-[#edf1e6]"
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
                      className="absolute inset-0 z-0 rounded-full bg-[#173f32]"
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

          <div className="hidden shrink-0 items-center gap-2 lg:flex">
            {isSignedIn && me ? (
              <>
                <Link
                  href={accountHref}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 hover:border-slate-400"
                >
                  {isAdmin ? (
                    <ShieldCheck className="h-3.5 w-3.5 text-slate-700" />
                  ) : (
                    <UserCheck className="h-3.5 w-3.5 text-slate-700" />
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
                  className="btn-press inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600"
                  title="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign out</span>
                </button>
              </>
            ) : (
              <SwipeButton href="/auth/login" size="sm" className="shrink-0">
                Sign in
              </SwipeButton>
            )}
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            {!accessToken && (
              <SwipeButton href="/auth/login" size="sm">
                Sign in
              </SwipeButton>
            )}
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
              className="rounded-full border border-slate-200 bg-white p-2 text-slate-900"
            >
              {mobileOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="mt-2 rounded-3xl border border-slate-200 bg-white/96 p-3 shadow-[0_14px_32px_-16px_rgba(15,23,42,0.18)] backdrop-blur-md lg:hidden">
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
                        : "text-[#4a584b] hover:bg-[#edf1e6]"
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
              {isSignedIn && me && (
                <div className="mt-2 flex items-center justify-between border-t border-slate-200 px-2 pt-2.5">
                  <Link
                    href={accountHref}
                    onClick={() => setMobileOpen(false)}
                    className="text-xs font-medium text-slate-900"
                  >
                    {me.display_name}
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      void signOut().then(() => router.push("/"));
                    }}
                    className="btn-press inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </button>
                </div>
              )}
            </nav>
          </div>
        )}
      </div>
    </header>
  );
}

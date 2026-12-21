"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

import { CampusConnectLoader } from "./CampusConnectLoader";

const STARTUP_FILL_MS = 1950;
const NAV_FILL_MS = 950;
const FADE_MS = 320;

export function CampusConnectSplash() {
  const pathname = usePathname();
  const [phase, setPhase] = useState<"visible" | "exiting" | "done">("visible");
  const [mode, setMode] = useState<"once" | "nav">("once");
  const [runId, setRunId] = useState(0);
  const lastPathRef = useRef<string>(pathname);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const triggerLoader = useCallback(
    (nextMode: "once" | "nav") => {
      clearTimers();
      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      setMode(nextMode);
      setRunId((n) => n + 1);
      setPhase("visible");

      if (prefersReduced) {
        const t = window.setTimeout(() => setPhase("done"), 180);
        timersRef.current.push(t);
        return;
      }

      const fillMs = nextMode === "once" ? STARTUP_FILL_MS : NAV_FILL_MS;
      const exitTimer = window.setTimeout(() => {
        setPhase("exiting");
      }, fillMs);
      const doneTimer = window.setTimeout(() => {
        setPhase("done");
      }, fillMs + FADE_MS);

      timersRef.current.push(exitTimer, doneTimer);
    },
    [clearTimers]
  );

  // On hard browser reload from an inner route, return cleanly to homescreen (/)
  // while preserving active invite or password-recovery links.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const navEntry = performance.getEntriesByType("navigation")[0] as
      | PerformanceNavigationTiming
      | undefined;
    const isReload = navEntry?.type === "reload";
    const isInnerRoute = window.location.pathname !== "/";
    const isInvite = window.location.search.includes("invite=");
    const isRecovery = window.location.hash.includes("type=recovery");

    if (isReload && isInnerRoute && !isInvite && !isRecovery) {
      window.location.replace("/");
      return;
    }

    triggerLoader("once");
    return () => clearTimers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-trigger on every route change (including browser back/forward)
  useEffect(() => {
    if (pathname !== lastPathRef.current) {
      lastPathRef.current = pathname;
      triggerLoader("nav");
    }
  }, [pathname, triggerLoader]);

  // Trigger immediately on touch/click of any internal navigation link
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }
      const target = e.target as Element | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href") || "";
      if (
        !rawHref ||
        rawHref.startsWith("#") ||
        rawHref.startsWith("mailto:") ||
        rawHref.startsWith("tel:")
      ) {
        return;
      }

      try {
        const url = new URL(anchor.href, window.location.href);
        if (url.origin !== window.location.origin) return;
        if (url.pathname === window.location.pathname) return;
        lastPathRef.current = url.pathname;
        triggerLoader("nav");
      } catch {
        // Ignore malformed URLs
      }
    };

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [triggerLoader]);

  if (phase === "done") return null;

  return (
    <CampusConnectLoader
      key={runId}
      mode={mode}
      exiting={phase === "exiting"}
    />
  );
}

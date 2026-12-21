"use client";

import { useEffect, useState } from "react";

import { CampusConnectLoader } from "./CampusConnectLoader";

const FILL_DURATION_MS = 2250;
const FADE_DURATION_MS = 450;

export function CampusConnectSplash() {
  const [phase, setPhase] = useState<"visible" | "exiting" | "done">("visible");

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      const t = window.setTimeout(() => setPhase("done"), 180);
      return () => window.clearTimeout(t);
    }

    const exitTimer = window.setTimeout(() => {
      setPhase("exiting");
    }, FILL_DURATION_MS);

    const doneTimer = window.setTimeout(() => {
      setPhase("done");
    }, FILL_DURATION_MS + FADE_DURATION_MS);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, []);

  if (phase === "done") return null;

  return <CampusConnectLoader mode="once" exiting={phase === "exiting"} />;
}

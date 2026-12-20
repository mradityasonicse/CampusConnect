"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const SplashCursor = dynamic(() => import("./SplashCursor"), {
  ssr: false,
  loading: () => null,
});

export function FluidCursorBackground() {
  const [enableFluid, setEnableFluid] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const isReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const isCoarsePointer = window.matchMedia("(pointer: coarse)").matches;
    if (isReduced || isCoarsePointer) return;

    // Defer WebGL2 initialization until browser idle so LCP & hydration stay instant
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(() => setEnableFluid(true), {
        timeout: 1200,
      });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(() => setEnableFluid(true), 250);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <>
      {/* Warm ivory editorial paper backdrop with forest-green dot matrix */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#faf8f1]"
      >
        <div className="absolute inset-0 bg-[radial-gradient(rgba(23,63,50,0.14)_0.9px,transparent_0.95px)] bg-[size:22px_22px]" />
        <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_16%_10%,rgba(208,223,131,0.32),transparent_65%),radial-gradient(50%_45%_at_86%_16%,rgba(47,107,83,0.12),transparent_65%),radial-gradient(65%_50%_at_50%_96%,rgba(23,63,50,0.08),transparent_70%)]" />
      </div>

      {/* Lazy-loaded React Bits WebGL2 SplashCursor (desktop pointer only) */}
      {enableFluid && (
        <SplashCursor
          rainbow
          size={1}
          force={1}
          swirl={3}
          trail={0.9}
          shading={0}
          glow={0}
          quality="low"
          clickSplash
          intro
          theme="light"
          zIndex={35}
        />
      )}
    </>
  );
}

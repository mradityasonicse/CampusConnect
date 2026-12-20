"use client";

import { useEffect, useRef } from "react";

export function FluidCursorBackground() {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof window === "undefined") return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motionQuery.matches) return;

    let disposed = false;
    let stopSim: (() => void) | null = null;
    let canvas: HTMLCanvasElement | null = null;

    const relayMouse = (
      type: "mousemove" | "mousedown" | "mouseup",
      clientX: number,
      clientY: number
    ) => {
      if (!canvas) return;
      canvas.dispatchEvent(
        new MouseEvent(type, {
          clientX,
          clientY,
          bubbles: false,
          cancelable: true,
          view: window,
        })
      );
    };

    const onMouseMove = (e: MouseEvent) =>
      relayMouse("mousemove", e.clientX, e.clientY);
    const onMouseDown = (e: MouseEvent) =>
      relayMouse("mousedown", e.clientX, e.clientY);
    const onMouseUp = (e: MouseEvent) =>
      relayMouse("mouseup", e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (touch) {
        relayMouse("mousemove", touch.clientX, touch.clientY);
      }
    };

    const onMotionChange = (e: MediaQueryListEvent) => {
      if (e.matches && stopSim) {
        stopSim();
        stopSim = null;
      }
    };

    import("webgl-fluid-enhanced")
      .then((mod) => {
        if (disposed || !container) return;
        const FluidCtor = mod.default;
        if (typeof FluidCtor !== "function") return;

        try {
          const sim = new FluidCtor(container);
          sim.setConfig({
            colorPalette: ["#ff2b00", "#ff6a00", "#ffb700", "#ffe066"],
            brightness: 0.9,
            colorful: true,
            colorUpdateSpeed: 4,
            transparent: true,
            simResolution: 128,
            dyeResolution: 512,
            densityDissipation: 2.5,
            velocityDissipation: 2,
            pressure: 0.8,
            pressureIterations: 10,
            curl: 15,
            splatRadius: 0.12,
            splatForce: 2500,
            shading: true,
            bloom: true,
            bloomIntensity: 0.2,
            bloomThreshold: 0.2,
          });
          sim.start();
          stopSim = () => sim.stop();
          canvas = container.querySelector("canvas");

          // Gentle initial burst so the backdrop feels alive immediately
          if (typeof sim.multipleSplats === "function") {
            sim.multipleSplats(4);
          }

          window.addEventListener("mousemove", onMouseMove, { passive: true });
          window.addEventListener("mousedown", onMouseDown, { passive: true });
          window.addEventListener("mouseup", onMouseUp, { passive: true });
          window.addEventListener("touchmove", onTouchMove, { passive: true });
          motionQuery.addEventListener("change", onMotionChange);
        } catch {
          // Gracefully degrade to static dark ember backdrop when WebGL is unavailable
        }
      })
      .catch(() => {
        // Ignore dynamic import error on restricted environments
      });

    return () => {
      disposed = true;
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      window.removeEventListener("touchmove", onTouchMove);
      motionQuery.removeEventListener("change", onMotionChange);
      if (stopSim) {
        try {
          stopSim();
        } catch {
          // Ignore teardown errors
        }
      }
      if (container) {
        container.innerHTML = "";
      }
    };
  }, []);

  return (
    <>
      {/* Deep dark obsidian + warm ember ambient backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#050507]"
      >
        <div className="absolute inset-0 bg-[radial-gradient(65%_55%_at_18%_12%,rgba(255,80,0,0.16),transparent_65%),radial-gradient(55%_50%_at_84%_18%,rgba(255,183,0,0.12),transparent_65%),radial-gradient(60%_55%_at_50%_92%,rgba(255,43,0,0.11),transparent_70%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.028)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.028)_1px,transparent_1px)] bg-[size:64px_64px]" />
      </div>

      {/* Full-viewport interactive WebGL fluid cursor trail (screen-blended so white cards stay 100% readable) */}
      <div
        ref={containerRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-30 h-screen w-screen overflow-hidden mix-blend-screen"
      />
    </>
  );
}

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
            // Harmonized with Not Your College editorial forest, lime & terracotta palette
            colorPalette: ["#173f32", "#2f6b53", "#d0df83", "#14ae5c", "#b8432a"],
            brightness: 0.65,
            colorful: true,
            colorUpdateSpeed: 4,
            transparent: true,
            inverted: false,
            simResolution: 128,
            dyeResolution: 512,
            densityDissipation: 2.3,
            velocityDissipation: 2,
            pressure: 0.8,
            pressureIterations: 10,
            curl: 16,
            splatRadius: 0.14,
            splatForce: 2400,
            shading: true,
            bloom: false,
          });
          sim.start();
          stopSim = () => sim.stop();
          canvas = container.querySelector("canvas");

          if (typeof sim.multipleSplats === "function") {
            sim.multipleSplats(3);
          }

          window.addEventListener("mousemove", onMouseMove, { passive: true });
          window.addEventListener("mousedown", onMouseDown, { passive: true });
          window.addEventListener("mouseup", onMouseUp, { passive: true });
          window.addEventListener("touchmove", onTouchMove, { passive: true });
          motionQuery.addEventListener("change", onMotionChange);
        } catch {
          // Gracefully degrade to static editorial dot-grid paper backdrop
        }
      })
      .catch(() => {
        // Ignore dynamic import errors in restricted environments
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
      {/* Warm ivory editorial paper backdrop with forest-green dot matrix */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#faf8f1]"
      >
        <div className="absolute inset-0 bg-[radial-gradient(rgba(23,63,50,0.14)_0.9px,transparent_0.95px)] bg-[size:22px_22px]" />
        <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_16%_10%,rgba(208,223,131,0.30),transparent_65%),radial-gradient(50%_45%_at_86%_16%,rgba(47,107,83,0.10),transparent_65%),radial-gradient(65%_50%_at_50%_96%,rgba(23,63,50,0.08),transparent_70%)]" />
      </div>

      {/* Interactive WebGL fluid cursor trail sitting behind readable cards/content */}
      <div
        ref={containerRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[1] h-screen w-screen overflow-hidden opacity-55"
      />
    </>
  );
}

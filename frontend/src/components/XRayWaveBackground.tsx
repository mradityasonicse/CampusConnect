"use client";

import { useEffect, useRef } from "react";

interface WaveLayer {
  baseYRatio: number;
  amplitude: number;
  wavelength: number;
  speed: number;
  phaseOffset: number;
  strokeColor: string;
  fillTop: string;
  lineWidth: number;
  meshStep: number;
}

const WAVE_LAYERS: WaveLayer[] = [
  {
    baseYRatio: 0.24,
    amplitude: 48,
    wavelength: 0.0032,
    speed: 0.42,
    phaseOffset: 0.0,
    strokeColor: "rgba(8, 145, 178, 0.30)",
    fillTop: "rgba(34, 211, 238, 0.11)",
    lineWidth: 1.5,
    meshStep: 28,
  },
  {
    baseYRatio: 0.34,
    amplitude: 62,
    wavelength: 0.0025,
    speed: -0.31,
    phaseOffset: 1.4,
    strokeColor: "rgba(14, 165, 233, 0.28)",
    fillTop: "rgba(56, 189, 248, 0.10)",
    lineWidth: 1.4,
    meshStep: 34,
  },
  {
    baseYRatio: 0.46,
    amplitude: 56,
    wavelength: 0.0038,
    speed: 0.52,
    phaseOffset: 2.7,
    strokeColor: "rgba(34, 211, 238, 0.36)",
    fillTop: "rgba(34, 211, 238, 0.12)",
    lineWidth: 1.7,
    meshStep: 24,
  },
  {
    baseYRatio: 0.58,
    amplitude: 70,
    wavelength: 0.0022,
    speed: -0.26,
    phaseOffset: 4.1,
    strokeColor: "rgba(6, 182, 212, 0.26)",
    fillTop: "rgba(14, 165, 233, 0.09)",
    lineWidth: 1.3,
    meshStep: 36,
  },
  {
    baseYRatio: 0.69,
    amplitude: 52,
    wavelength: 0.0035,
    speed: 0.38,
    phaseOffset: 5.3,
    strokeColor: "rgba(59, 130, 246, 0.22)",
    fillTop: "rgba(59, 130, 246, 0.08)",
    lineWidth: 1.2,
    meshStep: 32,
  },
  {
    baseYRatio: 0.80,
    amplitude: 44,
    wavelength: 0.0042,
    speed: -0.44,
    phaseOffset: 0.8,
    strokeColor: "rgba(8, 145, 178, 0.24)",
    fillTop: "rgba(34, 211, 238, 0.09)",
    lineWidth: 1.3,
    meshStep: 30,
  },
];

export function XRayWaveBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduceMotion = motionQuery.matches;
    let rafId = 0;
    let width = 0;
    let height = 0;
    let pointerX = 0.5;
    let pointerY = 0.5;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const sampleY = (layer: WaveLayer, x: number, t: number): number => {
      const parallax = (pointerY - 0.5) * 26;
      const base = height * layer.baseYRatio + parallax;
      const primary =
        Math.sin(x * layer.wavelength + t * layer.speed + layer.phaseOffset) *
        layer.amplitude;
      const harmonic =
        Math.cos(
          x * layer.wavelength * 1.75 -
            t * layer.speed * 0.65 +
            layer.phaseOffset * 1.3 +
            pointerX * 1.4
        ) *
        (layer.amplitude * 0.36);
      const envelope =
        Math.sin(x * 0.0012 + t * 0.18 + layer.phaseOffset) * 14;
      return base + primary + harmonic + envelope;
    };

    const drawFrame = (timeMs: number) => {
      const t = timeMs * 0.001;
      ctx.clearRect(0, 0, width, height);

      // Clean ShopVibe #FAFAFA base with subtle radiographic cyan aura
      ctx.fillStyle = "#FAFAFA";
      ctx.fillRect(0, 0, width, height);

      const radial = ctx.createRadialGradient(
        width * (0.3 + pointerX * 0.25),
        height * 0.25,
        20,
        width * 0.5,
        height * 0.45,
        Math.max(width, height) * 0.78
      );
      radial.addColorStop(0, "rgba(34, 211, 238, 0.13)");
      radial.addColorStop(0.5, "rgba(56, 189, 248, 0.05)");
      radial.addColorStop(1, "rgba(250, 250, 250, 0)");
      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, width, height);

      const stepX = Math.max(12, Math.floor(width / 96));

      for (const layer of WAVE_LAYERS) {
        const points: Array<{ x: number; y: number }> = [];
        for (let x = -stepX; x <= width + stepX; x += stepX) {
          points.push({ x, y: sampleY(layer, x, t) });
        }

        // Translucent X-Ray density ribbon fill
        const grad = ctx.createLinearGradient(
          0,
          height * layer.baseYRatio - layer.amplitude,
          0,
          height * layer.baseYRatio + layer.amplitude * 3.2
        );
        grad.addColorStop(0, layer.fillTop);
        grad.addColorStop(1, "rgba(250, 250, 250, 0)");

        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) {
          ctx.lineTo(points[i].x, points[i].y);
        }
        ctx.lineTo(width + stepX, height);
        ctx.lineTo(-stepX, height);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();

        // Fine radiographic wireframe contour echo lines
        for (let echo = 1; echo <= 3; echo++) {
          const offset = echo * 7;
          ctx.beginPath();
          for (let i = 0; i < points.length; i++) {
            const py =
              points[i].y +
              offset +
              Math.sin(points[i].x * 0.008 + t * 0.7 + echo) * 2.5;
            if (i === 0) ctx.moveTo(points[i].x, py);
            else ctx.lineTo(points[i].x, py);
          }
          ctx.strokeStyle = `rgba(34, 211, 238, ${0.14 - echo * 0.032})`;
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }

        // Crisp vertical X-ray scan ticks along wave crest
        ctx.beginPath();
        for (let x = 0; x <= width; x += layer.meshStep) {
          const yTop = sampleY(layer, x, t);
          ctx.moveTo(x, yTop);
          ctx.lineTo(x, yTop + 18);
        }
        ctx.strokeStyle = "rgba(8, 145, 178, 0.09)";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Primary luminous X-ray wave rim
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i++) {
          ctx.lineTo(points[i].x, points[i].y);
        }
        ctx.strokeStyle = layer.strokeColor;
        ctx.lineWidth = layer.lineWidth;
        ctx.stroke();
      }
    };

    const tick = (now: number) => {
      drawFrame(now);
      if (!reduceMotion) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (width > 0 && height > 0) {
        pointerX = e.clientX / width;
        pointerY = e.clientY / height;
      }
    };

    const onMotionChange = (e: MediaQueryListEvent) => {
      reduceMotion = e.matches;
      window.cancelAnimationFrame(rafId);
      if (reduceMotion) {
        drawFrame(0);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    motionQuery.addEventListener("change", onMotionChange);

    if (reduceMotion) {
      drawFrame(0);
    } else {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      motionQuery.removeEventListener("change", onMotionChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}

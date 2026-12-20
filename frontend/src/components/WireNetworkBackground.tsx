"use client";

import { useEffect, useRef } from "react";

interface WireNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hue: number;
  pulsePhase: number;
}

interface DataPulse {
  from: number;
  to: number;
  progress: number;
  speed: number;
  color: string;
}

const NODE_COLORS = [
  "rgba(14, 165, 233, 0.85)", // cyan/sky
  "rgba(99, 102, 241, 0.85)", // indigo
  "rgba(16, 185, 129, 0.85)", // emerald
  "rgba(200, 30, 43, 0.78)",  // Rungta crimson
  "rgba(245, 158, 11, 0.82)", // amber
];

const PULSE_COLORS = [
  "#0ea5e9",
  "#6366f1",
  "#10b981",
  "#c81e2b",
  "#f59e0b",
];

export function WireNetworkBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let running = true;
    const pointer = { x: -9999, y: -9999, active: false };

    let nodes: WireNode[] = [];
    let pulses: DataPulse[] = [];

    const createNodes = () => {
      const area = width * height;
      const isCompact = width < 768;
      const target = Math.max(
        24,
        Math.min(isCompact ? 38 : 68, Math.round(area / (isCompact ? 22000 : 25000)))
      );
      nodes = Array.from({ length: target }, (_, i) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * (isCompact ? 0.36 : 0.48),
        vy: (Math.random() - 0.5) * (isCompact ? 0.36 : 0.48),
        radius: 1.8 + (i % 3) * 0.9,
        hue: i % NODE_COLORS.length,
        pulsePhase: Math.random() * Math.PI * 2,
      }));
      pulses = [];
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      createNodes();
    };

    const drawFrame = (time: number) => {
      ctx.clearRect(0, 0, width, height);

      const maxDist = width < 768 ? 135 : 175;
      const maxDistSq = maxDist * maxDist;
      const pointerDist = 195;
      const pointerDistSq = pointerDist * pointerDist;

      // Update node positions with smooth bounce
      if (!prefersReduced) {
        for (const n of nodes) {
          n.x += n.vx;
          n.y += n.vy;
          if (n.x < -12) n.x = width + 12;
          else if (n.x > width + 12) n.x = -12;
          if (n.y < -12) n.y = height + 12;
          else if (n.y > height + 12) n.y = -12;
        }
      }

      // Draw connecting wireframe edges
      const edges: Array<[number, number, number]> = [];
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < maxDistSq) {
            const alpha = (1 - Math.sqrt(distSq) / maxDist) * 0.42;
            const grad = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
            grad.addColorStop(
              0,
              NODE_COLORS[a.hue].replace(/0\.\d+\)$/, `${alpha.toFixed(3)})`)
            );
            grad.addColorStop(
              1,
              NODE_COLORS[b.hue].replace(/0\.\d+\)$/, `${alpha.toFixed(3)})`)
            );
            ctx.beginPath();
            ctx.strokeStyle = grad;
            ctx.lineWidth = alpha > 0.25 ? 1.35 : 0.9;
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();

            if (edges.length < 40 && alpha > 0.22) {
              edges.push([i, j, alpha]);
            }
          }
        }

        // Interactive cursor wire tethers
        if (pointer.active) {
          const pdx = a.x - pointer.x;
          const pdy = a.y - pointer.y;
          const pDistSq = pdx * pdx + pdy * pdy;
          if (pDistSq < pointerDistSq) {
            const alpha = (1 - Math.sqrt(pDistSq) / pointerDist) * 0.65;
            ctx.beginPath();
            ctx.strokeStyle = `rgba(99, 102, 241, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 1.4;
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.stroke();
          }
        }
      }

      // Spawn traveling signal pulses along active wires
      if (!prefersReduced && edges.length > 0 && pulses.length < 14 && Math.random() < 0.28) {
        const pick = edges[Math.floor(Math.random() * edges.length)];
        const colorIdx = nodes[pick[0]].hue;
        pulses.push({
          from: pick[0],
          to: pick[1],
          progress: 0,
          speed: 0.012 + Math.random() * 0.016,
          color: PULSE_COLORS[colorIdx],
        });
      }

      // Render traveling light pulses
      if (!prefersReduced) {
        const nextPulses: DataPulse[] = [];
        for (const p of pulses) {
          p.progress += p.speed;
          if (p.progress >= 1) continue;
          const a = nodes[p.from];
          const b = nodes[p.to];
          if (!a || !b) continue;
          const px = a.x + (b.x - a.x) * p.progress;
          const py = a.y + (b.y - a.y) * p.progress;
          ctx.beginPath();
          ctx.fillStyle = p.color;
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 10;
          ctx.arc(px, py, 2.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
          nextPulses.push(p);
        }
        pulses = nextPulses;
      }

      // Draw glowing wire nodes
      for (const n of nodes) {
        const pulse = prefersReduced
          ? 1
          : 0.85 + 0.25 * Math.sin(time * 0.0022 + n.pulsePhase);
        const r = n.radius * pulse;

        // Soft outer halo
        ctx.beginPath();
        ctx.fillStyle = NODE_COLORS[n.hue].replace(/0\.\d+\)$/, "0.18)");
        ctx.arc(n.x, n.y, r * 3.1, 0, Math.PI * 2);
        ctx.fill();

        // Crisp core
        ctx.beginPath();
        ctx.fillStyle = NODE_COLORS[n.hue];
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (pointer.active) {
        ctx.beginPath();
        ctx.fillStyle = "rgba(99, 102, 241, 0.22)";
        ctx.arc(pointer.x, pointer.y, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const loop = (time: number) => {
      if (!running) return;
      drawFrame(time);
      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(loop);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };

    const onPointerLeave = () => {
      pointer.active = false;
    };

    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        window.cancelAnimationFrame(rafId);
      } else if (!prefersReduced) {
        running = true;
        rafId = window.requestAnimationFrame(loop);
      }
    };

    resize();
    if (prefersReduced) {
      drawFrame(0);
    } else {
      rafId = window.requestAnimationFrame(loop);
    }

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      running = false;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Colorful multi-hue ambient gradient canvas (non-white vibrant atmosphere) */}
      <div className="cc-colorful-aurora absolute inset-0" />
      {/* Subtle architectural grid underlay */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(23,63,50,0.045)_1px,transparent_1px),linear-gradient(to_bottom,rgba(99,102,241,0.045)_1px,transparent_1px)] bg-[size:44px_44px]" />
      {/* Soft floating color orbs */}
      <div className="cc-orb-a absolute -left-24 -top-24 h-[420px] w-[420px] rounded-full bg-[radial-gradient(circle,rgba(14,165,233,0.34),transparent_68%)] blur-2xl" />
      <div className="cc-orb-b absolute -right-20 top-[14%] h-[460px] w-[460px] rounded-full bg-[radial-gradient(circle,rgba(200,30,43,0.22),transparent_68%)] blur-2xl" />
      <div className="cc-orb-c absolute bottom-[-110px] left-[22%] h-[460px] w-[460px] rounded-full bg-[radial-gradient(circle,rgba(16,185,129,0.30),transparent_68%)] blur-2xl" />
      <div className="cc-orb-d absolute bottom-[8%] right-[12%] h-[380px] w-[380px] rounded-full bg-[radial-gradient(circle,rgba(245,158,11,0.25),transparent_68%)] blur-2xl" />
      {/* Interactive animated wire / node mesh */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full opacity-95"
      />
    </div>
  );
}

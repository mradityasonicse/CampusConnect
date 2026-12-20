"use client";

import { useMemo, useState } from "react";
import { TrendingUp, Users } from "lucide-react";

import type { OwnerUserGrowthPoint } from "@/lib/types";

type RangeKey = "7d" | "30d" | "90d" | "1y";

export function TotalUsersGraph({
  data,
}: {
  data: Record<RangeKey, OwnerUserGrowthPoint[]>;
}) {
  const [range, setRange] = useState<RangeKey>("7d");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const { maxVal, minVal, growthPct, latest, areaPath, linePath, coords } =
    useMemo(() => {
      const points = data[range] ?? [];
      if (points.length === 0) {
        return {
          maxVal: 100,
          minVal: 0,
          growthPct: 0,
          latest: null as OwnerUserGrowthPoint | null,
          areaPath: "",
          linePath: "",
          coords: [] as Array<{ x: number; y: number; p: OwnerUserGrowthPoint }>,
        };
      }
      const totals = points.map((p) => p.total);
      const max = Math.max(...totals);
      const min = Math.min(...totals);
      const paddedMax = Math.ceil(max * 1.12);
      const paddedMin = Math.max(0, Math.floor(min * 0.85));
      const span = Math.max(1, paddedMax - paddedMin);

      const width = 640;
      const height = 220;
      const padX = 24;
      const padY = 20;
      const innerW = width - padX * 2;
      const innerH = height - padY * 2;

      const mapped = points.map((p, idx) => {
        const x =
          points.length === 1
            ? width / 2
            : padX + (idx / (points.length - 1)) * innerW;
        const y = padY + (1 - (p.total - paddedMin) / span) * innerH;
        return { x, y, p };
      });

      const line = mapped
        .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
        .join(" ");
      const area = `${line} L ${mapped[mapped.length - 1].x.toFixed(1)} ${(height - padY).toFixed(1)} L ${mapped[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

      const firstTotal = points[0].total;
      const lastTotal = points[points.length - 1].total;
      const pct =
        firstTotal > 0
          ? Math.round(((lastTotal - firstTotal) / firstTotal) * 1000) / 10
          : 0;

      return {
        maxVal: paddedMax,
        minVal: paddedMin,
        growthPct: pct,
        latest: points[points.length - 1],
        areaPath: area,
        linePath: line,
        coords: mapped,
      };
    }, [data, range]);

  const activePoint =
    hoveredIdx !== null && coords[hoveredIdx]
      ? coords[hoveredIdx].p
      : latest;

  return (
    <section className="editorial-card rounded-2xl p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#4338ca]">
            <Users className="h-3.5 w-3.5" />
            Total Users Growth &amp; Breakdown
          </p>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-3">
            <h2 className="font-serif text-4xl text-[#0f2920]">
              {activePoint ? activePoint.total.toLocaleString() : "0"}
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-emerald-900">
              <TrendingUp className="h-3.5 w-3.5" />+{growthPct}% ({range})
            </span>
          </div>
          {activePoint && (
            <p className="mt-1 text-xs text-[#2c433a]">
              <strong>{activePoint.label}:</strong>{" "}
              {activePoint.students.toLocaleString()} Students &middot;{" "}
              {activePoint.teachers} Teachers &middot; {activePoint.admins}{" "}
              Admins
            </p>
          )}
        </div>

        <div
          className="flex items-center gap-1 rounded-full border border-[#4338ca]/15 bg-white/80 p-1"
          role="group"
          aria-label="Chart range"
        >
          {(["7d", "30d", "90d", "1y"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setRange(r);
                setHoveredIdx(null);
              }}
              className={`rounded-full px-3 py-1 font-mono text-[11px] font-semibold uppercase transition-colors ${
                range === r
                  ? "bg-gradient-to-r from-[#4338ca] to-[#0f766e] text-white"
                  : "text-[#2c433a] hover:bg-indigo-50"
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive SVG Area Chart */}
      <div className="mt-5 w-full overflow-x-auto">
        <svg
          viewBox="0 0 640 235"
          className="h-56 w-full min-w-[340px]"
          role="img"
          aria-label="Total users growth line chart"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <linearGradient id="ccUsersFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#4f46e5" stopOpacity="0.34" />
              <stop offset="55%" stopColor="#0ea5e9" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="ccUsersStroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#4338ca" />
              <stop offset="50%" stopColor="#0284c7" />
              <stop offset="100%" stopColor="#10b981" />
            </linearGradient>
          </defs>

          {/* Horizontal gridlines */}
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = 20 + t * 180;
            const val = Math.round(maxVal - t * (maxVal - minVal));
            return (
              <g key={t}>
                <line
                  x1="24"
                  y1={y}
                  x2="616"
                  y2={y}
                  stroke="rgba(15, 41, 32, 0.1)"
                  strokeDasharray="4 4"
                />
                <text
                  x="22"
                  y={y - 4}
                  fontSize="9"
                  fill="#4b6158"
                  textAnchor="start"
                  className="font-mono"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {areaPath && <path d={areaPath} fill="url(#ccUsersFill)" />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="url(#ccUsersStroke)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {coords.map((c, idx) => {
            const active = hoveredIdx === idx || (hoveredIdx === null && idx === coords.length - 1);
            return (
              <g
                key={c.p.label}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onClick={() => setHoveredIdx(idx)}
              >
                <rect
                  x={c.x - 24}
                  y={0}
                  width={48}
                  height={230}
                  fill="transparent"
                />
                {active && (
                  <line
                    x1={c.x}
                    y1={20}
                    x2={c.x}
                    y2={200}
                    stroke="#4f46e5"
                    strokeOpacity="0.35"
                    strokeWidth="1.5"
                    strokeDasharray="3 3"
                  />
                )}
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={active ? 6 : 4}
                  fill="#ffffff"
                  stroke={active ? "#c81e2b" : "#4338ca"}
                  strokeWidth={active ? 3 : 2}
                />
                <text
                  x={c.x}
                  y="224"
                  fontSize="10"
                  fill={active ? "#0f2920" : "#4b6158"}
                  fontWeight={active ? "700" : "400"}
                  textAnchor="middle"
                  className="font-mono"
                >
                  {c.p.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Role Distribution Stacked Bar */}
      {activePoint && (
        <div className="mt-4 space-y-2 border-t border-[#14523e]/12 pt-4">
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-200/70">
            <div
              className="bg-gradient-to-r from-[#0ea5e9] to-[#4338ca]"
              style={{
                width: `${(activePoint.students / Math.max(1, activePoint.total)) * 100}%`,
              }}
              title="Students"
            />
            <div
              className="bg-[#10b981]"
              style={{
                width: `${(activePoint.teachers / Math.max(1, activePoint.total)) * 100}%`,
              }}
              title="Teachers"
            />
            <div
              className="bg-[#c81e2b]"
              style={{
                width: `${(activePoint.admins / Math.max(1, activePoint.total)) * 100}%`,
              }}
              title="Admins & Owners"
            />
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#2c433a]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#4338ca]" />
              Students ({activePoint.students.toLocaleString()})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#10b981]" />
              Teachers ({activePoint.teachers})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#c81e2b]" />
              Admins &amp; Owners ({activePoint.admins})
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

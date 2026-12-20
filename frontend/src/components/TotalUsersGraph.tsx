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
          <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wider text-slate-500">
            <Users className="h-3.5 w-3.5" />
            Total Users Growth &amp; Breakdown
          </p>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-3">
            <h2 className="font-serif text-4xl text-slate-900">
              {activePoint ? activePoint.total.toLocaleString() : "0"}
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-xs font-medium text-slate-800">
              <TrendingUp className="h-3.5 w-3.5" />+{growthPct}% ({range})
            </span>
          </div>
          {activePoint && (
            <p className="mt-1 text-xs text-slate-600">
              <strong>{activePoint.label}:</strong>{" "}
              {activePoint.students.toLocaleString()} Students &middot;{" "}
              {activePoint.teachers} Teachers &middot; {activePoint.admins}{" "}
              Admins
            </p>
          )}
        </div>

        <div
          className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 p-1"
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
              className={`rounded-full px-3 py-1 font-mono text-[11px] font-medium uppercase transition-colors ${
                range === r
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-white hover:text-slate-900"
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
              <stop offset="0%" stopColor="#0f172a" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#0f172a" stopOpacity="0.01" />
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
                  stroke="rgba(15, 23, 42, 0.08)"
                  strokeDasharray="4 4"
                />
                <text
                  x="22"
                  y={y - 4}
                  fontSize="9"
                  fill="#64748b"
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
              stroke="#0f172a"
              strokeWidth="2.25"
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
                    stroke="#0f172a"
                    strokeOpacity="0.2"
                    strokeWidth="1.25"
                    strokeDasharray="3 3"
                  />
                )}
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={active ? 5 : 3.5}
                  fill={active ? "#0f172a" : "#ffffff"}
                  stroke="#0f172a"
                  strokeWidth={2}
                />
                <text
                  x={c.x}
                  y="224"
                  fontSize="10"
                  fill={active ? "#0f172a" : "#64748b"}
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
        <div className="mt-4 space-y-2 border-t border-slate-200/80 pt-4">
          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="bg-slate-900"
              style={{
                width: `${(activePoint.students / Math.max(1, activePoint.total)) * 100}%`,
              }}
              title="Students"
            />
            <div
              className="bg-slate-500"
              style={{
                width: `${(activePoint.teachers / Math.max(1, activePoint.total)) * 100}%`,
              }}
              title="Teachers"
            />
            <div
              className="bg-slate-300"
              style={{
                width: `${(activePoint.admins / Math.max(1, activePoint.total)) * 100}%`,
              }}
              title="Admins & Owners"
            />
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-900" />
              Students ({activePoint.students.toLocaleString()})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-500" />
              Teachers ({activePoint.teachers})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
              Admins &amp; Owners ({activePoint.admins})
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

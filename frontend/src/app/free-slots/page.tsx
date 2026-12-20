"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, CalendarClock, Clock, MapPin, RefreshCw } from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { SignedInGate } from "@/components/SignedInGate";
import { api } from "@/lib/api";
import type {
  DayOfWeek,
  PublicCampusScheduleSlot,
  PublicCampusTimetableOverview,
  PublicTaxonomyCatalog,
} from "@/lib/types";

const DAY_LABELS: Record<DayOfWeek, string> = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun",
};

const DAY_FULL: Record<DayOfWeek, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

function currentCampusDay(): { day: DayOfWeek; isSunday: boolean } {
  const jsDay = new Date().getDay();
  if (jsDay === 0) return { day: "mon", isSunday: true };
  const map: DayOfWeek[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  return { day: map[jsDay] ?? "mon", isSunday: false };
}

function fmtTime(val: string): string {
  return val.slice(0, 5);
}

export default function FreeSlotsPage() {
  const { previewMode } = useAuth();
  const initialDay = useMemo(() => currentCampusDay(), []);
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(initialDay.day);
  const [department, setDepartment] = useState<string>("");
  const [taxonomy, setTaxonomy] = useState<PublicTaxonomyCatalog | null>(null);
  const [overview, setOverview] = useState<PublicCampusTimetableOverview | null>(
    null
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getPublicTaxonomy()
      .then((data) => setTaxonomy(data))
      .catch(() => setTaxonomy(null));
  }, [previewMode]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getCampusTimetableOverview({
        day_of_week: selectedDay,
        department: department || undefined,
      });
      setOverview(data);
    } catch (err) {
      setOverview(null);
      setError(
        err instanceof Error ? err.message : "Could not load free slots right now."
      );
    } finally {
      setLoading(false);
    }
  }, [selectedDay, department]);

  useEffect(() => {
    void loadData();
  }, [loadData, previewMode]);

  const operatingDays: DayOfWeek[] = overview?.operating_days ?? [
    "mon",
    "tue",
    "wed",
    "thu",
    "fri",
    "sat",
  ];

  const groupedByTime = useMemo(() => {
    const groups = new Map<string, PublicCampusScheduleSlot[]>();
    for (const slot of overview?.free_slots ?? []) {
      const key = `${fmtTime(slot.start_time)} – ${fmtTime(slot.end_time)}`;
      const existing = groups.get(key) ?? [];
      existing.push(slot);
      groups.set(key, existing);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [overview]);

  return (
    <SignedInGate title="Sign in to view Faculty Free Slots">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-12">
      <Breadcrumbs items={[{ label: "Student Portal", href: "/student" }, { label: "Free Slots" }]} />
      <div className="editorial-card rounded-[12px] p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#a8d8c4] px-2.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#181d26]">
              <CalendarClock className="h-3.5 w-3.5 shrink-0" />
              Student Portal &middot; Free Slots
            </p>
            <h1 className="mt-3 text-3xl font-normal tracking-tight text-[#181d26] sm:text-4xl">
              Faculty Free Slots &amp; Office Hours
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#333840]">
              Find published free periods and office hours by day and department.
              Building and room numbers appear when faculty assign a location.
              {initialDay.isSunday &&
                " Campus is closed today (Sunday), so Monday is selected by default."}
            </p>
          </div>
          <Link
            href="/timetables"
            className="btn-press rounded-[10px] border border-[#dddddd] bg-white px-4 py-2 text-sm font-medium text-[#181d26] hover:bg-[#f8fafc]"
          >
            View Full Timetables &rarr;
          </Link>
        </div>

        <div className="mt-6 flex flex-col gap-3 border-t border-[#dddddd] pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div
            className="flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
            role="group"
            aria-label="Filter by day"
          >
            {operatingDays.map((day) => {
              const active = day === selectedDay;
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedDay(day)}
                  className={`btn-press shrink-0 rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                    active
                      ? "bg-[#173f32] text-[#faf8f1]"
                      : "border border-[#173f32]/20 bg-white text-[#35463c] hover:bg-[#e4ebdf] hover:text-[#123527]"
                  }`}
                >
                  {DAY_LABELS[day]}
                </button>
              );
            })}
          </div>

          <div className="w-full sm:w-auto">
            <label htmlFor="free-dept" className="sr-only">
              Filter by department
            </label>
            <select
              id="free-dept"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="h-10 w-full min-w-0 rounded-full border border-[#173f32]/20 bg-white px-4 text-sm text-[#123527] sm:min-w-[200px]"
            >
              <option value="">All departments</option>
              {taxonomy?.departments.map((d) => (
                <option key={d.id} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <section className="mt-6" aria-live="polite">
        {loading ? (
          <div className="grid grid-cols-1 gap-4">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="editorial-card h-28 animate-pulse rounded-[12px] bg-[#f8fafc]"
              />
            ))}
          </div>
        ) : error ? (
          <div className="editorial-card rounded-[12px] p-8 text-center">
            <AlertCircle className="mx-auto h-8 w-8 text-[#aa2d00]" />
            <h2 className="mt-3 text-xl font-medium text-[#181d26]">
              Couldn&apos;t load free slots
            </h2>
            <p className="mt-1 text-sm text-[#41454d]">{error}</p>
            <button
              type="button"
              onClick={() => void loadData()}
              className="btn-press mt-4 inline-flex items-center gap-2 rounded-[10px] bg-[#181d26] px-4 py-2 text-sm font-medium text-white"
            >
              <RefreshCw className="h-4 w-4" />
              Try again
            </button>
          </div>
        ) : groupedByTime.length === 0 ? (
          <div className="editorial-card rounded-[12px] p-10 text-center">
            <Clock className="mx-auto h-8 w-8 text-[#9297a0]" />
            <h2 className="mt-3 text-xl font-medium text-[#181d26]">
              No published free slots on {DAY_FULL[selectedDay]}
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-[#41454d]">
              {department
                ? `No free periods or office hours are published for ${department} on ${DAY_FULL[selectedDay]}.`
                : `Faculty have not published free periods or office hours for ${DAY_FULL[selectedDay]} yet.`}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              {department && (
                <button
                  type="button"
                  onClick={() => setDepartment("")}
                  className="btn-press rounded-[10px] border border-[#dddddd] bg-white px-4 py-2 text-sm font-medium text-[#181d26]"
                >
                  Clear department filter
                </button>
              )}
              <Link
                href="/directory"
                className="btn-press rounded-[10px] bg-[#181d26] px-4 py-2 text-sm font-medium text-white"
              >
                Browse Teacher Directory
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {groupedByTime.map(([timeWindow, slots]) => (
              <div
                key={timeWindow}
                className="editorial-card grid grid-cols-1 gap-4 rounded-[12px] p-5 sm:grid-cols-[160px_1fr] sm:items-start sm:p-6"
              >
                <div className="font-mono text-sm font-semibold text-[#181d26]">
                  <span className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#f5e9d4] px-2.5 py-1">
                    <Clock className="h-3.5 w-3.5 text-[#aa2d00]" />
                    {timeWindow}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {slots.map((slot) => {
                    const roomLabel =
                      slot.room_public_label || slot.room_code || null;
                    return (
                      <Link
                        key={slot.entry_id}
                        href={`/teachers/${slot.teacher_id}`}
                        className="group rounded-[10px] border border-[#dddddd] bg-white p-3.5 transition-colors hover:border-[#181d26] hover:bg-[#f8fafc]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-semibold text-[#181d26] group-hover:text-[#1b61c9]">
                            {slot.teacher_full_name}
                          </span>
                          <span className="shrink-0 rounded-[5px] bg-[#a8d8c4] px-2 py-0.5 font-mono text-[10px] uppercase text-[#181d26]">
                            {slot.entry_type === "office_hour"
                              ? "Office Hr"
                              : "Free"}
                          </span>
                        </div>
                        {slot.department && (
                          <p className="mt-1 truncate text-xs text-[#41454d]">
                            {slot.department}
                          </p>
                        )}
                        {(slot.building_name || roomLabel) && (
                          <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#181d26]">
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#aa2d00]" />
                            {[slot.building_name, roomLabel]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      </div>
    </SignedInGate>
  );
}

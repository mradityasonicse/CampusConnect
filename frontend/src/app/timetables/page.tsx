"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, Calendar, MapPin, RefreshCw } from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { SignedInGate } from "@/components/SignedInGate";
import { TimetableScheduleView } from "@/components/TimetableScheduleView";
import { api } from "@/lib/api";
import type {
  DayOfWeek,
  PublicCampusTimetableOverview,
  PublicTaxonomyCatalog,
  PublicTeacherTimetable,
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

export default function TimetablesHubPage() {
  const { previewMode } = useAuth();
  const initialDay = useMemo(() => currentCampusDay(), []);
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(initialDay.day);
  const [department, setDepartment] = useState<string>("");
  const [taxonomy, setTaxonomy] = useState<PublicTaxonomyCatalog | null>(null);
  const [overview, setOverview] = useState<PublicCampusTimetableOverview | null>(
    null
  );
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>("");
  const [teacherTimetable, setTeacherTimetable] =
    useState<PublicTeacherTimetable | null>(null);
  const [loadingOverview, setLoadingOverview] = useState<boolean>(true);
  const [loadingTeacher, setLoadingTeacher] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getPublicTaxonomy()
      .then((data) => setTaxonomy(data))
      .catch(() => setTaxonomy(null));
  }, [previewMode]);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    setError(null);
    try {
      const data = await api.getCampusTimetableOverview({
        day_of_week: selectedDay,
        department: department || undefined,
      });
      setOverview(data);
      setSelectedTeacherId((current) => {
        if (current && data.teachers.some((t) => t.id === current)) {
          return current;
        }
        return data.teachers[0]?.id ?? "";
      });
    } catch (err) {
      setOverview(null);
      setError(
        err instanceof Error
          ? err.message
          : "Could not load campus timetables right now."
      );
    } finally {
      setLoadingOverview(false);
    }
  }, [selectedDay, department]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, previewMode]);

  useEffect(() => {
    if (!selectedTeacherId) {
      setTeacherTimetable(null);
      return;
    }
    let cancelled = false;
    setLoadingTeacher(true);
    api
      .getTeacherTimetable(selectedTeacherId)
      .then((tt) => {
        if (!cancelled) setTeacherTimetable(tt);
      })
      .catch(() => {
        if (!cancelled) setTeacherTimetable(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingTeacher(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedTeacherId, previewMode]);

  const operatingDays: DayOfWeek[] = overview?.operating_days ?? [
    "mon",
    "tue",
    "wed",
    "thu",
    "fri",
    "sat",
  ];

  return (
    <SignedInGate title="Sign in to view Campus Timetables">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-12">
      <Breadcrumbs items={[{ label: "Student Portal", href: "/student" }, { label: "Timetables" }]} />
      <div className="editorial-card rounded-[12px] p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#f5e9d4] px-2.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider text-[#181d26]">
              <Calendar className="h-3.5 w-3.5 text-[#aa2d00]" />
              Public Timetables Hub &middot; Read-Only
            </p>
            <h1 className="mt-3 text-3xl font-normal tracking-tight text-[#181d26] sm:text-4xl">
              Campus Classes &amp; Weekly Timetables
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#333840]">
              Review scheduled classes with building and room numbers for any
              operating day, or pick a faculty member to view their full weekly
              timetable. Private contact details remain protected.
            </p>
          </div>
          <Link
            href="/free-slots"
            className="btn-press rounded-[10px] border border-[#dddddd] bg-white px-4 py-2 text-sm font-medium text-[#181d26] hover:bg-[#f8fafc]"
          >
            See Free Slots &rarr;
          </Link>
        </div>

        <div className="mt-6 flex flex-col gap-3 border-t border-[#dddddd] pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div
            className="flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0"
            role="group"
            aria-label="Choose day"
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
                      : "border border-[#173f32]/20 bg-white text-[#35463c] hover:bg-[#e4ebdf]"
                  }`}
                >
                  {DAY_LABELS[day]}
                </button>
              );
            })}
          </div>

          <label htmlFor="tt-dept" className="sr-only">
            Filter by department
          </label>
          <select
            id="tt-dept"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="h-10 w-full min-w-0 rounded-full border border-[#173f32]/20 bg-white px-4 text-sm text-[#123527] sm:w-auto sm:min-w-[200px]"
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

      {/* Scheduled Classes for Selected Day */}
      <section className="editorial-card mt-6 rounded-[12px] p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xl font-medium text-[#181d26]">
            {DAY_FULL[selectedDay]}&apos;s Scheduled Classes
          </h2>
          {overview && (
            <span className="font-mono text-xs text-[#41454d]">
              {overview.classes.length} class
              {overview.classes.length === 1 ? "" : "es"} &middot;{" "}
              {overview.free_slots.length} free slot
              {overview.free_slots.length === 1 ? "" : "s"}
            </span>
          )}
        </div>

        {loadingOverview ? (
          <div className="mt-4 h-36 animate-pulse rounded-[10px] bg-[#f8fafc]" />
        ) : error ? (
          <div className="mt-4 rounded-[10px] border border-red-200 bg-red-50 p-6 text-center">
            <AlertCircle className="mx-auto h-6 w-6 text-[#aa2d00]" />
            <p className="mt-2 text-sm text-red-900">{error}</p>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="btn-press mt-3 inline-flex items-center gap-1.5 rounded-[8px] bg-[#181d26] px-3.5 py-1.5 text-xs font-medium text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        ) : !overview || overview.classes.length === 0 ? (
          <p className="mt-4 rounded-[10px] border border-dashed border-[#dddddd] bg-[#f8fafc] p-6 text-center text-sm text-[#41454d]">
            No published classes scheduled on {DAY_FULL[selectedDay]}
            {department ? ` for ${department}` : ""}.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-[10px] border border-[#dddddd]">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead className="bg-[#181d26] text-xs uppercase tracking-wider text-white">
                <tr>
                  <th className="px-4 py-3 font-medium">Time</th>
                  <th className="px-4 py-3 font-medium">Subject &amp; Class</th>
                  <th className="px-4 py-3 font-medium">Building &amp; Room</th>
                  <th className="px-4 py-3 font-medium">Teacher</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#dddddd] bg-white">
                {overview.classes.map((slot) => {
                  const roomLabel =
                    slot.room_public_label || slot.room_code || "—";
                  return (
                    <tr key={slot.entry_id} className="hover:bg-[#f8fafc]">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-[#181d26]">
                        {fmtTime(slot.start_time)} – {fmtTime(slot.end_time)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#181d26]">
                          {slot.subject_name || slot.entry_type}
                        </p>
                        {(slot.class_course || slot.class_section) && (
                          <p className="text-xs text-[#41454d]">
                            {[slot.class_course, slot.class_section]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#f8fafc] px-2.5 py-1 text-xs font-medium text-[#181d26]">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#aa2d00]" />
                          {[slot.building_name, roomLabel]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <Link
                          href={`/teachers/${slot.teacher_id}`}
                          className="font-medium text-[#1b61c9] hover:underline"
                        >
                          {slot.teacher_full_name}
                        </Link>
                        {slot.department && (
                          <p className="text-xs text-[#41454d]">
                            {slot.department}
                          </p>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Individual Teacher Weekly Timetable Picker */}
      <section className="mt-8">
        <div className="editorial-card flex flex-wrap items-center justify-between gap-4 rounded-[12px] p-5 sm:p-6">
          <div>
            <h2 className="text-xl font-medium text-[#181d26]">
              Inspect a Teacher&apos;s Weekly Timetable
            </h2>
            <p className="mt-0.5 text-sm text-[#41454d]">
              Select any published faculty member to load their full weekly grid.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="teacher-picker" className="sr-only">
              Select teacher
            </label>
            <select
              id="teacher-picker"
              value={selectedTeacherId}
              onChange={(e) => setSelectedTeacherId(e.target.value)}
              className="h-10 min-w-[240px] rounded-[8px] border border-[#dddddd] bg-white px-3 text-sm text-[#181d26]"
            >
              {overview?.teachers.length ? (
                overview.teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name}
                    {t.department ? ` — ${t.department}` : ""}
                  </option>
                ))
              ) : (
                <option value="">No published teachers available</option>
              )}
            </select>
            {selectedTeacherId && (
              <Link
                href={`/teachers/${selectedTeacherId}`}
                className="btn-press rounded-[8px] bg-[#181d26] px-4 py-2 text-sm font-medium text-white"
              >
                Full Profile
              </Link>
            )}
          </div>
        </div>

        {loadingTeacher ? (
          <div className="editorial-card mt-4 h-48 animate-pulse rounded-[12px] bg-[#f8fafc]" />
        ) : teacherTimetable ? (
          <TimetableScheduleView timetable={teacherTimetable} />
        ) : null}
      </section>
      </div>
    </SignedInGate>
  );
}

"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Clock,
  LayoutGrid,
  List,
  MapPin,
} from "lucide-react";

import type {
  DayOfWeek,
  PublicTeacherTimetable,
  PublicTimetableSlot,
} from "@/lib/types";

const DAY_LABELS: Record<DayOfWeek, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

const DAY_SHORT: Record<DayOfWeek, string> = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun",
};

const ENTRY_TYPE_LABELS: Record<string, string> = {
  lecture: "Lecture",
  lab: "Lab",
  tutorial: "Tutorial",
  office_hour: "Office Hour",
  free_period: "Free Period",
  break: "Break",
  other: "Session",
};

function fmtTime(val: string): string {
  // Expect HH:MM:SS or HH:MM
  return val.slice(0, 5);
}

function SlotCard({ slot }: { slot: PublicTimetableSlot }) {
  const isNonTeaching =
    slot.entry_type === "free_period" || slot.entry_type === "break";
  const activeException = slot.exceptions[0] ?? null;
  const isCancelled =
    activeException?.exception_type === "cancelled" ||
    activeException?.exception_type === "holiday";

  const roomLabel =
    slot.room_public_label ||
    (slot.room_code ? `Room ${slot.room_code}` : null);
  const buildingLabel = slot.building_name
    ? slot.building_code
      ? `${slot.building_name} (${slot.building_code})`
      : slot.building_name
    : null;

  return (
    <div
      className={`rounded-xl border p-3.5 text-left transition-colors ${
        isCancelled
          ? "border-red-200 bg-red-50/70"
          : isNonTeaching
            ? "border-dashed border-[var(--border-hairline)] bg-[#f7f5f0]/80"
            : "border-[var(--border-hairline)] bg-white"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[var(--ink-primary)]">
          <Clock className="h-3.5 w-3.5 text-[var(--accent-cobalt)]" />
          {fmtTime(slot.start_time)} – {fmtTime(slot.end_time)}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${
            isNonTeaching
              ? "bg-slate-200/80 text-slate-700"
              : "bg-emerald-50 text-emerald-900"
          }`}
        >
          {ENTRY_TYPE_LABELS[slot.entry_type] ?? slot.entry_type}
        </span>
      </div>

      <p
        className={`mt-2 text-sm font-semibold ${
          isCancelled
            ? "line-through text-red-900"
            : "text-[var(--ink-primary)]"
        }`}
      >
        {slot.subject_name ||
          (isNonTeaching
            ? ENTRY_TYPE_LABELS[slot.entry_type]
            : "Scheduled Session")}
      </p>

      {(slot.class_course || slot.class_section) && (
        <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
          {[slot.class_course, slot.class_section].filter(Boolean).join(" · ")}
        </p>
      )}

      {!isNonTeaching && (buildingLabel || roomLabel) && (
        <div className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[#f7f5f0] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]">
          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-terracotta)]" />
          <div>
            <span className="font-medium">{buildingLabel}</span>
            {buildingLabel && roomLabel && " · "}
            <span className="font-mono font-semibold">{roomLabel}</span>
            {slot.room_type && slot.room_type !== "other" && (
              <span className="ml-1.5 font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                ({slot.room_type})
              </span>
            )}
          </div>
        </div>
      )}

      {slot.needs_location_review && (
        <div className="mt-2 flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          Location flagged for review by campus administration
        </div>
      )}

      {slot.exceptions.length > 0 && (
        <div className="mt-2 space-y-1">
          {slot.exceptions.map((ex) => (
            <div
              key={ex.exception_id}
              className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950"
            >
              <span className="font-mono font-semibold uppercase">
                {ex.exception_type}
              </span>{" "}
              ({ex.exception_date})
              {ex.replacement_building_name && ex.replacement_room_code && (
                <span>
                  {" "}
                  &rarr; {ex.replacement_building_name} ·{" "}
                  {ex.replacement_room_public_label || ex.replacement_room_code}
                </span>
              )}
              {ex.replacement_start_time && ex.replacement_end_time && (
                <span>
                  {" "}
                  @ {fmtTime(ex.replacement_start_time)}–
                  {fmtTime(ex.replacement_end_time)}
                </span>
              )}
              {ex.public_note && <p className="mt-0.5">{ex.public_note}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function TimetableScheduleView({
  timetable,
}: {
  timetable: PublicTeacherTimetable;
}) {
  const days: DayOfWeek[] =
    timetable.operating_days.length > 0
      ? timetable.operating_days
      : ["mon", "tue", "wed", "thu", "fri", "sat"];
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(days[0] ?? "mon");

  if (!timetable.has_published_timetable || timetable.slots.length === 0) {
    return (
      <section
        aria-label="Published Weekly Timetable"
        className="editorial-card mt-6 rounded-2xl p-8 text-center"
      >
        <Calendar className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
        <h2 className="mt-3 font-serif text-2xl text-[var(--ink-primary)]">
          Timetable not available
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          This faculty member has not published a weekly teaching timetable yet.
        </p>
      </section>
    );
  }

  const byDay = days.reduce<Record<DayOfWeek, PublicTimetableSlot[]>>(
    (acc, d) => {
      acc[d] = timetable.slots.filter((s) => s.day_of_week === d);
      return acc;
    },
    { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] }
  );

  return (
    <section
      aria-label="Published Weekly Timetable"
      className="editorial-card mt-6 overflow-hidden rounded-2xl"
    >
      <div className="flex flex-col justify-between gap-4 border-b border-[var(--border-hairline)] bg-[#f1eee7]/70 px-6 py-5 sm:flex-row sm:items-center sm:px-8">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent-cobalt)]">
            Public Weekly Timetable &middot; {timetable.campus_timezone}
          </p>
          <h2 className="mt-1 font-serif text-2xl text-[var(--ink-primary)]">
            Scheduled Classes &amp; Room Locations
          </h2>
          <p className="mt-0.5 font-mono text-[11px] text-[var(--ink-muted)]">
            Version v{timetable.timetable_version}
            {timetable.last_updated_at
              ? ` · Last updated ${new Date(timetable.last_updated_at).toLocaleString()}`
              : ""}
          </p>
        </div>

        <div
          className="inline-flex rounded-lg border border-[var(--border-hairline)] bg-white p-1"
          role="group"
          aria-label="Timetable layout"
        >
          <button
            type="button"
            onClick={() => setViewMode("grid")}
            aria-pressed={viewMode === "grid"}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
              viewMode === "grid"
                ? "bg-[var(--ink-primary)] text-white"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Weekly Grid
          </button>
          <button
            type="button"
            onClick={() => setViewMode("list")}
            aria-pressed={viewMode === "list"}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
              viewMode === "list"
                ? "bg-[var(--ink-primary)] text-white"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <List className="h-3.5 w-3.5" />
            Day / List
          </button>
        </div>
      </div>

      {/* Mobile day tabs + accessible list view */}
      <div className={viewMode === "list" ? "block p-6 sm:p-8" : "block p-5 lg:hidden"}>
        <div
          className="mb-4 flex flex-wrap gap-1.5"
          role="tablist"
          aria-label="Select day of week"
        >
          {days.map((d) => (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={selectedDay === d}
              onClick={() => setSelectedDay(d)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                selectedDay === d
                  ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-white"
                  : "border-[var(--border-hairline)] bg-white text-[var(--ink-secondary)]"
              }`}
            >
              {DAY_SHORT[d]} ({byDay[d].length})
            </button>
          ))}
        </div>

        <div className="space-y-3" role="tabpanel" aria-label={DAY_LABELS[selectedDay]}>
          <h3 className="font-serif text-xl text-[var(--ink-primary)]">
            {DAY_LABELS[selectedDay]}
          </h3>
          {byDay[selectedDay].length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border-hairline)] p-6 text-center text-xs text-[var(--ink-muted)]">
              No scheduled entries on {DAY_LABELS[selectedDay]}.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {byDay[selectedDay].map((slot) => (
                <SlotCard key={slot.entry_id} slot={slot} />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Desktop Weekly Grid */}
      {viewMode === "grid" && (
        <div className="hidden gap-4 p-6 lg:grid lg:grid-cols-3 xl:grid-cols-6">
          {days.map((d) => (
            <div
              key={d}
              className="flex flex-col rounded-xl border border-[var(--border-hairline)] bg-[#f7f5f0]/60 p-3"
            >
              <div className="mb-3 flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
                <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--ink-primary)]">
                  {DAY_LABELS[d]}
                </h3>
                <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                  {byDay[d].length}
                </span>
              </div>
              <div className="space-y-2.5">
                {byDay[d].length === 0 ? (
                  <p className="py-6 text-center text-[11px] text-[var(--ink-muted)]">
                    No slots
                  </p>
                ) : (
                  byDay[d].map((slot) => (
                    <SlotCard key={slot.entry_id} slot={slot} />
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

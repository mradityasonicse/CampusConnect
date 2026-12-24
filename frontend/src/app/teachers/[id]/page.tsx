"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Building2,
  Calendar,
  Clock,
  GraduationCap,
  MapPin,
  ShieldCheck,
} from "lucide-react";

import { TimetableScheduleView } from "@/components/TimetableScheduleView";
import { api, ApiClientError } from "@/lib/api";
import type {
  PublicTeacherDirectoryItem,
  PublicTeacherTimetable,
  TeacherAvailability,
} from "@/lib/types";

const DAY_SHORT: Record<string, string> = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun",
};

export default function TeacherDetailPage() {
  const params = useParams<{ id: string }>();
  const teacherId = params?.id ?? "";

  const [teacher, setTeacher] = useState<PublicTeacherDirectoryItem | null>(
    null
  );
  const [timetable, setTimetable] = useState<PublicTeacherTimetable | null>(
    null
  );
  const [availability, setAvailability] = useState<TeacherAvailability | null>(
    null
  );
  const [weekDate, setWeekDate] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!teacherId) return;
    let active = true;
    setLoading(true);
    Promise.all([
      api.getTeacher(teacherId),
      api
        .getTeacherTimetable(teacherId, weekDate || undefined)
        .catch(() => null),
      api.getTeacherAvailability(teacherId).catch(() => null),
    ])
      .then(([profileData, ttData, availData]) => {
        if (!active) return;
        setTeacher(profileData);
        setTimetable(ttData);
        setAvailability(availData);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiClientError
            ? err.message
            : "Unable to load this faculty profile."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [teacherId, weekDate]);

  const freeSlots =
    timetable?.slots.filter(
      (s) => s.entry_type === "office_hour" || s.entry_type === "free_period"
    ) ?? [];
  const primaryFreeSlot = freeSlots.find(
    (s) => s.building_name || s.room_public_label || s.room_code
  );
  const sitting = timetable?.free_time_location ?? (primaryFreeSlot
    ? {
        building_name: primaryFreeSlot.building_name,
        building_code: primaryFreeSlot.building_code,
        room_code: primaryFreeSlot.room_code,
        room_label: primaryFreeSlot.room_public_label,
        floor_label: null,
        hours_note: null,
      }
    : null);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        href="/directory"
        className="inline-flex items-center gap-1.5 rounded-full bg-white/75 px-3.5 py-1.5 text-sm font-medium text-[#173f32] shadow-sm backdrop-blur-sm hover:bg-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Faculty Directory
      </Link>

      {loading ? (
        <div className="editorial-card mt-6 h-80 animate-pulse rounded-xl p-8" />
      ) : error || !teacher ? (
        <div className="editorial-card mt-6 rounded-xl p-8 text-center">
          <h1 className="font-serif text-3xl text-[var(--ink-primary)]">
            Faculty profile unavailable
          </h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            {error ||
              "This profile may be unpublished, suspended, or not yet approved."}
          </p>
        </div>
      ) : (
        <>
          <article className="editorial-card mt-6 overflow-hidden rounded-2xl">
            <div className="border-b border-[#c8d2bd]/80 bg-[#edf1e6]/80 px-6 py-8 sm:px-8">
              <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-5">
                  {teacher.photo_url ? (
                    <Image
                      src={teacher.photo_url}
                      alt={teacher.full_name}
                      width={80}
                      height={80}
                      className="h-20 w-20 rounded-full border-2 border-white object-cover shadow-sm"
                    />
                  ) : (
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-[#173f32] font-serif text-3xl text-white shadow-sm">
                      {teacher.full_name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#fffdf8]/92 px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-[#4a584b] shadow-sm">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Verified Rungta Faculty
                    </span>
                    {availability && availability.status !== "unspecified" && (
                      <span
                        className={`ml-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider shadow-sm ${
                          availability.status === "available"
                            ? "bg-emerald-100 text-emerald-900"
                            : availability.status === "in_class"
                              ? "bg-sky-100 text-sky-900"
                              : availability.status === "busy"
                                ? "bg-amber-100 text-amber-900"
                                : "bg-rose-100 text-rose-900"
                        }`}
                      >
                        {availability.status.replace("_", " ")}
                      </span>
                    )}
                    {availability &&
                      availability.status !== "unspecified" &&
                      availability.note && (
                        <p className="mt-1.5 text-xs font-medium text-[#173f32]">
                          Live note: {availability.note}
                        </p>
                      )}
                    <h1 className="mt-2 font-serif text-4xl leading-tight text-[#173f32] sm:text-5xl">
                      {teacher.full_name}
                    </h1>
                    <p className="mt-1 text-base text-[#4a584b]">
                      {[teacher.designation, teacher.department]
                        .filter(Boolean)
                        .join(" · ") || "Faculty"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 rounded-full bg-[#fffdf8]/90 px-3.5 py-1.5 font-mono text-xs text-[#222e26] shadow-sm">
                  <Building2 className="h-4 w-4 text-[#222e26]" />
                  {teacher.campus_name}
                </div>
              </div>
            </div>

            {/* Dedicated Free-Time Sitting Building Card */}
            <div className="border-b border-[#c8d2bd]/80 bg-[#edf1e6]/90 px-6 py-5 sm:px-8">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#173f32] text-white shadow-sm">
                    <MapPin className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#222e26]">
                      Default Cabin &amp; Free-Time Sitting Location
                    </p>
                    {sitting &&
                    (sitting.building_name ||
                      sitting.room_label ||
                      sitting.room_code) ? (
                      <>
                        <p className="mt-0.5 text-lg font-semibold text-[#173f32]">
                          {sitting.building_name || "Assigned Building"}
                          {sitting.building_code
                            ? ` (${sitting.building_code})`
                            : ""}
                          {(sitting.room_label || sitting.room_code) && (
                            <span className="ml-2 rounded-md bg-[#fffdf8]/92 px-2 py-0.5 font-mono text-sm font-semibold text-[#222e26] shadow-sm">
                              {sitting.room_label || sitting.room_code}
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 text-xs text-[#4a584b]">
                          {[
                            sitting.floor_label,
                            sitting.hours_note,
                            !sitting.hours_note && freeSlots.length > 0
                              ? `${freeSlots.length} published free-time / office-hour slot${freeSlots.length === 1 ? "" : "s"} below`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") ||
                            "Available during published office hours & free periods."}
                        </p>
                      </>
                    ) : (
                      <p className="mt-0.5 text-sm text-[#4a584b]">
                        Default cabin has not been specified by this faculty
                        member yet.
                      </p>
                    )}
                  </div>
                </div>

                {freeSlots.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 sm:max-w-xs sm:justify-end">
                    {freeSlots.slice(0, 4).map((slot) => (
                      <span
                        key={slot.entry_id}
                        className="inline-flex items-center gap-1 rounded-full bg-[#fffdf8]/92 px-2.5 py-1 font-mono text-[11px] font-medium text-[#173f32] shadow-sm"
                      >
                        <Clock className="h-3 w-3 text-[#4a584b]" />
                        {DAY_SHORT[slot.day_of_week] ?? slot.day_of_week}{" "}
                        {slot.start_time.slice(0, 5)}–{slot.end_time.slice(0, 5)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-8 p-6 sm:p-8 md:grid-cols-12">
              <div className="space-y-6 md:col-span-7">
                <section>
                  <h2 className="font-mono text-xs uppercase tracking-wider text-[var(--ink-muted)]">
                    Biography
                  </h2>
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[var(--ink-primary)]">
                    {teacher.biography ||
                      "No biography has been published yet."}
                  </p>
                </section>

                <section>
                  <h2 className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-[var(--ink-muted)]">
                    <BookOpen className="h-3.5 w-3.5 text-[#222e26]" />
                    Subjects Taught
                  </h2>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {teacher.subjects.length > 0 ? (
                      teacher.subjects.map((subj) => (
                        <span
                          key={subj}
                          className="rounded-lg border border-[#c8d2bd] bg-[#fffdf8]/90 px-3 py-1.5 text-xs font-medium text-[#173f32] shadow-sm"
                        >
                          {subj}
                        </span>
                      ))
                    ) : (
                      <span className="text-sm text-[var(--ink-muted)]">
                        No subjects assigned.
                      </span>
                    )}
                  </div>
                </section>
              </div>

              <aside className="space-y-5 md:col-span-5">
                <div className="rounded-xl border border-[#c8d2bd] bg-[#edf1e6]/80 p-5">
                  <h2 className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-[#4a584b]">
                    <GraduationCap className="h-3.5 w-3.5" />
                    Educational Qualifications
                  </h2>
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#173f32]">
                    {teacher.educational_qualifications}
                  </p>
                </div>

                <div className="rounded-xl border border-white/80 bg-white/75 p-4 text-xs leading-relaxed text-[#5a6b51]">
                  Privacy Policy: Personal phone numbers and personal email
                  addresses are excluded from public views. Only academic
                  profile info, free-time sitting building/cabin, and published
                  timetable locations are shown to students.
                </div>
              </aside>
            </div>
          </article>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 rounded-full bg-white/80 px-3.5 py-2 text-xs text-[#222e26] shadow-sm backdrop-blur-sm">
              <Calendar className="h-4 w-4 text-[#222e26]" />
              <span>Filter timetable exceptions for a specific week:</span>
              <input
                type="date"
                value={weekDate}
                onChange={(e) => setWeekDate(e.target.value)}
                aria-label="Select week date"
                className="rounded-lg border border-[#c8d2bd] bg-white px-2.5 py-1 text-xs"
              />
              {weekDate && (
                <button
                  type="button"
                  onClick={() => setWeekDate("")}
                  className="text-xs font-medium text-[#222e26] hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {timetable ? (
            <TimetableScheduleView timetable={timetable} />
          ) : (
            <section className="editorial-card mt-4 rounded-2xl p-8 text-center">
              <Calendar className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
              <h2 className="mt-3 font-serif text-2xl text-[var(--ink-primary)]">
                Timetable not available
              </h2>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                No published timetable is available for this faculty member.
              </p>
            </section>
          )}
        </>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  Edit3,
  Eye,
  History,
  MapPin,
  Plus,
  Send,
  Trash2,
} from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { StatusBadge, TeacherPortalShell } from "@/components/PortalShells";
import { TimetableScheduleView } from "@/components/TimetableScheduleView";
import { api, ApiClientError } from "@/lib/api";
import type {
  DayOfWeek,
  PublicTeacherTimetable,
  TeacherTimetableEntry,
  TeacherTimetablePortal,
  TimetableEntryType,
  TimetableExceptionType,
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

export default function TeacherTimetableEditorPage() {
  const { accessToken, me } = useAuth();
  const [data, setData] = useState<TeacherTimetablePortal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  // Entry form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dayOfWeek, setDayOfWeek] = useState<DayOfWeek>("mon");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [entryType, setEntryType] = useState<TimetableEntryType>("lecture");
  const [subjectId, setSubjectId] = useState("");
  const [subjectLabel, setSubjectLabel] = useState("");
  const [classCourse, setClassCourse] = useState("");
  const [classSection, setClassSection] = useState("");
  const [buildingId, setBuildingId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState("");
  const [effectiveUntil, setEffectiveUntil] = useState("");
  const [slotStatus, setSlotStatus] = useState<"draft" | "published">("published");
  const [internalNotes, setInternalNotes] = useState("");

  // Exception modal/panel state
  const [exceptionEntryId, setExceptionEntryId] = useState<string | null>(null);
  const [exDate, setExDate] = useState("");
  const [exType, setExType] = useState<TimetableExceptionType>("cancelled");
  const [exNote, setExNote] = useState("");

  const load = useCallback(async () => {
    if (!accessToken || !me?.teacher_profile_id) return;
    try {
      const res = await api.getMyTimetable(accessToken);
      setData(res);
      if (!buildingId && res.available_buildings.length > 0) {
        const firstB = res.available_buildings[0].id;
        setBuildingId(firstB);
        const firstR = res.available_rooms.find((r) => r.building_id === firstB);
        if (firstR) setRoomId(firstR.id);
      }
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load teacher timetable."
      );
    }
  }, [accessToken, me?.teacher_profile_id, buildingId]);

  useEffect(() => {
    load();
  }, [load]);

  const resetForm = () => {
    setEditingId(null);
    setDayOfWeek(data?.operating_days[0] ?? "mon");
    setStartTime("09:00");
    setEndTime("10:00");
    setEntryType("lecture");
    setSubjectId("");
    setSubjectLabel("");
    setClassCourse("");
    setClassSection("");
    setEffectiveFrom("");
    setEffectiveUntil("");
    setSlotStatus("published");
    setInternalNotes("");
  };

  const startEdit = (entry: TeacherTimetableEntry) => {
    setEditingId(entry.id);
    setDayOfWeek(entry.day_of_week);
    setStartTime(entry.start_time.slice(0, 5));
    setEndTime(entry.end_time.slice(0, 5));
    setEntryType(entry.entry_type);
    setSubjectId(entry.subject_id ?? "");
    setSubjectLabel(entry.subject_label ?? "");
    setClassCourse(entry.class_course ?? "");
    setClassSection(entry.class_section ?? "");
    setBuildingId(entry.building_id ?? "");
    setRoomId(entry.room_id ?? "");
    setEffectiveFrom(entry.effective_from ?? "");
    setEffectiveUntil(entry.effective_until ?? "");
    setSlotStatus(entry.status);
    setInternalNotes(entry.internal_notes ?? "");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const isNonTeaching = entryType === "free_period" || entryType === "break";
  const roomsForBuilding =
    data?.available_rooms.filter((r) => r.building_id === buildingId) ?? [];

  const handleBuildingChange = (nextBldgId: string) => {
    setBuildingId(nextBldgId);
    const firstRoom = data?.available_rooms.find(
      (r) => r.building_id === nextBldgId
    );
    setRoomId(firstRoom?.id ?? "");
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setBusy(true);
    setError(null);
    setNotice(null);

    const payload = {
      day_of_week: dayOfWeek,
      start_time: `${startTime}:00`,
      end_time: `${endTime}:00`,
      entry_type: entryType,
      subject_id: isNonTeaching ? null : subjectId || null,
      subject_label: isNonTeaching
        ? subjectLabel.trim() || null
        : subjectLabel.trim() || null,
      class_course: isNonTeaching ? null : classCourse.trim() || null,
      class_section: isNonTeaching ? null : classSection.trim() || null,
      building_id: isNonTeaching ? null : buildingId || null,
      room_id: isNonTeaching ? null : roomId || null,
      effective_from: effectiveFrom || null,
      effective_until: effectiveUntil || null,
      status: slotStatus,
      internal_notes: internalNotes.trim() || null,
    };

    try {
      const updated = editingId
        ? await api.updateTimetableEntry(accessToken, editingId, payload)
        : await api.createTimetableEntry(accessToken, payload);
      setData(updated);
      resetForm();
      setNotice(
        editingId
          ? "Timetable entry updated."
          : slotStatus === "published"
            ? "Timetable entry added and published publicly."
            : "Timetable draft entry saved."
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to save timetable entry."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (entryId: string) => {
    if (!accessToken) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.deleteTimetableEntry(accessToken, entryId);
      setData(updated);
      if (editingId === entryId) resetForm();
      setNotice("Timetable entry deleted.");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to delete timetable entry."
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePublishAll = async () => {
    if (!accessToken) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.publishTeacherTimetable(accessToken);
      setData(updated);
      setNotice("All draft timetable entries are now published publicly.");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to publish draft entries."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddException = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !exceptionEntryId || !exDate) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.createTimetableException(
        accessToken,
        exceptionEntryId,
        {
          exception_date: exDate,
          exception_type: exType,
          public_note: exNote.trim() || null,
        }
      );
      setData(updated);
      setExceptionEntryId(null);
      setExDate("");
      setExNote("");
      setNotice("Timetable exception recorded.");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to save exception."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteException = async (exceptionId: string) => {
    if (!accessToken) return;
    setBusy(true);
    try {
      const updated = await api.deleteTimetableException(
        accessToken,
        exceptionId
      );
      setData(updated);
      setNotice("Timetable exception removed.");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to remove exception."
      );
    } finally {
      setBusy(false);
    }
  };

  const previewTimetable: PublicTeacherTimetable | null = data
    ? {
        teacher_id: data.profile_id,
        teacher_full_name: me?.display_name ?? "Your Public Timetable",
        campus_id: data.campus_id,
        campus_slug: "campus",
        campus_name: data.campus_name,
        campus_timezone: data.campus_timezone,
        operating_days: data.operating_days,
        timetable_version: data.timetable_version,
        last_updated_at: data.last_updated_at,
        has_published_timetable: data.entries.length > 0,
        slots: data.entries.map((e) => ({
          entry_id: e.id,
          day_of_week: e.day_of_week,
          start_time: e.start_time,
          end_time: e.end_time,
          entry_type: e.entry_type,
          subject_name: e.subject_name,
          class_course: e.class_course,
          class_section: e.class_section,
          building_name: e.building_name,
          building_code: e.building_code,
          room_code: e.room_code,
          room_public_label: e.room_public_label,
          room_type: e.room_type,
          effective_from: e.effective_from,
          effective_until: e.effective_until,
          needs_location_review: e.needs_location_review,
          exceptions: e.exceptions,
          updated_at: e.updated_at,
        })),
      }
    : null;

  const draftCount =
    data?.entries.filter((e) => e.status === "draft").length ?? 0;
  const flaggedCount =
    data?.entries.filter((e) => e.needs_location_review).length ?? 0;

  return (
    <TeacherPortalShell>
      {error && (
        <div className="mb-4 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-900">
          <Check className="h-4 w-4 shrink-0" />
          {notice}
        </div>
      )}

      {!data ? (
        <div className="editorial-card h-72 animate-pulse rounded-2xl p-8" />
      ) : (
        <div className="space-y-8">
          <div className="editorial-card flex flex-col justify-between gap-4 rounded-2xl p-6 sm:flex-row sm:items-center">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent-cobalt)]">
                Public Timetable Editor &middot; {data.campus_name} (
                {data.campus_timezone})
              </p>
              <h1 className="mt-1 font-serif text-3xl text-[var(--ink-primary)] sm:text-4xl">
                Weekly Teaching Timetable
              </h1>
              <p className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                Version v{data.timetable_version}
                {data.last_updated_at
                  ? ` · Updated ${new Date(data.last_updated_at).toLocaleString()}`
                  : ""}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowPreview((p) => !p)}
                className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-white px-3.5 py-2 text-xs font-medium"
              >
                <Eye className="h-4 w-4" />
                {showPreview ? "Hide Public Preview" : "Preview Public Grid"}
              </button>
              {draftCount > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handlePublishAll}
                  className="btn-press inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-emerald)] px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  Publish {draftCount} Draft{draftCount > 1 ? "s" : ""}
                </button>
              )}
            </div>
          </div>

          {flaggedCount > 0 && (
            <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">
                  {flaggedCount} timetable slot{flaggedCount > 1 ? "s" : ""}{" "}
                  flagged for room/building review
                </p>
                <p className="mt-0.5">
                  A building or room used in your schedule was deactivated by
                  campus administration. Edit the flagged slot(s) below to
                  choose an active room.
                </p>
              </div>
            </div>
          )}

          {data.room_conflicts.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4" />
                Campus Room Conflict Warnings ({data.room_conflicts.length})
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {data.room_conflicts.map((c) => (
                  <li key={`${c.entry_id}-${c.other_entry_id}`}>{c.message}</li>
                ))}
              </ul>
            </div>
          )}

          {showPreview && previewTimetable && (
            <TimetableScheduleView timetable={previewTimetable} />
          )}

          {/* Create / Edit Slot Form */}
          <form
            onSubmit={handleSaveSlot}
            className="editorial-card space-y-4 rounded-2xl p-6"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl">
                {editingId ? "Edit Timetable Slot" : "Add Timetable Slot"}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-medium text-[var(--accent-cobalt)] hover:underline"
                >
                  Cancel editing
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block text-xs">
                <span className="font-medium text-[var(--ink-secondary)]">
                  Day of Week
                </span>
                <select
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(e.target.value as DayOfWeek)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                >
                  {data.operating_days.map((d) => (
                    <option key={d} value={d}>
                      {DAY_LABELS[d]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs">
                <span className="font-medium text-[var(--ink-secondary)]">
                  Start Time
                </span>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                />
              </label>

              <label className="block text-xs">
                <span className="font-medium text-[var(--ink-secondary)]">
                  End Time
                </span>
                <input
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                />
              </label>

              <label className="block text-xs">
                <span className="font-medium text-[var(--ink-secondary)]">
                  Entry Type
                </span>
                <select
                  value={entryType}
                  onChange={(e) =>
                    setEntryType(e.target.value as TimetableEntryType)
                  }
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                >
                  <option value="lecture">Lecture</option>
                  <option value="lab">Lab</option>
                  <option value="tutorial">Tutorial</option>
                  <option value="office_hour">Office Hour</option>
                  <option value="free_period">Free Period</option>
                  <option value="break">Break</option>
                  <option value="other">Other</option>
                </select>
              </label>
            </div>

            {!isNonTeaching ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block text-xs">
                  <span className="font-medium text-[var(--ink-secondary)]">
                    Subject (Catalog)
                  </span>
                  <select
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                  >
                    <option value="">Custom / Select subject...</option>
                    {data.available_subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-[var(--ink-secondary)]">
                    Subject Label {subjectId ? "(Optional)" : "(Required)"}
                  </span>
                  <input
                    type="text"
                    required={!subjectId}
                    placeholder="e.g. Distributed Systems"
                    value={subjectLabel}
                    onChange={(e) => setSubjectLabel(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                  />
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-[var(--ink-secondary)]">
                    Class / Course (Required)
                  </span>
                  <input
                    type="text"
                    required
                    placeholder="e.g. B.Tech CSE"
                    value={classCourse}
                    onChange={(e) => setClassCourse(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                  />
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-[var(--ink-secondary)]">
                    Section / Batch
                  </span>
                  <input
                    type="text"
                    placeholder="e.g. Sem 6 · Sec A"
                    value={classSection}
                    onChange={(e) => setClassSection(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                  />
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-[var(--ink-secondary)]">
                    Building (Public when slot published)
                  </span>
                  <select
                    required
                    value={buildingId}
                    onChange={(e) => handleBuildingChange(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                  >
                    <option value="">Select building...</option>
                    {data.available_buildings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} {b.code ? `(${b.code})` : ""}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs">
                  <span className="font-medium text-[var(--ink-secondary)]">
                    Room (Public when slot published)
                  </span>
                  <select
                    required
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                  >
                    <option value="">Select room...</option>
                    {roomsForBuilding.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.room_code}
                        {r.public_label ? ` — ${r.public_label}` : ""} (
                        {r.room_type ?? "classroom"})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : (
              <label className="block text-xs">
                <span className="font-medium text-[var(--ink-secondary)]">
                  Optional Label (e.g. Lunch Break / Prep Period)
                </span>
                <input
                  type="text"
                  placeholder="Optional label"
                  value={subjectLabel}
                  onChange={(e) => setSubjectLabel(e.target.value)}
                  className="mt-1 w-full max-w-md rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                />
              </label>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block text-xs">
                <span className="font-medium text-[var(--ink-secondary)]">
                  Effective From (Optional)
                </span>
                <input
                  type="date"
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                />
              </label>

              <label className="block text-xs">
                <span className="font-medium text-[var(--ink-secondary)]">
                  Effective Until (Optional)
                </span>
                <input
                  type="date"
                  value={effectiveUntil}
                  onChange={(e) => setEffectiveUntil(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                />
              </label>

              <label className="block text-xs">
                <span className="font-medium text-[var(--ink-secondary)]">
                  Visibility
                </span>
                <select
                  value={slotStatus}
                  onChange={(e) =>
                    setSlotStatus(e.target.value as "draft" | "published")
                  }
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                >
                  <option value="published">Publish Immediately</option>
                  <option value="draft">Save as Draft</option>
                </select>
              </label>

              <label className="block text-xs">
                <span className="font-medium text-[var(--ink-secondary)]">
                  Internal Note (Private Only)
                </span>
                <input
                  type="text"
                  placeholder="Never exposed publicly"
                  value={internalNotes}
                  onChange={(e) => setInternalNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="btn-press inline-flex items-center gap-1.5 rounded-lg bg-[var(--ink-primary)] px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {editingId ? "Save Slot Changes" : "Add Timetable Slot"}
            </button>
          </form>

          {/* Existing Entries List */}
          <section className="space-y-3">
            <h2 className="font-serif text-2xl">
              Your Timetable Entries ({data.entries.length})
            </h2>
            {data.entries.length === 0 ? (
              <div className="editorial-card rounded-xl p-8 text-center text-sm text-[var(--ink-muted)]">
                No timetable entries yet. Use the form above to build your weekly
                schedule.
              </div>
            ) : (
              <div className="space-y-3">
                {data.entries.map((entry) => (
                  <div
                    key={entry.id}
                    className={`editorial-card rounded-xl p-5 ${
                      entry.needs_location_review
                        ? "border-amber-400 bg-amber-50/40"
                        : ""
                    }`}
                  >
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold uppercase text-[var(--accent-cobalt)]">
                            {DAY_LABELS[entry.day_of_week]}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono text-xs text-[var(--ink-primary)]">
                            <Clock className="h-3.5 w-3.5" />
                            {entry.start_time.slice(0, 5)} –{" "}
                            {entry.end_time.slice(0, 5)}
                          </span>
                          <StatusBadge status={entry.status} />
                          <span className="rounded-full border border-[var(--border-hairline)] bg-[#f8fafc] px-2 py-0.5 font-mono text-[10px] uppercase">
                            {entry.entry_type.replace("_", " ")}
                          </span>
                          {entry.needs_location_review && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-200 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-amber-950">
                              <AlertTriangle className="h-3 w-3" />
                              Inactive Location — Update Room
                            </span>
                          )}
                        </div>
                        <p className="mt-2 font-serif text-xl text-[var(--ink-primary)]">
                          {entry.subject_name ||
                            entry.entry_type.replace("_", " ")}
                        </p>
                        {(entry.class_course || entry.class_section) && (
                          <p className="text-xs text-[var(--ink-secondary)]">
                            {[entry.class_course, entry.class_section]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                        {entry.building_name && entry.room_code && (
                          <p className="mt-1 inline-flex items-center gap-1 text-xs text-[var(--ink-primary)]">
                            <MapPin className="h-3.5 w-3.5 text-[var(--accent-terracotta)]" />
                            {entry.building_name} &middot;{" "}
                            {entry.room_public_label || entry.room_code}
                          </p>
                        )}
                        {entry.internal_notes && (
                          <p className="mt-1 text-xs italic text-[var(--ink-muted)]">
                            Private note: {entry.internal_notes}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => startEdit(entry)}
                          className="btn-press inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setExceptionEntryId(
                              exceptionEntryId === entry.id ? null : entry.id
                            )
                          }
                          className="btn-press inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium"
                        >
                          <Calendar className="h-3.5 w-3.5" />
                          Exception
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDelete(entry.id)}
                          className="btn-press inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>

                    {entry.exceptions.length > 0 && (
                      <div className="mt-3 space-y-1.5 border-t border-[var(--border-hairline)] pt-3">
                        {entry.exceptions.map((ex) => (
                          <div
                            key={ex.exception_id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-950"
                          >
                            <span>
                              <strong className="font-mono uppercase">
                                {ex.exception_type}
                              </strong>{" "}
                              on {ex.exception_date}
                              {ex.public_note ? ` — ${ex.public_note}` : ""}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleDeleteException(ex.exception_id)
                              }
                              className="text-xs font-medium text-red-700 hover:underline"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {exceptionEntryId === entry.id && (
                      <form
                        onSubmit={handleAddException}
                        className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-[var(--border-hairline)] bg-[#f8fafc] p-4 sm:grid-cols-4"
                      >
                        <input
                          type="date"
                          required
                          value={exDate}
                          onChange={(e) => setExDate(e.target.value)}
                          className="rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs"
                        />
                        <select
                          value={exType}
                          onChange={(e) =>
                            setExType(e.target.value as TimetableExceptionType)
                          }
                          className="rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs"
                        >
                          <option value="cancelled">Cancelled</option>
                          <option value="holiday">Holiday</option>
                          <option value="rescheduled">Rescheduled</option>
                          <option value="substitution">Substitution</option>
                        </select>
                        <input
                          type="text"
                          placeholder="Public note (e.g. Lab moved)"
                          value={exNote}
                          onChange={(e) => setExNote(e.target.value)}
                          className="rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs"
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className="rounded-lg bg-[var(--ink-primary)] px-3 py-1.5 text-xs font-medium text-white"
                        >
                          Save Exception
                        </button>
                      </form>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Timetable Change Audit History */}
          {data.audit_history.length > 0 && (
            <section className="editorial-card rounded-2xl p-6">
              <h2 className="flex items-center gap-2 font-serif text-2xl">
                <History className="h-5 w-5 text-[var(--ink-muted)]" />
                Timetable Change Audit History
              </h2>
              <ul className="mt-4 divide-y divide-[var(--border-hairline)] text-xs">
                {data.audit_history.map((ev) => (
                  <li
                    key={ev.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <span>
                      <strong className="font-mono uppercase">
                        {ev.action}
                      </strong>{" "}
                      &middot; v{ev.timetable_version}
                    </span>
                    <span className="font-mono text-[var(--ink-muted)]">
                      {new Date(ev.occurred_at).toLocaleString()}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </TeacherPortalShell>
  );
}

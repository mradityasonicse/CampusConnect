"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Calendar, Clock, MapPin } from "lucide-react";

import { AdminPortalShell, StatusBadge } from "@/components/PortalShells";
import { api, ApiClientError } from "@/lib/api";
import { useAdminCampus } from "@/lib/useAdminCampus";
import type { AdminTimetableOverview } from "@/lib/types";

export default function AdminTimetablesOversightPage() {
  const { accessToken, selectedCampusId, setSelectedCampusId } =
    useAdminCampus();
  const [overview, setOverview] = useState<AdminTimetableOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken || !selectedCampusId) return;
    try {
      setOverview(await api.getAdminTimetables(accessToken, selectedCampusId));
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load campus timetables."
      );
    }
  }, [accessToken, selectedCampusId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <AdminPortalShell
      selectedCampusId={selectedCampusId}
      onSelectCampusId={setSelectedCampusId}
    >
      <h1 className="font-serif text-4xl text-[var(--ink-primary)]">
        Campus Timetable Oversight
      </h1>
      <p className="mt-1 text-sm text-[var(--ink-secondary)]">
        Read-only administrative visibility into campus faculty timetables,
        room conflicts, and deactivated-location flags. Administrators do not
        silently alter teacher-submitted schedules.
      </p>

      {error && (
        <div className="mt-4 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900">
          {error}
        </div>
      )}

      {!overview ? (
        <div className="editorial-card mt-6 h-64 animate-pulse rounded-2xl p-8" />
      ) : (
        <div className="mt-6 space-y-6">
          {overview.room_conflicts.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-xs text-amber-950">
              <p className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4" />
                Operational Room Conflicts ({overview.room_conflicts.length})
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {overview.room_conflicts.map((c) => (
                  <li key={`${c.entry_id}-${c.other_entry_id}`}>{c.message}</li>
                ))}
              </ul>
            </div>
          )}

          {overview.teacher_timetables.length === 0 ? (
            <div className="editorial-card rounded-xl p-10 text-center text-sm text-[var(--ink-muted)]">
              No teacher timetables found for this campus.
            </div>
          ) : (
            overview.teacher_timetables.map((tt) => (
              <div key={tt.profile_id} className="editorial-card rounded-xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-serif text-2xl">
                        {tt.teacher_full_name}
                      </h2>
                      <StatusBadge status={tt.publication_state} />
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-[var(--ink-muted)]">
                      v{tt.timetable_version} &middot; {tt.published_count}{" "}
                      published &middot; {tt.draft_count} drafts
                      {tt.needs_location_review_count > 0
                        ? ` · ${tt.needs_location_review_count} flagged for location review`
                        : ""}
                    </p>
                  </div>
                </div>

                {tt.slots.length === 0 ? (
                  <p className="mt-4 flex items-center gap-2 text-xs text-[var(--ink-muted)]">
                    <Calendar className="h-4 w-4" />
                    No timetable entries created yet.
                  </p>
                ) : (
                  <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {tt.slots.map((slot) => (
                      <div
                        key={slot.id}
                        className={`rounded-xl border p-3.5 text-xs ${
                          slot.needs_location_review
                            ? "border-amber-400 bg-amber-50"
                            : "border-[var(--border-hairline)] bg-[#f8fafc]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold uppercase text-[var(--accent-cobalt)]">
                            {slot.day_of_week}
                          </span>
                          <StatusBadge status={slot.status} />
                        </div>
                        <p className="mt-1 flex items-center gap-1 font-mono text-[var(--ink-primary)]">
                          <Clock className="h-3 w-3" />
                          {slot.start_time.slice(0, 5)} –{" "}
                          {slot.end_time.slice(0, 5)}
                        </p>
                        <p className="mt-1 font-semibold text-[var(--ink-primary)]">
                          {slot.subject_name ||
                            slot.entry_type.replace("_", " ")}
                        </p>
                        {slot.class_course && (
                          <p className="text-[var(--ink-secondary)]">
                            {[slot.class_course, slot.class_section]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                        {slot.building_name && slot.room_code && (
                          <p className="mt-1 flex items-center gap-1 text-[var(--ink-primary)]">
                            <MapPin className="h-3 w-3 text-[var(--accent-terracotta)]" />
                            {slot.building_name} &middot;{" "}
                            {slot.room_public_label || slot.room_code}
                          </p>
                        )}
                        {slot.needs_location_review && (
                          <p className="mt-1 font-semibold text-amber-900">
                            Flagged: deactivated building/room
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </AdminPortalShell>
  );
}

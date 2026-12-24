"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, Calendar, Eye, EyeOff, FileDiff, ShieldAlert, UserCog } from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { StatusBadge, TeacherPortalShell } from "@/components/PortalShells";
import { TeacherAvailabilityToggle } from "@/components/TeacherAvailabilityToggle";
import { TeacherCard } from "@/components/TeacherCard";
import { api, ApiClientError } from "@/lib/api";
import type {
  NotificationEvent,
  PublicTaxonomyCatalog,
  TeacherPortalState,
} from "@/lib/types";

export default function TeacherDashboardPage() {
  const { accessToken, me } = useAuth();
  const [portal, setPortal] = useState<TeacherPortalState | null>(null);
  const [taxonomy, setTaxonomy] = useState<PublicTaxonomyCatalog | null>(null);
  const [notifications, setNotifications] = useState<NotificationEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadPortal = useCallback(async () => {
    if (!accessToken || !me?.teacher_profile_id) return;
    try {
      const [state, notifs] = await Promise.all([
        api.getTeacherPortal(accessToken),
        api.listNotifications(accessToken),
      ]);
      setPortal(state);
      setNotifications(notifs);
      const campuses = await api.listCampuses();
      const match = campuses.find((c) => c.id === state.campus_id);
      if (match) {
        setTaxonomy(await api.getPublicTaxonomy(match.slug));
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load teacher dashboard."
      );
    }
  }, [accessToken, me?.teacher_profile_id]);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  const handleToggleVisibility = async () => {
    if (!accessToken || !portal) return;
    const nextState =
      portal.publication_state === "published" ? "unpublished" : "published";
    setError(null);
    setNotice(null);
    try {
      const updated = await api.setVisibility(accessToken, nextState);
      setPortal(updated);
      setNotice(`Visibility updated to ${updated.publication_state}.`);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to toggle profile visibility."
      );
    }
  };

  return (
    <TeacherPortalShell>
      {error && (
        <div className="mb-4 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-900">
          {notice}
        </div>
      )}

      {!portal ? (
        <div className="editorial-card h-64 animate-pulse rounded-2xl p-8" />
      ) : (
        <div className="space-y-6">
          <div className="editorial-card flex flex-col justify-between gap-4 rounded-2xl p-6 sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-3">
                <h1 className="font-serif text-4xl text-[var(--ink-primary)]">
                  {portal.published_revision?.full_name ?? "Teacher Dashboard"}
                </h1>
                <StatusBadge status={portal.publication_state} />
              </div>
              <p className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                {portal.campus_name} &middot; Revision #
                {portal.current_revision_no}
              </p>
            </div>

            {portal.publication_state !== "suspended" &&
              portal.publication_state !== "archived" && (
                <button
                  type="button"
                  onClick={handleToggleVisibility}
                  className="btn-press inline-flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-white px-4 py-2 text-xs font-medium hover:border-[var(--ink-primary)]"
                >
                  {portal.publication_state === "published" ? (
                    <>
                      <EyeOff className="h-4 w-4 text-amber-700" />
                      Unpublish from Directory
                    </>
                  ) : (
                    <>
                      <Eye className="h-4 w-4 text-[var(--accent-emerald)]" />
                      Publish to Directory
                    </>
                  )}
                </button>
              )}
          </div>

          {(portal.publication_state === "suspended" ||
            portal.publication_state === "archived") && (
            <div className="flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-medium">
                  Profile is {portal.publication_state}
                </p>
                <p className="mt-0.5 text-xs">
                  {portal.suspension_reason || portal.archive_reason}
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
            <Link
              href="/teacher/profile"
              className="editorial-card editorial-card-interactive rounded-2xl p-6 md:col-span-4"
            >
              <span className="inline-flex items-center gap-2 font-mono text-xs uppercase text-[var(--accent-cobalt)]">
                <UserCog className="h-4 w-4" />
                Direct Profile Management
              </span>
              <h2 className="mt-2 font-serif text-2xl">
                Edit Biography, Subjects &amp; Department
              </h2>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                Non-sensitive updates publish directly. Also manage your
                private contact record.
              </p>
            </Link>

            <Link
              href="/teacher/timetable"
              className="editorial-card editorial-card-interactive rounded-2xl p-6 md:col-span-4"
            >
              <span className="inline-flex items-center gap-2 font-mono text-xs uppercase text-[var(--accent-emerald)]">
                <Calendar className="h-4 w-4" />
                Public Weekly Timetable
              </span>
              <h2 className="mt-2 font-serif text-2xl">
                Manage Classes, Buildings &amp; Rooms
              </h2>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                Edit your weekly schedule, preview drafts, mark breaks or
                cancellations, and publish room locations.
              </p>
            </Link>

            <Link
              href="/teacher/changes"
              className="editorial-card editorial-card-interactive rounded-2xl p-6 md:col-span-4"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-mono text-xs uppercase text-[var(--accent-terracotta)]">
                  <FileDiff className="h-4 w-4" />
                  Sensitive Change Requests
                </span>
                {portal.active_sensitive_request && (
                  <StatusBadge
                    status={portal.active_sensitive_request.review_status}
                  />
                )}
              </div>
              <h2 className="mt-2 font-serif text-2xl">
                Update Full Name or Qualifications
              </h2>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                Sensitive identity edits require Campus Administrator review
                while your current approved snapshot remains visible.
              </p>
            </Link>
          </div>

          {portal.published_revision && (
            <div className="editorial-card rounded-2xl p-6">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="font-serif text-2xl">
                    Public Directory Card Preview
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    Exactly how your approved public profile appears to students
                    and visitors (private contact &amp; room excluded).
                  </p>
                </div>
                <StatusBadge status={portal.publication_state} />
              </div>
              <div className="max-w-md">
                <TeacherCard
                  teacher={{
                    id: portal.profile_id,
                    campus_slug: "campus",
                    campus_name: portal.campus_name,
                    full_name: portal.published_revision.full_name,
                    photo_url: null,
                    designation:
                      taxonomy?.designations.find(
                        (g) => g.id === portal.published_revision?.designation_id
                      )?.name ?? null,
                    department:
                      taxonomy?.departments.find(
                        (d) => d.id === portal.published_revision?.department_id
                      )?.name ?? null,
                    educational_qualifications:
                      portal.published_revision.educational_qualifications ?? "",
                    subjects: portal.published_revision.subjects.map(
                      (s) => s.name
                    ),
                    biography: portal.published_revision.biography,
                    updated_at: portal.published_revision.created_at,
                  }}
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
            <div className="editorial-card rounded-2xl p-6 md:col-span-6">
              <h2 className="font-serif text-2xl">Recent Review Activity</h2>
              {portal.recent_reviews.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--ink-muted)]">
                  No sensitive profile change reviews recorded yet.
                </p>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {portal.recent_reviews.map((rev) => (
                    <li
                      key={rev.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#f8fafc] px-4 py-3 text-xs"
                    >
                      <div>
                        <StatusBadge status={rev.decision} />
                        {rev.teacher_message && (
                          <span className="ml-3 text-[var(--ink-primary)]">
                            {rev.teacher_message}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                        {new Date(rev.reviewed_at).toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="editorial-card rounded-2xl p-6 md:col-span-6">
              <h2 className="flex items-center gap-2 font-serif text-2xl">
                <Bell className="h-5 w-5 text-[var(--accent-cobalt)]" />
                Workflow Notifications
              </h2>
              {notifications.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--ink-muted)]">
                  No email notifications queued yet.
                </p>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {notifications.slice(0, 6).map((n) => (
                    <li
                      key={n.id}
                      className="rounded-xl bg-[#f8fafc] px-4 py-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {n.subject}
                        </span>
                        <StatusBadge status={n.status} />
                      </div>
                      <p className="mt-1 text-[var(--ink-secondary)]">
                        {n.body_preview}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {accessToken && (
            <TeacherAvailabilityToggle accessToken={accessToken} />
          )}
        </div>
      )}
    </TeacherPortalShell>
  );
}

"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, BookOpen, Building2, GraduationCap, ShieldCheck } from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { api, ApiClientError } from "@/lib/api";
import type { PublicTeacherDirectoryItem } from "@/lib/types";

export default function TeacherDetailPage() {
  const params = useParams<{ id: string }>();
  const teacherId = params?.id ?? "";
  const { previewMode } = useAuth();

  const [teacher, setTeacher] = useState<PublicTeacherDirectoryItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!teacherId) return;
    let active = true;
    setLoading(true);
    api
      .getTeacher(teacherId)
      .then((data) => {
        if (!active) return;
        setTeacher(data);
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
  }, [teacherId, previewMode]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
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
            {error || "This profile may be unpublished, suspended, or not yet approved."}
          </p>
        </div>
      ) : (
        <article className="editorial-card mt-6 overflow-hidden rounded-2xl">
          <div className="border-b border-[var(--border-hairline)] bg-[#f1eee7]/70 px-6 py-8 sm:px-8">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-5">
                {teacher.photo_url ? (
                  <Image
                    src={teacher.photo_url}
                    alt={teacher.full_name}
                    width={80}
                    height={80}
                    className="h-20 w-20 rounded-full border border-[var(--border-hairline)] object-cover"
                  />
                ) : (
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-white font-serif text-3xl text-[var(--ink-primary)]">
                    {teacher.full_name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] uppercase tracking-wider text-[var(--accent-emerald)]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Verified Campus Faculty
                  </span>
                  <h1 className="mt-2 font-serif text-4xl leading-tight text-[var(--ink-primary)] sm:text-5xl">
                    {teacher.full_name}
                  </h1>
                  <p className="mt-1 text-base text-[var(--ink-secondary)]">
                    {[teacher.designation, teacher.department]
                      .filter(Boolean)
                      .join(" · ") || "Faculty"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 font-mono text-xs text-[var(--ink-muted)]">
                <Building2 className="h-4 w-4" />
                {teacher.campus_name}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-8 p-6 sm:p-8 md:grid-cols-12">
            <div className="space-y-6 md:col-span-7">
              <section>
                <h2 className="font-mono text-xs uppercase tracking-wider text-[var(--ink-muted)]">
                  Biography
                </h2>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[var(--ink-primary)]">
                  {teacher.biography || "No biography has been published yet."}
                </p>
              </section>

              <section>
                <h2 className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-[var(--ink-muted)]">
                  <BookOpen className="h-3.5 w-3.5" />
                  Subjects Taught
                </h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  {teacher.subjects.length > 0 ? (
                    teacher.subjects.map((subj) => (
                      <span
                        key={subj}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[#f7f5f0] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)]"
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
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[#f7f5f0] p-5">
                <h2 className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-[var(--ink-muted)]">
                  <GraduationCap className="h-3.5 w-3.5 text-[var(--accent-emerald)]" />
                  Educational Qualifications
                </h2>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[var(--ink-primary)]">
                  {teacher.educational_qualifications}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-hairline)] bg-white p-4 text-xs leading-relaxed text-[var(--ink-muted)]">
                Privacy Policy: Personal phone numbers, email addresses, and
                internal office room assignments are excluded from all public
                CampusConnect projections.
              </div>
            </aside>
          </div>
        </article>
      )}
    </div>
  );
}

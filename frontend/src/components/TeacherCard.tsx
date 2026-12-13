import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, GraduationCap } from "lucide-react";

import type { PublicTeacherDirectoryItem } from "@/lib/types";

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function TeacherCard({ teacher }: { teacher: PublicTeacherDirectoryItem }) {
  return (
    <Link
      href={`/teachers/${teacher.id}`}
      className="editorial-card editorial-card-interactive group flex flex-col justify-between rounded-xl p-6"
    >
      <div>
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            {teacher.photo_url ? (
              <Image
                src={teacher.photo_url}
                alt={teacher.full_name}
                width={56}
                height={56}
                className="h-14 w-14 rounded-full border border-[var(--border-hairline)] object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[#efeae1] font-serif text-xl text-[var(--ink-primary)]">
                {initialsFor(teacher.full_name)}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="truncate font-serif text-2xl leading-tight text-[var(--ink-primary)] group-hover:text-[var(--accent-cobalt)]">
                {teacher.full_name}
              </h2>
              <p className="mt-0.5 truncate text-sm font-medium text-[var(--ink-secondary)]">
                {[teacher.designation, teacher.department].filter(Boolean).join(" · ") ||
                  "Faculty Member"}
              </p>
            </div>
          </div>
          <ArrowUpRight className="h-4 w-4 shrink-0 text-[var(--ink-muted)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--accent-cobalt)]" />
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-lg bg-[#f7f5f0] px-3 py-2 text-xs text-[var(--ink-secondary)]">
          <GraduationCap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-emerald)]" />
          <span className="line-clamp-2 leading-relaxed">
            {teacher.educational_qualifications}
          </span>
        </div>

        {teacher.biography && (
          <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
            {teacher.biography}
          </p>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-4">
        <div className="flex flex-wrap gap-1.5">
          {teacher.subjects.length > 0 ? (
            teacher.subjects.slice(0, 3).map((subj) => (
              <span
                key={subj}
                className="rounded-md border border-[var(--border-hairline)] bg-white px-2 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]"
              >
                {subj}
              </span>
            ))
          ) : (
            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
              No subjects listed
            </span>
          )}
          {teacher.subjects.length > 3 && (
            <span className="rounded-md bg-[#efeae1] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]">
              +{teacher.subjects.length - 3}
            </span>
          )}
        </div>
        <span className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
          {teacher.campus_name}
        </span>
      </div>
    </Link>
  );
}

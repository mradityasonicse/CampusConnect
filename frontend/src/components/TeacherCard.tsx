import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, GraduationCap, MapPin } from "lucide-react";

import type { PublicTeacherDirectoryItem } from "@/lib/types";

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function TeacherCard({
  teacher,
  freeTimeLocation,
}: {
  teacher: PublicTeacherDirectoryItem;
  freeTimeLocation?: string | null;
}) {
  return (
    <Link
      href={`/teachers/${teacher.id}`}
      className="editorial-card editorial-card-interactive group flex flex-col justify-between rounded-2xl p-6"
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
                className="h-14 w-14 rounded-full border border-white object-cover shadow-sm"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#173f32] text-lg font-medium text-white">
                {initialsFor(teacher.full_name)}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="truncate text-xl font-medium leading-tight text-[#173f32] group-hover:underline group-hover:underline-offset-4">
                {teacher.full_name}
              </h2>
              <p className="mt-0.5 truncate text-sm font-normal text-[#4a584b]">
                {[teacher.designation, teacher.department]
                  .filter(Boolean)
                  .join(" · ") || "Faculty Member"}
              </p>
            </div>
          </div>
          <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#173f32]" />
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#c8d2bd]/80 bg-[#edf1e6] px-3 py-2.5 text-xs text-[#222e26]">
          <GraduationCap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5a6b51]" />
          <span className="line-clamp-2 leading-relaxed">
            {teacher.educational_qualifications}
          </span>
        </div>

        <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-[#c8d2bd] bg-white px-3 py-2 text-xs text-[#222e26]">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#5a6b51]" />
          <span className="truncate font-medium">
            Default Cabin:{" "}
            {freeTimeLocation ? (
              <strong className="text-[#173f32]">{freeTimeLocation}</strong>
            ) : (
              <span className="font-normal text-[#5a6b51]">
                Not specified yet
              </span>
            )}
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
                className="rounded-lg border border-[#c8d2bd] bg-[#fffdf8]/90 px-2 py-0.5 font-mono text-[11px] text-[#222e26]"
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
            <span className="rounded-lg bg-white/75 px-2 py-0.5 font-mono text-[11px] text-[#222e26]">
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

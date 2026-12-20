"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Filter,
  FlaskConical,
  Search,
  Users,
} from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { TeacherCard } from "@/components/TeacherCard";
import { api, ApiClientError } from "@/lib/api";
import type {
  CampusPublic,
  PublicTaxonomyCatalog,
  PublicTeacherDirectoryPage,
} from "@/lib/types";

interface DirectoryExplorerProps {
  mode: "directory" | "student";
  initialQuery?: string;
  initialDepartment?: string;
  initialDesignation?: string;
  initialSubject?: string;
}

export function DirectoryExplorer({
  mode,
  initialQuery = "",
  initialDepartment = "",
  initialDesignation = "",
  initialSubject = "",
}: DirectoryExplorerProps) {
  const { previewMode, enablePreviewMode } = useAuth();
  const [campuses, setCampuses] = useState<CampusPublic[]>([]);
  const [selectedCampusSlug, setSelectedCampusSlug] = useState<string>("");
  const [taxonomy, setTaxonomy] = useState<PublicTaxonomyCatalog | null>(null);
  const [directory, setDirectory] = useState<PublicTeacherDirectoryPage | null>(
    null
  );

  const [searchInput, setSearchInput] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery);
  const [department, setDepartment] = useState(initialDepartment);
  const [designation, setDesignation] = useState(initialDesignation);
  const [subject, setSubject] = useState(initialSubject);
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [freeTimeMap, setFreeTimeMap] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    api
      .listCampuses()
      .then((list) => {
        if (!active) return;
        setCampuses(list);
        if (list.length > 0) {
          setSelectedCampusSlug(list[0].slug);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiClientError
            ? err.message
            : "Unable to connect to the CampusConnect API."
        );
      });
    return () => {
      active = false;
    };
  }, [previewMode]);

  useEffect(() => {
    let active = true;
    api
      .getPublicTaxonomy(selectedCampusSlug || undefined)
      .then((cat) => {
        if (active) setTaxonomy(cat);
      })
      .catch(() => {
        // Optional when no active campus is seeded yet.
      });
    return () => {
      active = false;
    };
  }, [selectedCampusSlug, previewMode]);

  const fetchDirectory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.searchTeachers({
        q: query.length >= 2 ? query : undefined,
        campus_slug: selectedCampusSlug || undefined,
        department: department || undefined,
        designation: designation || undefined,
        subject: subject || undefined,
        page,
        page_size: 20,
      });
      setDirectory(data);
      // Load public free-time sitting building for each listed teacher
      void Promise.all(
        data.items.map(async (t) => {
          try {
            const tt = await api.getTeacherTimetable(t.id);
            const ft = tt.free_time_location;
            if (ft && (ft.building_name || ft.room_label || ft.room_code)) {
              const label = [
                ft.building_name,
                ft.room_label || ft.room_code,
              ]
                .filter(Boolean)
                .join(" · ");
              return [t.id, label] as const;
            }
            const freeSlot = tt.slots.find(
              (s) =>
                (s.entry_type === "office_hour" ||
                  s.entry_type === "free_period") &&
                (s.building_name || s.room_public_label || s.room_code)
            );
            if (freeSlot) {
              const label = [
                freeSlot.building_name,
                freeSlot.room_public_label || freeSlot.room_code,
              ]
                .filter(Boolean)
                .join(" · ");
              return [t.id, label] as const;
            }
          } catch {
            // Optional enrichment
          }
          return null;
        })
      ).then((entries) => {
        const next: Record<string, string> = {};
        for (const pair of entries) {
          if (pair) next[pair[0]] = pair[1];
        }
        setFreeTimeMap(next);
      });
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load approved faculty records."
      );
      setDirectory(null);
    } finally {
      setLoading(false);
    }
  }, [query, selectedCampusSlug, department, designation, subject, page]);

  useEffect(() => {
    fetchDirectory();
  }, [fetchDirectory, previewMode]);

  const [searchHint, setSearchHint] = useState<string | null>(null);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    if (trimmed.length === 1) {
      setSearchHint("Enter at least 2 characters to search.");
      return;
    }
    setSearchHint(null);
    setPage(1);
    setQuery(trimmed);
  };

  const resetFilters = () => {
    setSearchInput("");
    setSearchHint(null);
    setQuery("");
    setDepartment("");
    setDesignation("");
    setSubject("");
    setPage(1);
  };

  const hasFilters = Boolean(query || department || designation || subject);

  return (
    <div className="space-y-6">
      {/* Student Portal Quick Department & Subject Pills */}
      {mode === "student" && taxonomy && taxonomy.departments.length > 0 && (
        <div className="editorial-card space-y-4 rounded-xl p-4 sm:p-5">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
              Browse by Academic Department
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setDepartment("");
                  setPage(1);
                }}
                className={`btn-press h-[34px] rounded-[6px] border px-3.5 text-xs font-medium ${
                  department === ""
                    ? "border-[#181d26] bg-[#181d26] text-white"
                    : "border-[#dddddd] bg-white text-[#333840] hover:bg-[#f8fafc] hover:text-[#181d26]"
                }`}
              >
                All Departments
              </button>
              {taxonomy.departments.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setDepartment(d.name);
                    setPage(1);
                  }}
                  className={`btn-press h-[34px] rounded-[6px] border px-3.5 text-xs font-medium ${
                    department === d.name
                      ? "border-[#181d26] bg-[#181d26] text-white"
                      : "border-[#dddddd] bg-white text-[#333840] hover:bg-[#f8fafc]"
                  }`}
                >
                  {d.name}
                </button>
              ))}
            </div>
          </div>

          {taxonomy.subjects.length > 0 && (
            <div className="border-t border-[var(--border-hairline)] pt-3">
              <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
                Quick Subject Filter
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {taxonomy.subjects.slice(0, 8).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSubject((prev) => (prev === s.name ? "" : s.name));
                      setPage(1);
                    }}
                    className={`btn-press h-[34px] rounded-[6px] border px-3.5 font-mono text-[11px] font-medium ${
                      subject === s.name
                        ? "border-[#181d26] bg-[#181d26] text-white"
                        : "border-[#dddddd] bg-white text-[#333840] hover:bg-[#f8fafc]"
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <section className="editorial-card rounded-xl p-4 sm:p-5">
        <form
          onSubmit={handleSearchSubmit}
          className="grid grid-cols-1 gap-3 md:grid-cols-12"
        >
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={
                mode === "student"
                  ? "Find a professor or subject (e.g., Calculus, Physics)..."
                  : "Search name, department, designation, or subject..."
              }
              aria-label="Search faculty directory"
              className="h-[44px] w-full rounded-xl border-[1.5px] border-[#BDBDBB] bg-white pl-9 pr-3 text-sm text-[var(--ink-primary)] placeholder:text-[#9E9E9C]"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={department}
              onChange={(e) => {
                setDepartment(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by department"
              className="h-[44px] w-full rounded-xl border-[1.5px] border-[#BDBDBB] bg-white px-3 text-sm text-[var(--ink-primary)]"
            >
              <option value="">All Departments</option>
              {taxonomy?.departments.map((d) => (
                <option key={d.id} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={designation}
              onChange={(e) => {
                setDesignation(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by designation"
              className="h-[44px] w-full rounded-xl border-[1.5px] border-[#BDBDBB] bg-white px-3 text-sm text-[var(--ink-primary)]"
            >
              <option value="">All Designations</option>
              {taxonomy?.designations.map((g) => (
                <option key={g.id} value={g.name}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by subject"
              className="h-[44px] w-full rounded-xl border-[1.5px] border-[#BDBDBB] bg-white px-3 text-sm text-[var(--ink-primary)]"
            >
              <option value="">All Subjects</option>
              {taxonomy?.subjects.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-1">
            <button
              type="submit"
              className="btn-press sv-btn-primary flex h-[44px] w-full items-center justify-center px-4 text-sm"
            >
              Search
            </button>
          </div>
        </form>

        {(campuses.length > 1 || hasFilters || searchHint) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {searchHint && (
                <span className="rounded-md bg-amber-50 px-2.5 py-1 text-amber-900">
                  {searchHint}
                </span>
              )}
              {campuses.length > 1 && (
                <label className="inline-flex items-center gap-1.5 font-mono text-[var(--ink-secondary)]">
                  <Filter className="h-3.5 w-3.5" />
                  Campus:
                  <select
                    value={selectedCampusSlug}
                    onChange={(e) => {
                      setSelectedCampusSlug(e.target.value);
                      setDepartment("");
                      setDesignation("");
                      setSubject("");
                      setPage(1);
                    }}
                    className="rounded border border-[var(--border-hairline)] bg-white px-2 py-1 text-xs"
                  >
                    {campuses.map((c) => (
                      <option key={c.id} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {query && (
                <span className="rounded-full bg-[#F5F5F3] px-2.5 py-1 font-mono text-[11px]">
                  q: &ldquo;{query}&rdquo;
                </span>
              )}
              {department && (
                <span className="rounded-full bg-[#F5F5F3] px-2.5 py-1 font-mono text-[11px]">
                  dept: {department}
                </span>
              )}
              {designation && (
                <span className="rounded-full bg-[#F5F5F3] px-2.5 py-1 font-mono text-[11px]">
                  title: {designation}
                </span>
              )}
              {subject && (
                <span className="rounded-full bg-[#F5F5F3] px-2.5 py-1 font-mono text-[11px]">
                  subject: {subject}
                </span>
              )}
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-medium text-[var(--accent-cobalt)] hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">Directory backend unavailable</p>
              <p className="mt-0.5 text-xs text-amber-800">
                {error} Ensure FastAPI is running and Supabase PostgreSQL
                settings are configured in <code>backend/.env</code>.
              </p>
            </div>
          </div>
          {!previewMode && (
            <button
              type="button"
              onClick={() => enablePreviewMode("student")}
              className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3.5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              Open Sample UI Preview
            </button>
          )}
        </div>
      )}

      {/* Results Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="editorial-card h-56 animate-pulse rounded-xl p-6"
            >
              <div className="flex items-center gap-4">
                <div className="h-14 w-14 rounded-full bg-[#f8fafc]" />
                <div className="flex-1 space-y-2">
                  <div className="h-5 w-2/3 rounded bg-[#f8fafc]" />
                  <div className="h-3.5 w-1/2 rounded bg-[#f8fafc]" />
                </div>
              </div>
              <div className="mt-6 h-10 rounded bg-[#f8fafc]" />
            </div>
          ))}
        </div>
      ) : directory && directory.items.length > 0 ? (
        <>
          <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
            <span className="font-mono">
              Showing {directory.items.length} of {directory.pagination.total}{" "}
              verified faculty profiles (Sorted A–Z)
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {directory.items.map((teacher) => (
              <TeacherCard
                key={teacher.id}
                teacher={teacher}
                freeTimeLocation={freeTimeMap[teacher.id] ?? null}
              />
            ))}
          </div>

          {directory.pagination.total_pages > 1 && (
            <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-5">
              <p className="font-mono text-xs text-[var(--ink-muted)]">
                Page {directory.pagination.page} of{" "}
                {directory.pagination.total_pages}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!directory.pagination.has_previous}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="btn-press inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Previous
                </button>
                <button
                  type="button"
                  disabled={!directory.pagination.has_next}
                  onClick={() => setPage((p) => p + 1)}
                  className="btn-press inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        !error && (
          <div className="editorial-card rounded-xl px-6 py-14 text-center">
            <Users className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
            <h2 className="mt-3 font-serif text-3xl text-[var(--ink-primary)]">
              {hasFilters
                ? "No matching faculty profiles"
                : "The CampusConnect directory starts empty"}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[var(--ink-secondary)]">
              {hasFilters
                ? "Try clearing one of your filters or broadening your search query."
                : "Verified teachers submit profiles through the Teacher Portal and appear here after campus administrator approval."}
            </p>
            {hasFilters ? (
              <button
                type="button"
                onClick={resetFilters}
                className="btn-press mt-5 rounded-md bg-[var(--ink-primary)] px-4 py-2 text-xs font-medium text-white"
              >
                Reset filters
              </button>
            ) : (
              <Link
                href="/auth/register"
                className="btn-press mt-5 inline-block rounded-md bg-[var(--ink-primary)] px-4 py-2 text-xs font-medium text-white"
              >
                Apply as Faculty
              </Link>
            )}
          </div>
        )
      )}
    </div>
  );
}

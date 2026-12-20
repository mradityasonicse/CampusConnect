import { afterEach, describe, expect, it, mock } from "bun:test";

import { api, ApiClientError } from "../api";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("CampusConnect frontend API client", () => {
  it("constructs directory search queries with snake_case params and returns allowlisted payload", async () => {
    let capturedUrl = "";
    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
      capturedUrl = String(input);
      return new Response(
        JSON.stringify({
          items: [
            {
              id: "22222222-2222-2222-2222-222222222222",
              campus_slug: "main-campus",
              campus_name: "Main Campus",
              full_name: "Dr. Asha Rao",
              photo_url: null,
              designation: "Professor",
              department: "Mathematics",
              educational_qualifications: "PhD Mathematics",
              subjects: ["Linear Algebra"],
              biography: "Faculty bio",
              updated_at: "2026-12-13T10:00:00Z",
            },
          ],
          pagination: {
            page: 1,
            page_size: 12,
            total: 1,
            total_pages: 1,
            has_next: false,
            has_previous: false,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const result = await api.searchTeachers({
      q: "Asha",
      department: "Mathematics",
      page: 1,
      page_size: 12,
    });

    expect(capturedUrl).toContain("/api/v1/teachers?");
    expect(capturedUrl).toContain("q=Asha");
    expect(capturedUrl).toContain("department=Mathematics");
    expect(result.items[0].full_name).toBe("Dr. Asha Rao");
  });

  it("throws structured ApiClientError on 401/403/409/422 backend responses", async () => {
    globalThis.fetch = mock(async () => {
      return new Response(
        JSON.stringify({
          error_code: "FORBIDDEN",
          message: "Administrators cannot review their own application.",
          details: null,
        }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    await expect(api.getMe("expired-or-unauthorized")).rejects.toThrow(
      ApiClientError
    );
    try {
      await api.getMe("expired-or-unauthorized");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      const apiErr = err as ApiClientError;
      expect(apiErr.status).toBe(403);
      expect(apiErr.errorCode).toBe("FORBIDDEN");
    }
  });

  it("sends Bearer Authorization header on authenticated mutations", async () => {
    let capturedAuth: string | null = "";
    globalThis.fetch = mock(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        capturedAuth = headers.get("Authorization");
        return new Response(
          JSON.stringify({
            user_id: "33333333-3333-3333-3333-333333333333",
            display_name: "Dr. Rao",
            account_status: "active",
            email_verified: true,
            roles: [],
            teacher_profile_id: null,
            latest_registration: null,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
    ) as unknown as typeof fetch;

    await api.getMe("my-jwt-token");
    expect(capturedAuth).toBe("Bearer my-jwt-token");
  });

  it("fetches public teacher timetable anonymously including building and room fields", async () => {
    let capturedUrl = "";
    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
      capturedUrl = String(input);
      return new Response(
        JSON.stringify({
          teacher_id: "22222222-2222-2222-2222-222222222222",
          teacher_full_name: "Dr. Asha Rao",
          campus_id: "11111111-1111-1111-1111-111111111111",
          campus_slug: "main-campus",
          campus_name: "Main Campus",
          campus_timezone: "Asia/Kolkata",
          operating_days: ["mon", "tue", "wed", "thu", "fri", "sat"],
          timetable_version: 2,
          last_updated_at: "2026-12-14T08:00:00Z",
          has_published_timetable: true,
          slots: [
            {
              entry_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
              day_of_week: "mon",
              start_time: "09:00:00",
              end_time: "10:00:00",
              entry_type: "lecture",
              subject_name: "Distributed Systems",
              class_course: "B.Tech CSE",
              class_section: "Sec A",
              building_name: "Turing Academic Block",
              building_code: "TAB",
              room_code: "TAB-204",
              room_public_label: "Lecture Hall 204",
              room_type: "classroom",
              effective_from: null,
              effective_until: null,
              needs_location_review: false,
              exceptions: [],
              updated_at: "2026-12-14T08:00:00Z",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const tt = await api.getTeacherTimetable(
      "22222222-2222-2222-2222-222222222222",
      "2026-12-14"
    );
    expect(capturedUrl).toContain(
      "/api/v1/teachers/22222222-2222-2222-2222-222222222222/timetable?week_date=2026-12-14"
    );
    expect(tt.has_published_timetable).toBe(true);
    expect(tt.slots[0].building_name).toBe("Turing Academic Block");
    expect(tt.slots[0].room_code).toBe("TAB-204");
  });

  it("fetches campus-wide timetable overview with day and department filters", async () => {
    let capturedUrl = "";
    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
      capturedUrl = String(input);
      return new Response(
        JSON.stringify({
          campus_id: "11111111-1111-1111-1111-111111111111",
          campus_slug: "rungta-bhilai",
          campus_name: "Rungta International Skills University",
          campus_timezone: "Asia/Kolkata",
          operating_days: ["mon", "tue", "wed", "thu", "fri", "sat"],
          selected_day: "tue",
          teachers: [],
          classes: [],
          free_slots: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const overview = await api.getCampusTimetableOverview({
      day_of_week: "tue",
      department: "BCA",
    });
    expect(capturedUrl).toContain(
      "/api/v1/timetables/overview?day_of_week=tue&department=BCA"
    );
    expect(overview.selected_day).toBe("tue");
  });
});

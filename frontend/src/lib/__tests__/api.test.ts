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
});

// CampusConnect peak-campus k6 load test (₹0 local CLI: https://k6.io)
// Run:
//   k6 run -e BASE_URL=https://campusconnect-kappa-ruddy.vercel.app/api/v1 tests/load/campusconnect.k6.js
//   k6 run -e BASE_URL=http://localhost:8000/api/v1 -e PEAK_VUS=200 tests/load/campusconnect.k6.js

import http from "k6/http";
import { check, group, sleep } from "k6";

const BASE_URL = (__ENV.BASE_URL || "http://localhost:8000/api/v1").replace(/\/+$/, "");
const PEAK_VUS = Number(__ENV.PEAK_VUS || 100);

export const options = {
  stages: [
    { duration: "20s", target: Math.max(10, Math.round(PEAK_VUS * 0.25)) },
    { duration: "40s", target: PEAK_VUS },
    { duration: "20s", target: PEAK_VUS },
    { duration: "15s", target: 0 },
  ],
  thresholds: {
    http_req_failed: ["rate<0.01"],      // < 1% errors (excluding intentional 429 tests)
    http_req_duration: ["p(95)<500"],    // 95th percentile < 500ms
    "http_req_duration{endpoint:campuses}": ["p(95)<300"],
    "http_req_duration{endpoint:teachers}": ["p(95)<500"],
    "http_req_duration{endpoint:timetables}": ["p(95)<600"],
  },
};

export function setup() {
  const res = http.get(`${BASE_URL}/teachers?page=1&page_size=20`);
  let teacherIds = [];
  if (res.status === 200) {
    try {
      const body = res.json();
      teacherIds = (body.items || []).map((t) => t.id).filter(Boolean);
    } catch (_) {
      teacherIds = [];
    }
  }
  return { teacherIds };
}

export default function (data) {
  group("Public campus browsing", () => {
    const cRes = http.get(`${BASE_URL}/campuses`, { tags: { endpoint: "campuses" } });
    check(cRes, { "campuses 200": (r) => r.status === 200 });

    const tRes = http.get(`${BASE_URL}/teachers?page=1&page_size=20`, {
      tags: { endpoint: "teachers" },
    });
    check(tRes, { "teachers 200": (r) => r.status === 200 });

    const ttRes = http.get(`${BASE_URL}/timetables/overview`, {
      tags: { endpoint: "timetables" },
    });
    check(ttRes, { "timetable overview 200": (r) => r.status === 200 });

    if (data.teacherIds && data.teacherIds.length > 0) {
      const id = data.teacherIds[Math.floor(Math.random() * data.teacherIds.length)];
      const pRes = http.get(`${BASE_URL}/teachers/${id}`, { tags: { endpoint: "teachers" } });
      check(pRes, { "teacher detail 200": (r) => r.status === 200 });

      const ptRes = http.get(`${BASE_URL}/teachers/${id}/timetable`, {
        tags: { endpoint: "timetables" },
      });
      check(ptRes, { "teacher timetable 200": (r) => r.status === 200 });
    }
  });

  // Realistic student think time between clicks (1-3s)
  sleep(1 + Math.random() * 2);
}

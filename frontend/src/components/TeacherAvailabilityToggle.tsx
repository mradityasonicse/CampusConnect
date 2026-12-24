"use client";

import { useCallback, useEffect, useState } from "react";
import { Radio } from "lucide-react";

import { api, ApiClientError } from "@/lib/api";
import type { TeacherAvailability, TeacherAvailabilityStatus } from "@/lib/types";

const STATUS_OPTIONS: {
  id: TeacherAvailabilityStatus;
  label: string;
  activeClass: string;
}[] = [
  { id: "available", label: "Available", activeClass: "bg-emerald-700 text-white border-emerald-700" },
  { id: "in_class", label: "In Class", activeClass: "bg-sky-700 text-white border-sky-700" },
  { id: "busy", label: "Busy", activeClass: "bg-amber-600 text-white border-amber-600" },
  { id: "on_leave", label: "On Leave", activeClass: "bg-rose-700 text-white border-rose-700" },
  { id: "unspecified", label: "Clear", activeClass: "bg-slate-700 text-white border-slate-700" },
];

export function TeacherAvailabilityToggle({ accessToken }: { accessToken: string }) {
  const [current, setCurrent] = useState<TeacherAvailability | null>(null);
  const [note, setNote] = useState("");
  const [hours, setHours] = useState(12);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api.getMyAvailability(accessToken);
      setCurrent(data);
      setNote(data.note ?? "");
    } catch {
      // Gracefully keep card quiet if migration isn't applied yet.
    }
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const setStatus = async (status: TeacherAvailabilityStatus) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await api.updateMyAvailability(accessToken, {
        status,
        note: status === "unspecified" ? null : note.trim() || null,
        expires_in_hours: hours,
      });
      setCurrent(updated);
      if (status === "unspecified") {
        setNote("");
        setMessage("Live status cleared.");
      } else {
        setMessage(`Live status set to "${status.replace("_", " ")}" (auto-clears in ${hours}h).`);
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Unable to update live status."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="editorial-card rounded-2xl p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-serif text-2xl text-[var(--ink-primary)]">
            <Radio className="h-5 w-5 text-emerald-700" />
            Live Availability Status
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
            Tell students right now if you&apos;re in your cabin, in class, or on
            leave. Auto-expires so stale statuses never stay stuck.
          </p>
        </div>
        <select
          value={hours}
          onChange={(e) => setHours(Number(e.target.value))}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
          aria-label="Auto-expire duration"
        >
          <option value={2}>Auto-clear: 2h</option>
          <option value={4}>Auto-clear: 4h</option>
          <option value={12}>Auto-clear: 12h</option>
          <option value={24}>Auto-clear: 24h</option>
          <option value={72}>Auto-clear: 3 days</option>
        </select>
      </div>

      <input
        type="text"
        maxLength={160}
        placeholder="Optional short note (e.g. Cabin B-204 until 4 PM, or Returning Friday)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
      />

      <div className="mt-3 flex flex-wrap gap-2">
        {STATUS_OPTIONS.map((opt) => {
          const isActive = (current?.status ?? "unspecified") === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={busy}
              onClick={() => void setStatus(opt.id)}
              className={`btn-press rounded-full border px-4 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                isActive
                  ? opt.activeClass
                  : "border-slate-200 bg-white text-slate-700 hover:border-[#173f32]"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
      {message && <p className="mt-2 text-xs text-emerald-800">{message}</p>}
    </section>
  );
}

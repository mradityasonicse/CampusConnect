"use client";

import { useState } from "react";
import { Download, FileSpreadsheet, Play, UploadCloud } from "lucide-react";

import { api, ApiClientError } from "@/lib/api";
import type { BulkInvitationImportResponse } from "@/lib/types";

function escapeCsvCell(raw: string | null | undefined): string {
  const val = String(raw ?? "");
  // Neutralize spreadsheet formula injection (OWASP CSV injection defense)
  const neutralized = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const TEMPLATE_CSV = [
  "email,full_name,notes",
  "dr.sharma@college.edu,Dr. R. Sharma,CSE Department",
  "prof.verma@college.edu,Prof. P. Verma,AI & DS Department",
].join("\n");

export function BulkFacultyImportCard({
  accessToken,
  campusId,
  onImported,
}: {
  accessToken: string | null;
  campusId: string;
  onImported?: () => void;
}) {
  const [csvText, setCsvText] = useState("");
  const [expiresDays, setExpiresDays] = useState(14);
  const [result, setResult] = useState<BulkInvitationImportResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runImport = async (dryRun: boolean) => {
    if (!accessToken || !campusId || !csvText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.bulkImportTeacherInvitations(accessToken, campusId, {
        csv_text: csvText,
        expires_in_days: expiresDays,
        dry_run: dryRun,
      });
      setResult(res);
      if (!dryRun && res.created_count > 0) {
        onImported?.();
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Bulk import failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 262_144) {
      setError("CSV file must be 256 KB or smaller (up to 250 faculty rows).");
      return;
    }
    const text = await file.text();
    setCsvText(text);
    setResult(null);
    setError(null);
    e.target.value = "";
  };

  const downloadIssuedLinks = () => {
    if (!result || result.dry_run) return;
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const lines = [
      "row,email,full_name,status,invite_link,error",
      ...result.rows.map((r) =>
        [
          String(r.row_number),
          escapeCsvCell(r.invited_email),
          escapeCsvCell(r.invited_full_name),
          escapeCsvCell(r.status),
          escapeCsvCell(
            r.invite_token
              ? `${origin}/auth/register?invite=${encodeURIComponent(r.invite_token)}`
              : ""
          ),
          escapeCsvCell(r.error),
        ].join(",")
      ),
    ];
    downloadTextFile("campusconnect-issued-invites.csv", lines.join("\n"));
  };

  return (
    <section className="editorial-card mt-6 rounded-2xl border border-slate-200 bg-white/95 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-serif text-2xl text-slate-900">
            <FileSpreadsheet className="h-5 w-5 text-[#173f32]" />
            Bulk CSV Faculty Import (Dry-Run + Invite Batch)
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Onboard up to 250 faculty accounts at once. Always preview with
            dry-run validation before issuing secure one-time invite tokens.
          </p>
        </div>
        <button
          type="button"
          onClick={() => downloadTextFile("faculty-import-template.csv", TEMPLATE_CSV)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-[#173f32] hover:text-[#173f32]"
        >
          <Download className="h-3.5 w-3.5" />
          Download Template CSV
        </button>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-700 hover:border-[#173f32] sm:col-span-4">
          <UploadCloud className="h-4 w-4" />
          Upload .csv file (&le; 256 KB)
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>
        <div className="flex items-center gap-2 text-xs text-slate-600 sm:col-span-4">
          <label htmlFor="bulk-expiry" className="shrink-0 font-medium">
            Expires (days):
          </label>
          <input
            id="bulk-expiry"
            type="number"
            min={1}
            max={30}
            value={expiresDays}
            onChange={(e) => setExpiresDays(Math.max(1, Math.min(30, Number(e.target.value) || 14)))}
            className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
          />
        </div>
      </div>

      <textarea
        rows={5}
        value={csvText}
        onChange={(e) => {
          setCsvText(e.target.value);
          setResult(null);
        }}
        placeholder={TEMPLATE_CSV}
        className="mt-3 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800"
      />

      {error && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          {error}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy || !csvText.trim() || !campusId}
          onClick={() => void runImport(true)}
          className="btn-press inline-flex items-center gap-1.5 rounded-lg border border-[#173f32] bg-white px-4 py-2 text-xs font-medium text-[#173f32] disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          {busy ? "Checking..." : "Validate (Dry Run)"}
        </button>
        <button
          type="button"
          disabled={busy || !result || !result.dry_run || result.valid_count === 0}
          onClick={() => void runImport(false)}
          className="btn-press sv-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium disabled:opacity-50"
        >
          Issue {result?.dry_run ? result.valid_count : 0} Invitations
        </button>
        {result && !result.dry_run && result.created_count > 0 && (
          <button
            type="button"
            onClick={downloadIssuedLinks}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
          >
            <Download className="h-3.5 w-3.5" />
            Download Invite Links CSV
          </button>
        )}
      </div>

      {result && (
        <div className="mt-4 space-y-2">
          <div className="flex flex-wrap gap-2 text-[11px] font-medium">
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-800">
              Total: {result.total_rows}
            </span>
            <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-900">
              {result.dry_run ? `Valid: ${result.valid_count}` : `Created: ${result.created_count}`}
            </span>
            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-900">
              Duplicates: {result.duplicate_count}
            </span>
            <span className="rounded-full bg-red-100 px-2.5 py-1 text-red-900">
              Invalid: {result.invalid_count}
            </span>
          </div>
          <div className="max-h-60 overflow-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3 py-2">Row</th>
                  <th className="px-3 py-2">Email</th>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.rows.map((r) => (
                  <tr key={`${r.row_number}-${r.invited_email}`}>
                    <td className="px-3 py-1.5 font-mono">{r.row_number}</td>
                    <td className="px-3 py-1.5">{r.invited_email}</td>
                    <td className="px-3 py-1.5">{r.invited_full_name || "—"}</td>
                    <td className="px-3 py-1.5 font-medium">{r.status}</td>
                    <td className="px-3 py-1.5 text-slate-600">
                      {r.error || (r.invite_token ? "Token issued (download CSV)" : "Ready")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

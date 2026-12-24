"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, MapPin, Save, ShieldCheck, UploadCloud } from "lucide-react";
import Link from "next/link";

import { useAuth } from "@/components/AuthProvider";
import { StatusBadge, TeacherPortalShell } from "@/components/PortalShells";
import { api, ApiClientError } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";
import type {
  ClosureRequest,
  PublicTaxonomyCatalog,
  TeacherPortalState,
} from "@/lib/types";

function resolvePhotoPreviewUrl(objectKey: string): string | null {
  const cleaned = objectKey.trim();
  if (!cleaned || cleaned.includes("..") || cleaned.includes("://") || cleaned.startsWith("/")) {
    return null;
  }
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, "");
  if (!base) return null;
  return `${base}/storage/v1/object/public/faculty-photos/${cleaned}`;
}

async function hasValidImageMagicBytes(
  file: File,
  declaredMime: "image/jpeg" | "image/png" | "image/webp"
): Promise<boolean> {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (declaredMime === "image/jpeg") {
    return header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  }
  if (declaredMime === "image/png") {
    return (
      header.length >= 8 &&
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47 &&
      header[4] === 0x0d &&
      header[5] === 0x0a &&
      header[6] === 0x1a &&
      header[7] === 0x0a
    );
  }
  // WebP: RIFF....WEBP
  return (
    header.length >= 12 &&
    header[0] === 0x52 &&
    header[1] === 0x49 &&
    header[2] === 0x46 &&
    header[3] === 0x46 &&
    header[8] === 0x57 &&
    header[9] === 0x45 &&
    header[10] === 0x42 &&
    header[11] === 0x50
  );
}

export default function TeacherProfileEditorPage() {
  const { accessToken, me } = useAuth();
  const [portal, setPortal] = useState<TeacherPortalState | null>(null);
  const [taxonomy, setTaxonomy] = useState<PublicTaxonomyCatalog | null>(null);
  const [closureRequests, setClosureRequests] = useState<ClosureRequest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [biography, setBiography] = useState("");
  const [employmentInfo, setEmploymentInfo] = useState("");
  const [teachingInterests, setTeachingInterests] = useState("");
  const [photoKey, setPhotoKey] = useState("");
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [departmentId, setDepartmentId] = useState("");
  const [designationId, setDesignationId] = useState("");
  const [officeRoomId, setOfficeRoomId] = useState("");
  const [subjectIds, setSubjectIds] = useState<string[]>([]);
  const [primarySubjectId, setPrimarySubjectId] = useState("");

  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [closureReason, setClosureReason] = useState("");

  const [savingDirect, setSavingDirect] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [stagingPhoto, setStagingPhoto] = useState(false);
  const [submittingClosure, setSubmittingClosure] = useState(false);

  const hydrate = useCallback((state: TeacherPortalState) => {
    const rev = state.published_revision;
    setBiography(rev?.biography ?? "");
    setEmploymentInfo(rev?.employment_information ?? "");
    setTeachingInterests(rev?.teaching_interests ?? "");
    const nextPhotoKey = rev?.profile_photo_object_key ?? "";
    setPhotoKey(nextPhotoKey);
    setPhotoPreviewUrl(nextPhotoKey ? resolvePhotoPreviewUrl(nextPhotoKey) : null);
    setDepartmentId(rev?.department_id ?? "");
    setDesignationId(rev?.designation_id ?? "");
    setOfficeRoomId(rev?.office_room_id ?? "");
    const ids = rev?.subjects.map((s) => s.subject_id) ?? [];
    setSubjectIds(ids);
    setPrimarySubjectId(
      rev?.subjects.find((s) => s.is_primary)?.subject_id ?? ""
    );
    setContactEmail(state.private_contact.contact_email ?? "");
    setContactPhone(state.private_contact.contact_phone ?? "");
  }, []);

  const loadAll = useCallback(async () => {
    if (!accessToken || !me?.teacher_profile_id) return;
    try {
      const [state, closures] = await Promise.all([
        api.getTeacherPortal(accessToken),
        api.listMyClosureRequests(accessToken),
      ]);
      setPortal(state);
      setClosureRequests(closures);
      hydrate(state);
      const campuses = await api.listCampuses();
      const match = campuses.find((c) => c.id === state.campus_id);
      if (match) {
        setTaxonomy(await api.getPublicTaxonomy(match.slug));
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load profile editor."
      );
    }
  }, [accessToken, me?.teacher_profile_id, hydrate]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const toggleSubject = (id: string) => {
    setSubjectIds((prev) => {
      if (prev.includes(id)) {
        const next = prev.filter((s) => s !== id);
        if (primarySubjectId === id) setPrimarySubjectId(next[0] ?? "");
        return next;
      }
      return [...prev, id];
    });
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !accessToken) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Profile photo must be JPEG, PNG, or WebP.");
      return;
    }
    if (file.size > 2_097_152) {
      setError("Profile photo must be 2 MB or smaller.");
      return;
    }
    const mime = file.type as "image/jpeg" | "image/png" | "image/webp";
    setStagingPhoto(true);
    setError(null);
    setNotice(null);
    try {
      const validBytes = await hasValidImageMagicBytes(file, mime);
      if (!validBytes) {
        setError("Selected file contents do not match a valid JPEG, PNG, or WebP image.");
        return;
      }
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        setError("Storage client is not configured.");
        return;
      }
      const staged = await api.stagePhoto(accessToken, {
        filename: file.name,
        content_type: mime,
        size_bytes: file.size,
      });
      const { error: uploadErr } = await supabase.storage
        .from(staged.bucket)
        .upload(staged.object_key, file, {
          contentType: mime,
          upsert: false,
          cacheControl: "31536000",
        });
      if (uploadErr) {
        setError(`Upload failed: ${uploadErr.message}`);
        return;
      }
      setPhotoKey(staged.object_key);
      setPhotoPreviewUrl(
        staged.public_url ?? resolvePhotoPreviewUrl(staged.object_key)
      );
      setNotice(
        'Photo uploaded! Click "Publish Direct Changes" to show it on your public profile.'
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Unable to upload photo."
      );
    } finally {
      setStagingPhoto(false);
      e.target.value = "";
    }
  };

  const handleSaveDirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !portal?.published_revision) return;
    setSavingDirect(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await api.publishDirect(accessToken, {
        base_published_revision_id: portal.published_revision.id,
        biography: biography.trim() || null,
        employment_information: employmentInfo.trim() || null,
        teaching_interests: teachingInterests.trim() || null,
        profile_photo_object_key: photoKey.trim() || null,
        office_room_id: officeRoomId || null,
        department_id: departmentId || null,
        designation_id: designationId || null,
        subject_ids: subjectIds,
        primary_subject_id: primarySubjectId || null,
      });
      setPortal(updated);
      hydrate(updated);
      setNotice("Direct profile fields published.");
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to publish updates."
      );
    } finally {
      setSavingDirect(false);
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setSavingContact(true);
    setError(null);
    setNotice(null);
    try {
      const contact = await api.updatePrivateContact(accessToken, {
        contact_email: contactEmail.trim() || null,
        contact_phone: contactPhone.trim() || null,
      });
      setPortal((prev) => (prev ? { ...prev, private_contact: contact } : prev));
      setNotice("Private contact record updated.");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to update private contact."
      );
    } finally {
      setSavingContact(false);
    }
  };

  const handleSubmitClosure = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !closureReason.trim()) return;
    setSubmittingClosure(true);
    setError(null);
    setNotice(null);
    try {
      await api.submitClosureRequest(accessToken, {
        reason: closureReason.trim(),
      });
      setClosureReason("");
      setNotice(
        "Account closure request submitted for Campus Administrator review."
      );
      await loadAll();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to submit closure request."
      );
    } finally {
      setSubmittingClosure(false);
    }
  };

  const handleCancelClosure = async (closureId: string) => {
    if (!accessToken) return;
    setError(null);
    try {
      await api.cancelClosureRequest(accessToken, closureId);
      setNotice("Pending account closure request cancelled.");
      await loadAll();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to cancel closure request."
      );
    }
  };

  const locked =
    portal?.publication_state === "suspended" ||
    portal?.publication_state === "archived";
  const pendingClosure = closureRequests.find(
    (c) => c.status === "pending_review"
  );

  return (
    <TeacherPortalShell>
      {error && (
        <div className="mb-4 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-900">
          <Check className="h-4 w-4 shrink-0" />
          {notice}
        </div>
      )}

      {!portal ? (
        <div className="editorial-card h-72 animate-pulse rounded-2xl p-8" />
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <form
            onSubmit={handleSaveDirect}
            className="editorial-card space-y-5 rounded-2xl p-6 lg:col-span-8"
          >
            <div>
              <h1 className="font-serif text-3xl text-[var(--ink-primary)]">
                Profile Editor (Direct Publication)
              </h1>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                Updates to department, designation, subjects, biography, and
                internal fields apply immediately without admin review.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                  Department (Public)
                </label>
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  disabled={locked}
                  className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                >
                  <option value="">Select department</option>
                  {taxonomy?.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                  Designation (Public)
                </label>
                <select
                  value={designationId}
                  onChange={(e) => setDesignationId(e.target.value)}
                  disabled={locked}
                  className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                >
                  <option value="">Select designation</option>
                  {taxonomy?.designations.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                Biography (Public)
              </label>
              <textarea
                rows={4}
                disabled={locked}
                value={biography}
                onChange={(e) => setBiography(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                Subjects Taught (Public)
              </label>
              <div className="mt-2 flex flex-wrap gap-2">
                {taxonomy?.subjects.map((subj) => {
                  const selected = subjectIds.includes(subj.id);
                  const isPrimary = primarySubjectId === subj.id;
                  return (
                    <div key={subj.id} className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => toggleSubject(subj.id)}
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                          selected
                            ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-white"
                            : "border-[var(--border-hairline)] bg-[#f8fafc] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {subj.name}
                      </button>
                      {selected && (
                        <button
                          type="button"
                          onClick={() => setPrimarySubjectId(subj.id)}
                          className={`rounded px-1.5 py-1 font-mono text-[10px] ${
                            isPrimary
                              ? "bg-emerald-100 text-emerald-900"
                              : "bg-black/5 text-[var(--ink-muted)]"
                          }`}
                        >
                          {isPrimary ? "PRIMARY" : "set 1°"}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-[var(--border-hairline)] pt-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:col-span-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
                  <MapPin className="h-3.5 w-3.5 text-slate-700" />
                  Default Cabin &amp; Free-Time Building (Always Shown on Profile)
                </label>
                <p className="mt-1 text-[11px] text-slate-600">
                  Select the specific building and room/cabin where students can
                  find you during free time aside from lectures. This updates
                  your public student-facing profile immediately.
                </p>
                <select
                  value={officeRoomId}
                  onChange={(e) => setOfficeRoomId(e.target.value)}
                  disabled={locked}
                  className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">Not specified</option>
                  {portal.available_rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.building_name} &middot;{" "}
                      {r.public_label || r.room_code}
                      {r.floor_label ? ` (${r.floor_label})` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                  Profile Photo (JPEG/PNG/WebP &le; 2MB)
                </label>
                <div className="mt-1.5 flex items-center gap-3">
                  {photoPreviewUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photoPreviewUrl}
                      alt="Profile preview"
                      className="h-12 w-12 shrink-0 rounded-full border border-[var(--border-hairline)] object-cover"
                    />
                  )}
                  <label className="flex flex-1 cursor-pointer items-center justify-between gap-2 rounded-lg border border-dashed border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-xs text-[var(--ink-secondary)] hover:border-[var(--accent-cobalt)]">
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <UploadCloud className="h-4 w-4 shrink-0" />
                      {stagingPhoto
                        ? "Validating & uploading..."
                        : photoKey
                          ? "Replace uploaded photo..."
                          : "Select image to upload..."}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={locked || stagingPhoto}
                      onChange={handlePhotoSelect}
                      className="hidden"
                    />
                  </label>
                  {photoKey && !locked && (
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoKey("");
                        setPhotoPreviewUrl(null);
                      }}
                      className="rounded-lg border border-[var(--border-hairline)] px-2.5 py-2 text-xs text-[var(--ink-secondary)] hover:border-red-300 hover:text-red-700"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                  Employment Info (Internal)
                </label>
                <textarea
                  rows={2}
                  disabled={locked}
                  value={employmentInfo}
                  onChange={(e) => setEmploymentInfo(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                  Teaching Interests (Internal)
                </label>
                <textarea
                  rows={2}
                  disabled={locked}
                  value={teachingInterests}
                  onChange={(e) => setTeachingInterests(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingDirect || locked}
              className="btn-press inline-flex items-center gap-2 rounded-lg bg-[var(--ink-primary)] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {savingDirect ? "Publishing..." : "Publish Direct Changes"}
            </button>
          </form>

          <div className="space-y-6 lg:col-span-4">
            <form
              onSubmit={handleSaveContact}
              className="editorial-card space-y-3 rounded-2xl p-6"
            >
              <h2 className="font-serif text-2xl">Private Contact</h2>
              <p className="text-xs text-[var(--ink-secondary)]">
                Stored separately from revisions and never shown publicly.
              </p>
              <div>
                <label className="block text-xs font-medium uppercase text-[var(--ink-muted)]">
                  Contact Email
                </label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium uppercase text-[var(--ink-muted)]">
                  Contact Phone
                </label>
                <input
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={savingContact}
                className="btn-press rounded-lg border border-[var(--border-hairline)] bg-white px-3.5 py-2 text-xs font-medium hover:border-[var(--ink-primary)]"
              >
                {savingContact ? "Saving..." : "Update Private Contact"}
              </button>
            </form>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <ShieldCheck className="h-4 w-4 text-slate-700" />
                Two-Factor Security (MFA)
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Protect your faculty editing access with TOTP authenticator MFA
                (Google Authenticator / Authy).
              </p>
              <Link
                href="/auth/mfa"
                className="btn-press mt-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-[#3730a3]"
              >
                Configure MFA &rarr;
              </Link>
            </div>

            {/* Controlled Account Closure Request (§3.5 & §7) */}
            <div className="rounded-2xl border border-red-200 bg-red-50/60 p-5">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-red-950">
                <AlertTriangle className="h-4 w-4 text-red-700" />
                Account Closure Request
              </h2>
              <p className="mt-1 text-xs text-red-900">
                Requires verified email confirmation and Campus Administrator
                review (no self-approval). You can cancel before approval.
              </p>

              {pendingClosure ? (
                <div className="mt-3 rounded-xl border border-red-200 bg-white p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <StatusBadge status={pendingClosure.status} />
                    <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                      {new Date(pendingClosure.requested_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="mt-2 text-[var(--ink-secondary)]">
                    Reason: {pendingClosure.reason}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleCancelClosure(pendingClosure.id)}
                    className="mt-3 rounded-md border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-800"
                  >
                    Cancel Closure Request
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmitClosure} className="mt-3 space-y-2">
                  <textarea
                    rows={2}
                    required
                    placeholder="Reason for account closure..."
                    value={closureReason}
                    onChange={(e) => setClosureReason(e.target.value)}
                    className="w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={submittingClosure}
                    className="rounded-md bg-red-700 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                  >
                    {submittingClosure
                      ? "Submitting..."
                      : "Submit Closure Request"}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </TeacherPortalShell>
  );
}

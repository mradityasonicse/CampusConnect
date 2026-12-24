"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Archive,
  Clock,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  UserPlus,
} from "lucide-react";

import { BulkFacultyImportCard } from "@/components/BulkFacultyImportCard";
import { AdminPortalShell, StatusBadge } from "@/components/PortalShells";
import { api, ApiClientError } from "@/lib/api";
import { getRedoWindowStatus } from "@/lib/decisionWindow";
import { useAdminCampus } from "@/lib/useAdminCampus";
import type {
  AdminTaxonomyBundle,
  AdminTeacherProfileSummary,
} from "@/lib/types";

export default function AdminTeachersAndTaxonomyPage() {
  const { accessToken, selectedCampusId, setSelectedCampusId } =
    useAdminCampus();
  const [teachers, setTeachers] = useState<AdminTeacherProfileSummary[]>([]);
  const [taxonomy, setTaxonomy] = useState<AdminTaxonomyBundle | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [newDept, setNewDept] = useState("");
  const [newDesig, setNewDesig] = useState("");
  const [newSubj, setNewSubj] = useState("");
  const [newSubjDept, setNewSubjDept] = useState("");
  const [newBuilding, setNewBuilding] = useState("");
  const [newRoomCode, setNewRoomCode] = useState("");
  const [newRoomBldg, setNewRoomBldg] = useState("");
  const [newRoomType, setNewRoomType] = useState<
    "classroom" | "lab" | "office" | "other"
  >("classroom");

  const [newTeacherName, setNewTeacherName] = useState("");
  const [newTeacherDept, setNewTeacherDept] = useState("");
  const [newTeacherDesig, setNewTeacherDesig] = useState("Assistant Professor");
  const [newTeacherQual, setNewTeacherQual] = useState("");
  const [newTeacherRoom, setNewTeacherRoom] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  const load = useCallback(async () => {
    if (!accessToken || !selectedCampusId) return;
    try {
      const [teach, tax] = await Promise.all([
        api.listAdminTeachers(accessToken, selectedCampusId),
        api.getAdminTaxonomy(accessToken, selectedCampusId),
      ]);
      setTeachers(teach);
      setTaxonomy(tax);
      if (tax.buildings.length > 0 && !newRoomBldg) {
        setNewRoomBldg(tax.buildings[0].id);
      }
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to load teachers and taxonomy."
      );
    }
  }, [accessToken, selectedCampusId, newRoomBldg]);

  useEffect(() => {
    load();
  }, [load]);

  const updateLifecycle = async (
    profileId: string,
    action: "suspended" | "reinstated" | "archived"
  ) => {
    if (!accessToken || !selectedCampusId) return;
    const reason = reasons[profileId]?.trim();
    if (!reason) {
      setError("A reason is required for suspend, reinstate, or archive.");
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await api.updateAdminTeacherState(accessToken, selectedCampusId, profileId, {
        action,
        reason,
      });
      setReasons((p) => ({ ...p, [profileId]: "" }));
      setNotice(`Teacher profile ${action}.`);
      await load();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to update teacher state."
      );
    }
  };

  return (
    <AdminPortalShell
      selectedCampusId={selectedCampusId}
      onSelectCampusId={setSelectedCampusId}
    >
      <h1 className="font-serif text-4xl text-[var(--ink-primary)]">
        Faculty Lifecycle &amp; Campus Taxonomy
      </h1>
      <p className="mt-1 text-sm text-[var(--ink-secondary)]">
        Suspend, reinstate, or archive faculty profiles with mandatory audit
        reasons, and manage campus departments, titles, subjects, and rooms.
      </p>

      {error && (
        <div className="mt-4 rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-900">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-900">
          {notice}
        </div>
      )}

      {/* Direct Add Teacher (Admin Control) */}
      <section className="editorial-card mt-6 rounded-2xl border border-slate-200 bg-slate-50/90 p-5">
        <h2 className="flex items-center gap-2 font-serif text-2xl text-slate-900">
          <UserPlus className="h-5 w-5 text-slate-600" />
          Add New Teacher Directly
        </h2>
        <p className="mt-0.5 text-xs text-slate-600">
          Campus Admins can directly add or remove teachers and assign their
          free-time sitting building/cabin. Teachers can then edit their own
          details inside the Teacher Portal.
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              !accessToken ||
              !selectedCampusId ||
              !newTeacherName.trim() ||
              !newTeacherQual.trim()
            ) {
              return;
            }
            setError(null);
            setNotice(null);
            try {
              await api.addAdminTeacher(accessToken, selectedCampusId, {
                full_name: newTeacherName.trim(),
                department_name: newTeacherDept || "Computer Science",
                designation_name: newTeacherDesig.trim() || "Faculty",
                educational_qualifications: newTeacherQual.trim(),
                office_room_id: newTeacherRoom || null,
              });
              setNewTeacherName("");
              setNewTeacherQual("");
              setNotice("Teacher added and published to campus directory.");
              await load();
            } catch (err) {
              setError(
                err instanceof ApiClientError
                  ? err.message
                  : "Unable to add teacher."
              );
            }
          }}
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6"
        >
          <input
            type="text"
            required
            placeholder="Full name (e.g. Dr. Priya Verma)"
            value={newTeacherName}
            onChange={(e) => setNewTeacherName(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs lg:col-span-2"
          />
          <select
            value={newTeacherDept}
            onChange={(e) => setNewTeacherDept(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
          >
            <option value="">Department...</option>
            {taxonomy?.departments.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Designation"
            value={newTeacherDesig}
            onChange={(e) => setNewTeacherDesig(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
          />
          <input
            type="text"
            required
            placeholder="Qualifications (e.g. Ph.D. CSE)"
            value={newTeacherQual}
            onChange={(e) => setNewTeacherQual(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="btn-press sv-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Add Teacher
          </button>
          {taxonomy && taxonomy.rooms.length > 0 && (
            <select
              value={newTeacherRoom}
              onChange={(e) => setNewTeacherRoom(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs sm:col-span-2 lg:col-span-3"
            >
              <option value="">
                Optional: Free-time sitting building &amp; cabin...
              </option>
              {taxonomy.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.building_name} &middot; {r.public_label || r.room_code}
                </option>
              ))}
            </select>
          )}
        </form>
      </section>

      <BulkFacultyImportCard
        accessToken={accessToken}
        campusId={selectedCampusId}
        onImported={() => {
          void load();
        }}
      />

      {/* Faculty Lifecycle */}
      <section className="mt-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-2xl">Faculty Profiles</h2>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 font-mono text-[10px] font-semibold text-amber-900">
            <Clock className="h-3 w-3" />
            Undo/Redo available for 6 hours after Suspend / Archive
          </span>
        </div>
        {teachers.length === 0 ? (
          <div className="editorial-card rounded-xl p-8 text-center text-sm text-[var(--ink-muted)]">
            No approved faculty profiles yet.
          </div>
        ) : (
          teachers.map((t) => {
            const redoInfo = t.last_state_changed_at
              ? getRedoWindowStatus(t.last_state_changed_at, nowMs)
              : null;
            return (
              <div
                key={t.profile_id}
                className="editorial-card flex flex-col justify-between gap-4 rounded-xl p-5 md:flex-row md:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-serif text-2xl">
                      {t.full_name ?? "Unnamed Teacher"}
                    </h3>
                    <StatusBadge status={t.publication_state} />
                    {redoInfo?.allowed && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
                        <Clock className="h-3 w-3" />
                        Undoable · {redoInfo.remainingLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    {[t.designation_name, t.department_name]
                      .filter(Boolean)
                      .join(" · ") || "No taxonomy assigned"}{" "}
                    &middot; Rev #{t.current_revision_no}
                  </p>
                  {(t.suspension_reason || t.archive_reason) && (
                    <p className="mt-1 text-xs text-red-700">
                      Reason: {t.suspension_reason || t.archive_reason}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {redoInfo?.allowed && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!accessToken || !selectedCampusId) return;
                        setError(null);
                        setNotice(null);
                        try {
                          await api.redoTeacherState(
                            accessToken,
                            selectedCampusId,
                            t.profile_id,
                            {
                              reason:
                                reasons[t.profile_id]?.trim() ||
                                "Admin undid teacher state change within 6 hours",
                            }
                          );
                          setNotice(
                            `Restored previous state for ${t.full_name ?? "teacher"} within 6-hour window.`
                          );
                          await load();
                        } catch (err) {
                          setError(
                            err instanceof ApiClientError
                              ? err.message
                              : "Unable to undo teacher state change."
                          );
                        }
                      }}
                      className="btn-press inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Undo ({t.last_state_action})
                    </button>
                  )}
                  {t.publication_state !== "archived" && (
                    <>
                      <input
                        type="text"
                        placeholder="Mandatory reason..."
                        value={reasons[t.profile_id] ?? ""}
                        onChange={(e) =>
                          setReasons((p) => ({
                            ...p,
                            [t.profile_id]: e.target.value,
                          }))
                        }
                        className="w-48 rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs"
                      />
                      {t.publication_state === "suspended" ? (
                        <button
                          type="button"
                          onClick={() =>
                            updateLifecycle(t.profile_id, "reinstated")
                          }
                          className="btn-press inline-flex items-center gap-1 rounded-md bg-[var(--accent-emerald)] px-3 py-1.5 text-xs font-medium text-white"
                        >
                          <PlayCircle className="h-3.5 w-3.5" />
                          Reinstate
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            updateLifecycle(t.profile_id, "suspended")
                          }
                          className="btn-press inline-flex items-center gap-1 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white"
                        >
                          <PauseCircle className="h-3.5 w-3.5" />
                          Suspend
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => updateLifecycle(t.profile_id, "archived")}
                        className="btn-press inline-flex items-center gap-1 rounded-md bg-red-700 px-3 py-1.5 text-xs font-medium text-white"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        Remove / Archive
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* Taxonomy & Internal Rooms */}
      {taxonomy && (
        <section className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="editorial-card rounded-xl p-5">
            <h2 className="font-serif text-2xl">Departments</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!accessToken || !newDept.trim()) return;
                await api.createDepartment(accessToken, selectedCampusId, {
                  name: newDept.trim(),
                });
                setNewDept("");
                await load();
              }}
              className="mt-3 flex gap-2"
            >
              <input
                type="text"
                placeholder="New department"
                value={newDept}
                onChange={(e) => setNewDept(e.target.value)}
                className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-[var(--ink-primary)] px-3 py-1.5 text-xs font-medium text-white"
              >
                Add
              </button>
            </form>
            <ul className="mt-3 divide-y divide-[var(--border-hairline)] text-sm">
              {taxonomy.departments.map((d) => (
                <li
                  key={d.id}
                  className="flex items-center justify-between py-2"
                >
                  <span>{d.name}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!accessToken) return;
                      await api.updateDepartment(
                        accessToken,
                        selectedCampusId,
                        d.id,
                        { is_active: !d.is_active }
                      );
                      await load();
                    }}
                    className="font-mono text-[11px] text-[var(--accent-cobalt)]"
                  >
                    {d.is_active ? "Active" : "Inactive"}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="editorial-card rounded-xl p-5">
            <h2 className="font-serif text-2xl">Designations</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!accessToken || !newDesig.trim()) return;
                await api.createDesignation(accessToken, selectedCampusId, {
                  name: newDesig.trim(),
                });
                setNewDesig("");
                await load();
              }}
              className="mt-3 flex gap-2"
            >
              <input
                type="text"
                placeholder="New designation"
                value={newDesig}
                onChange={(e) => setNewDesig(e.target.value)}
                className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-[var(--ink-primary)] px-3 py-1.5 text-xs font-medium text-white"
              >
                Add
              </button>
            </form>
            <ul className="mt-3 divide-y divide-[var(--border-hairline)] text-sm">
              {taxonomy.designations.map((g) => (
                <li
                  key={g.id}
                  className="flex items-center justify-between py-2"
                >
                  <span>{g.name}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!accessToken) return;
                      await api.updateDesignation(
                        accessToken,
                        selectedCampusId,
                        g.id,
                        { is_active: !g.is_active }
                      );
                      await load();
                    }}
                    className="font-mono text-[11px] text-[var(--accent-cobalt)]"
                  >
                    {g.is_active ? "Active" : "Inactive"}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="editorial-card rounded-xl p-5">
            <h2 className="font-serif text-2xl">Subjects</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!accessToken || !newSubj.trim()) return;
                await api.createSubject(accessToken, selectedCampusId, {
                  name: newSubj.trim(),
                  department_id: newSubjDept || null,
                });
                setNewSubj("");
                await load();
              }}
              className="mt-3 flex flex-wrap gap-2"
            >
              <input
                type="text"
                placeholder="New subject"
                value={newSubj}
                onChange={(e) => setNewSubj(e.target.value)}
                className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-1.5 text-xs"
              />
              <select
                value={newSubjDept}
                onChange={(e) => setNewSubjDept(e.target.value)}
                className="rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-2 py-1.5 text-xs"
              >
                <option value="">No department</option>
                {taxonomy.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="rounded-lg bg-[var(--ink-primary)] px-3 py-1.5 text-xs font-medium text-white"
              >
                Add
              </button>
            </form>
            <ul className="mt-3 divide-y divide-[var(--border-hairline)] text-sm">
              {taxonomy.subjects.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between py-2"
                >
                  <span>{s.name}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!accessToken) return;
                      await api.updateSubject(
                        accessToken,
                        selectedCampusId,
                        s.id,
                        { is_active: !s.is_active }
                      );
                      await load();
                    }}
                    className="font-mono text-[11px] text-[var(--accent-cobalt)]"
                  >
                    {s.is_active ? "Active" : "Inactive"}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="editorial-card rounded-xl p-5">
            <h2 className="font-serif text-2xl">
              Buildings &amp; Rooms Directory
            </h2>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">
              Deactivating a building or room flags affected timetable slots for
              teacher correction without silently altering public history.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!accessToken || !newBuilding.trim()) return;
                await api.createBuilding(accessToken, selectedCampusId, {
                  name: newBuilding.trim(),
                });
                setNewBuilding("");
                await load();
              }}
              className="mt-3 flex gap-2"
            >
              <input
                type="text"
                placeholder="New building"
                value={newBuilding}
                onChange={(e) => setNewBuilding(e.target.value)}
                className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-[var(--ink-primary)] px-3 py-1.5 text-xs font-medium text-white"
              >
                Add Building
              </button>
            </form>
            <ul className="mt-2 divide-y divide-[var(--border-hairline)] text-xs">
              {taxonomy.buildings.map((b) => (
                <li
                  key={b.id}
                  className="flex items-center justify-between py-1.5"
                >
                  <span>
                    {b.name} {b.code ? `(${b.code})` : ""}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!accessToken) return;
                      await api.updateBuilding(
                        accessToken,
                        selectedCampusId,
                        b.id,
                        { is_active: !b.is_active }
                      );
                      await load();
                    }}
                    className="font-mono text-[11px] text-[var(--accent-cobalt)]"
                  >
                    {b.is_active ? "Active" : "Inactive"}
                  </button>
                </li>
              ))}
            </ul>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!accessToken || !newRoomBldg || !newRoomCode.trim()) return;
                await api.createRoom(accessToken, selectedCampusId, {
                  building_id: newRoomBldg,
                  room_code: newRoomCode.trim(),
                  room_type: newRoomType,
                });
                setNewRoomCode("");
                await load();
              }}
              className="mt-3 flex flex-wrap gap-2"
            >
              <select
                value={newRoomBldg}
                onChange={(e) => setNewRoomBldg(e.target.value)}
                className="rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-2 py-1.5 text-xs"
              >
                <option value="">Building...</option>
                {taxonomy.buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Room code"
                value={newRoomCode}
                onChange={(e) => setNewRoomCode(e.target.value)}
                className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-3 py-1.5 text-xs"
              />
              <select
                value={newRoomType}
                onChange={(e) =>
                  setNewRoomType(
                    e.target.value as "classroom" | "lab" | "office" | "other"
                  )
                }
                className="rounded-lg border border-[var(--border-hairline)] bg-[#f8fafc] px-2 py-1.5 text-xs"
              >
                <option value="classroom">Classroom</option>
                <option value="lab">Lab</option>
                <option value="office">Office</option>
                <option value="other">Other</option>
              </select>
              <button
                type="submit"
                className="rounded-lg bg-[var(--ink-primary)] px-3 py-1.5 text-xs font-medium text-white"
              >
                Add Room
              </button>
            </form>
            <ul className="mt-3 divide-y divide-[var(--border-hairline)] text-xs">
              {taxonomy.rooms.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between py-2"
                >
                  <span>
                    {r.building_name} &middot;{" "}
                    <strong className="font-mono">{r.room_code}</strong>{" "}
                    <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                      ({r.room_type ?? "classroom"})
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!accessToken) return;
                      await api.updateRoom(
                        accessToken,
                        selectedCampusId,
                        r.id,
                        { is_active: !r.is_active }
                      );
                      await load();
                    }}
                    className="font-mono text-[11px] text-[var(--accent-cobalt)]"
                  >
                    {r.is_active ? "Active" : "Inactive"}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </AdminPortalShell>
  );
}

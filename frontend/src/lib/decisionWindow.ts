/**
 * Shared 6-hour Admin decision redo/undo window utility.
 * Covers teacher registration approvals/rejections, sensitive profile change
 * decisions, account closure approvals/rejections, and teacher state changes.
 */

export const REDO_WINDOW_HOURS = 6;
export const REDO_WINDOW_MS = REDO_WINDOW_HOURS * 60 * 60 * 1000;

export interface RedoWindowStatus {
  allowed: boolean;
  remainingMs: number;
  remainingLabel: string;
  expiresAtIso: string | null;
}

export function getRedoWindowStatus(
  decidedAtIso: string | null | undefined,
  nowMs: number = Date.now()
): RedoWindowStatus {
  if (!decidedAtIso) {
    return {
      allowed: false,
      remainingMs: 0,
      remainingLabel: "Not decided",
      expiresAtIso: null,
    };
  }
  const decidedMs = new Date(decidedAtIso).getTime();
  if (!Number.isFinite(decidedMs)) {
    return {
      allowed: false,
      remainingMs: 0,
      remainingLabel: "Invalid timestamp",
      expiresAtIso: null,
    };
  }
  const expiresMs = decidedMs + REDO_WINDOW_MS;
  const remainingMs = Math.max(0, expiresMs - nowMs);
  if (remainingMs <= 0) {
    return {
      allowed: false,
      remainingMs: 0,
      remainingLabel: "6h redo window expired",
      expiresAtIso: new Date(expiresMs).toISOString(),
    };
  }
  const totalMinutes = Math.floor(remainingMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const remainingLabel =
    hours > 0 ? `${hours}h ${minutes}m left` : `${Math.max(1, minutes)}m left`;
  return {
    allowed: true,
    remainingMs,
    remainingLabel,
    expiresAtIso: new Date(expiresMs).toISOString(),
  };
}

// The outline part of the hourly SZSP deadline job (SZSP copy view spec REQ-SZ10, DD-SZ10, DD-SZ13, Q-SZ07; #1023): at
// bronze, silver and gold SZSP takes a session's outline until 3 h before its start (green has no outline deadline).
// From 24 h before that deadline (27 h before the start) — or at the first run after a later-created session appears in
// that window — a planned school session without an outline in Vereino (D-038) is reminded about once, to the group's
// coaches and assistants and the section's coordinators. Pure and safe for the client bundle; the idempotency key, which
// needs `node:crypto`, lives in `szsp-fingerprint.ts`.
import { isHigherSzspLevel, type SzspLevel } from './szsp'

/** Hours before the session start by which SZSP needs the outline (higher levels only). */
export const SZSP_OUTLINE_DEADLINE_HOURS = 3

/** How long before the outline deadline the reminder goes out (Q-SZ07: the same lead as the lock reminder). */
export const SZSP_OUTLINE_REMINDER_HOURS = 24

const HOUR_MS = 3_600_000

/** The instant SZSP stops taking the session's outline; null at green, which has no outline deadline. */
export function szspOutlineDeadlineAt(level: SzspLevel, startAt: Date): Date | null {
  if (!isHigherSzspLevel(level)) return null
  return new Date(startAt.getTime() - SZSP_OUTLINE_DEADLINE_HOURS * HOUR_MS)
}

/**
 * The starts of the sessions whose outline reminder is due at `now`: `deadline − 24 h ≤ now < deadline`, i.e. a start
 * in (`now + 3 h`, `now + 27 h`]; null at green. The job reads that window, then `szspOutlineReminderDue` decides.
 */
export function szspOutlineReminderWindow(level: SzspLevel, now: Date): { after: Date; until: Date } | null {
  if (!isHigherSzspLevel(level)) return null
  const after = new Date(now.getTime() + SZSP_OUTLINE_DEADLINE_HOURS * HOUR_MS)
  return { after, until: new Date(after.getTime() + SZSP_OUTLINE_REMINDER_HOURS * HOUR_MS) }
}

export type SzspOutlineSession = {
  status: string
  startAt: Date
  szspOutlineRemindedAt?: Date | null
}

/**
 * Spec *Outline reminder due*, without the outline itself (the job asks `training` for that): a higher level, a planned
 * session not reminded before, and `now` in [deadline − 24 h, deadline).
 */
export function szspOutlineReminderDue(level: SzspLevel, session: SzspOutlineSession, now: Date): boolean {
  const deadline = szspOutlineDeadlineAt(level, session.startAt)
  if (deadline === null || session.status !== 'planned' || session.szspOutlineRemindedAt) return false
  const at = now.getTime()
  return deadline.getTime() - SZSP_OUTLINE_REMINDER_HOURS * HOUR_MS <= at && at < deadline.getTime()
}

/** One session of an outline run with who hears about it; `leaderIds` are the group's coaches and assistants. */
export type SzspOutlineSessionEntry = {
  occurrenceId: string
  groupId: string
  team: string
  startAt: Date
  endAt: Date
  recipientIds: readonly string[]
  leaderIds: readonly string[]
}

export type SzspOutlineDigest = {
  /** The person's sessions by start, then id. */
  sessions: SzspOutlineSessionEntry[]
  /** Whether the person leads the first session's group: the link opens it as the coach, else as the coordinator. */
  leadsFirst: boolean
}

/** One digest per recipient and run (DD-SZ10): every session the person coaches or coordinates, by start. */
export function szspOutlineDigests(sessions: readonly SzspOutlineSessionEntry[]): Map<string, SzspOutlineDigest> {
  const byPerson = new Map<string, SzspOutlineSessionEntry[]>()
  for (const session of sessions) {
    for (const personId of new Set(session.recipientIds)) {
      byPerson.set(personId, [...(byPerson.get(personId) ?? []), session])
    }
  }
  const digests = new Map<string, SzspOutlineDigest>()
  for (const [personId, list] of byPerson) {
    const sorted = [...list].sort(
      (a, b) => a.startAt.getTime() - b.startAt.getTime() || a.occurrenceId.localeCompare(b.occurrenceId),
    )
    digests.set(personId, { sessions: sorted, leadsFirst: sorted[0].leaderIds.includes(personId) })
  }
  return digests
}

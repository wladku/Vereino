// The attendance part of the "Do SZSP" view and its lock reminder (SZSP copy view spec REQ-SZ07…REQ-SZ09, DD-SZ10…
// DD-SZ12, Q-SZ02; #1022): SZSP keeps every player's attendance per session as present, excused or absent and locks the
// list 216 h (green) or 72 h (bronze, silver, gold) after the session — counted from its end (DD-SZ11 as revised by
// the owner's answer to Q-SZ06 on #1016, 2026-12-12: "do 72h po godzinie zakończenia wydarzenia"; #1526). The status
// comes from the PZPN CSV rule (`pzpnAttendanceStatus`: excused = a final "no" declared before the start, the owner's
// answer to Q-SZ02 on #1017) unless the coordinator overrode it. Pure and safe for the client bundle; the fingerprints
// and keys, which need `node:crypto`, live in `szsp-fingerprint.ts`.
import { pzpnAttendanceStatus, type PzpnAttendanceFacts } from './pzpn-export'
import { isHigherSzspLevel, type SzspLevel } from './szsp'

export const SZSP_ATTENDANCE_STATUSES = ['present', 'excused', 'absent'] as const
export type SzspAttendanceStatus = (typeof SZSP_ATTENDANCE_STATUSES)[number]

/** SZSP's own words for the statuses: always Polish, as in the CSV (they are PZPN's values). */
export const SZSP_STATUS_LABELS: Readonly<Record<SzspAttendanceStatus, string>> = {
  present: 'Obecny',
  excused: 'Usprawiedliwiony',
  absent: 'Nieobecny',
}

const STATUS_OF_LABEL: Readonly<Record<string, SzspAttendanceStatus>> = {
  Obecny: 'present',
  Usprawiedliwiony: 'excused',
  Nieobecny: 'absent',
}

export function isSzspAttendanceStatus(value: unknown): value is SzspAttendanceStatus {
  return typeof value === 'string' && (SZSP_ATTENDANCE_STATUSES as readonly string[]).includes(value)
}

/** The SZSP status mapped from Vereino's marks and declaration; null while the player is not marked. */
export function szspMappedStatus(facts: PzpnAttendanceFacts | undefined, startAt: Date): SzspAttendanceStatus | null {
  return STATUS_OF_LABEL[pzpnAttendanceStatus(facts, startAt)] ?? null
}

/** The status the view shows: the coordinator's override when set (DD-SZ12), else the mapped one. */
export function szspEffectiveStatus(
  override: string | null | undefined,
  facts: PzpnAttendanceFacts | undefined,
  startAt: Date,
): { status: SzspAttendanceStatus | null; overridden: boolean } {
  if (isSzspAttendanceStatus(override)) return { status: override, overridden: true }
  return { status: szspMappedStatus(facts, startAt), overridden: false }
}

/** Hours after the session end at which SZSP locks the attendance list (DD-SZ11, Q-SZ06). */
export function szspLockHours(level: SzspLevel): number {
  return isHigherSzspLevel(level) ? 72 : 216
}

/** How long before the lock the reminder goes out (REQ-SZ09). */
export const SZSP_LOCK_REMINDER_HOURS = 24

const HOUR_MS = 3_600_000

/** A session's times as the lock reads them; `endAt` may be missing (see `szspLockBase`). */
export type SzspLockTimes = { startAt: Date; endAt?: Date | null }

/**
 * The instant SZSP counts the lock from: the session's end (Q-SZ06). A session without an end time — none is stored
 * today, `end_at` is required, but a caller may not know it — or with an end not after its start falls back to the
 * start, the rule before #1526, so the lock is never later than SZSP's.
 */
export function szspLockBase(session: SzspLockTimes): Date {
  const { startAt, endAt } = session
  return endAt && endAt.getTime() > startAt.getTime() ? endAt : startAt
}

/** The instant SZSP locks a session's attendance. */
export function szspAttendanceLockAt(level: SzspLevel, session: SzspLockTimes): Date {
  return new Date(szspLockBase(session).getTime() + szspLockHours(level) * HOUR_MS)
}

/** Whether SZSP has locked the session's attendance at `now`. */
export function szspAttendanceLocked(level: SzspLevel, session: SzspLockTimes, now: Date): boolean {
  return now.getTime() >= szspAttendanceLockAt(level, session).getTime()
}

/**
 * The ends of the sessions whose lock reminder is due at `now`: `lock − 24 h ≤ now < lock`, i.e. an end in
 * (`now − lock hours`, `now − lock hours + 24 h`]. The job reads that window on `end_at`, then `szspLockReminderDue`
 * decides.
 */
export function szspLockReminderWindow(level: SzspLevel, now: Date): { after: Date; until: Date } {
  const after = new Date(now.getTime() - szspLockHours(level) * HOUR_MS)
  return { after, until: new Date(after.getTime() + SZSP_LOCK_REMINDER_HOURS * HOUR_MS) }
}

export type SzspLockSession = SzspLockTimes & {
  status: string
  szspCopiedAt?: Date | null
  szspLockRemindedAt?: Date | null
}

/** Spec *Attendance reminder due*: in the window, not cancelled, not marked copied, not reminded before. */
export function szspLockReminderDue(level: SzspLevel, session: SzspLockSession, now: Date): boolean {
  if (session.status === 'cancelled' || session.szspCopiedAt || session.szspLockRemindedAt) return false
  const lock = szspAttendanceLockAt(level, session).getTime()
  return lock - SZSP_LOCK_REMINDER_HOURS * HOUR_MS <= now.getTime() && now.getTime() < lock
}

/** A player as SZSP lists them: by surname, then first name (Polish collation). */
export function sortSzspPlayers<T extends { lastName: string; firstName: string; personId: string }>(
  players: readonly T[],
): T[] {
  return [...players].sort(
    (a, b) =>
      a.lastName.localeCompare(b.lastName, 'pl') ||
      a.firstName.localeCompare(b.firstName, 'pl') ||
      a.personId.localeCompare(b.personId),
  )
}

/** One session of a lock run with who hears about it. */
export type SzspLockSessionEntry = {
  occurrenceId: string
  groupId: string
  team: string
  recipientIds: readonly string[]
}

export type SzspLockDigest = {
  teams: { groupId: string; name: string; sessions: number }[]
  occurrenceIds: string[]
}

/**
 * One digest per recipient and run (DD-SZ10): every session the person coaches or coordinates, counted per team by
 * team name, with the session ids the idempotency key hashes.
 */
export function szspLockDigests(sessions: readonly SzspLockSessionEntry[]): Map<string, SzspLockDigest> {
  const digests = new Map<string, SzspLockDigest>()
  for (const session of sessions) {
    for (const personId of new Set(session.recipientIds)) {
      const digest = digests.get(personId) ?? { teams: [], occurrenceIds: [] }
      const team = digest.teams.find((entry) => entry.groupId === session.groupId)
      if (team) team.sessions += 1
      else digest.teams.push({ groupId: session.groupId, name: session.team, sessions: 1 })
      digest.occurrenceIds.push(session.occurrenceId)
      digests.set(personId, digest)
    }
  }
  for (const digest of digests.values()) {
    digest.teams.sort((a, b) => a.name.localeCompare(b.name) || a.groupId.localeCompare(b.groupId))
    digest.occurrenceIds.sort()
  }
  return digests
}

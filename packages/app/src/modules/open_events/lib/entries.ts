// The rules of an entry beyond its states (open tournaments spec BR-OE1…BR-OE6, DD-OE05, DD-OE08, DD-OE14, R27, R28,
// *Rollout* → production flag; #1112): the normalised contact data, the identity a duplicate is told by, the birth-year
// check, where a confirmed entry goes, the computed waiting numbers, the place check of an accept, the retention
// cut-offs and whether sign-up may run on this instance. Pure and client-safe: time and the environment are parameters.

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/** R27: an unconfirmed entry is deleted 24 hours after it was sent. */
export const UNCONFIRMED_RETENTION_HOURS = 24

/** R28: entries, links and their data are deleted 30 days after the event ends (DD-OE14). */
export const EVENT_RETENTION_DAYS = 30

/** REQ-OE05: the confirmation link works for one hour. */
export const CONFIRMATION_TTL_MS = HOUR_MS

/** The status link lives until its entry is deleted (at most the event end + 30 days); this bounds it. */
export const STATUS_LINK_TTL_MS = 548 * DAY_MS

/** *Abuse*: at most this many open entries per event (422 `event_entry_cap`). */
export const EVENT_ENTRY_CAP = 300

/** Field limits of the form (BR-OE1, BR-OE2). */
export const ENTRY_LIMITS = {
  name: 100,
  teamName: 80,
  clubName: 120,
  email: 254,
  note: 500,
  reason: 500,
  playersMin: 1,
  playersMax: 60,
} as const

/** The comparable form of an e-mail address: trimmed, lower case. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

/** A name as typed, with surrounding and repeated spaces removed. */
export function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

/** A name compared for duplicates: case, diacritics and spacing ignored. */
export function comparableName(name: string): string {
  return cleanName(name).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
}

/**
 * A phone number in E.164 (BR-OE1): spaces, dashes, dots and brackets dropped; `00` read as `+`; nine digits are a
 * Polish number (`+48`); anything else must be `+` and 8–15 digits. Null when it cannot be one.
 */
export function normalizePhone(phone: string): string | null {
  let value = phone.trim().replace(/[\s\-.()]/g, '')
  if (value.startsWith('00')) value = `+${value.slice(2)}`
  if (/^\d{9}$/.test(value)) return `+48${value}`
  return /^\+[1-9]\d{7,14}$/.test(value) ? value : null
}

export type EntrantKeyInput =
  | { kind: 'team'; email: string; teamName: string }
  | { kind: 'individual'; email: string; childFirstName: string; childLastName: string; birthYear: number }

/**
 * BR-OE3: the text the entrant key is computed over — the normalised address plus the team name (team) or the child's
 * names and birth year (individual) — so the same entry typed twice gives the same key.
 */
export function entrantKeySource(input: EntrantKeyInput): string {
  const email = normalizeEmail(input.email)
  if (input.kind === 'team') return ['team', email, comparableName(input.teamName)].join('|')
  return [
    'individual',
    email,
    comparableName(input.childFirstName),
    comparableName(input.childLastName),
    String(input.birthYear),
  ].join('|')
}

/** DD-OE05, BR-OE2: an individual entry's birth year lies in the category's range and is not in the future. */
export function birthYearFits(
  birthYear: number,
  category: { birthYearFrom: number; birthYearTo: number },
  currentYear: number,
): boolean {
  return birthYear <= currentYear && birthYear >= category.birthYearFrom && birthYear <= category.birthYearTo
}

/** BR-OE4: the category is full when places are set and the accepted entries reach them. */
export function isCategoryFull(places: number | null, taken: number): boolean {
  return places !== null && taken >= places
}

/** DD-OE08, Q-OE05: a confirmed entry to a full category goes straight to the waiting list. */
export function confirmedState(places: number | null, taken: number): 'new' | 'waiting' {
  return isCategoryFull(places, taken) ? 'waiting' : 'new'
}

/** BR-OE4: accepting into a full category needs the organiser's `overLimit` confirmation. */
export function acceptNeedsOverLimit(places: number | null, taken: number, overLimit: boolean): boolean {
  return isCategoryFull(places, taken) && !overLimit
}

export type WaitingRow = { id: string; categoryId: string; waitingSince: Date | null }

/**
 * DD-OE08: the waiting numbers per category — 1 + the category's waiting entries with an earlier `waiting_since` (ties
 * by id). Only the rows passed count, so pass every `waiting` entry of the categories asked about.
 */
export function waitingNumbers(rows: readonly WaitingRow[]): Map<string, number> {
  const byCategory = new Map<string, WaitingRow[]>()
  for (const row of rows) {
    if (!row.waitingSince) continue
    const list = byCategory.get(row.categoryId) ?? []
    list.push(row)
    byCategory.set(row.categoryId, list)
  }
  const numbers = new Map<string, number>()
  for (const list of byCategory.values()) {
    list.sort(
      (a, b) => (a.waitingSince as Date).getTime() - (b.waitingSince as Date).getTime() || a.id.localeCompare(b.id),
    )
    list.forEach((row, index) => numbers.set(row.id, index + 1))
  }
  return numbers
}

/**
 * REQ-OE08: the categories with a free place and a waiting list — places set and the accepted entries below them
 * (a category without a limit never has a waiting list to announce).
 */
export function freedCategories(
  categories: readonly { id: string; places: number | null; taken: number; waiting: number }[],
): string[] {
  return categories
    .filter((category) => category.places !== null && category.waiting > 0 && category.taken < category.places)
    .map((category) => category.id)
}

/** The once-per-day key of a freed-place notice of a category (REQ-OE08: announced once). */
export function freedPlaceKey(categoryId: string, day: string): string {
  return `place_freed:${categoryId}:${day}`
}

/** R27: unconfirmed entries created at or before this instant are deleted. */
export function unconfirmedCutoff(now: Date): Date {
  return new Date(now.getTime() - UNCONFIRMED_RETENTION_HOURS * HOUR_MS)
}

/** R28: the entries of events that ended at or before this instant are deleted. */
export function eventRetentionCutoff(now: Date): Date {
  return new Date(now.getTime() - EVENT_RETENTION_DAYS * DAY_MS)
}

/** BR-OE8: the entrant withdraws until the event starts; an event without a start counts as not started. */
export function eventStarted(eventStartsAt: Date | null, now: Date): boolean {
  return eventStartsAt !== null && now.getTime() >= eventStartsAt.getTime()
}

/** BR-OE6, REQ-OE09: the organiser adds entries by hand until the event ends. */
export function eventEnded(eventEndsAt: Date | null, now: Date): boolean {
  return eventEndsAt !== null && now.getTime() > eventEndsAt.getTime()
}

type Env = Record<string, string | undefined>

const isTrue = (value: string | undefined): boolean => ['1', 'true', 'on', 'yes'].includes((value ?? '').trim())

/**
 * *Rollout*, Q-OE11: on a production instance (`VEREINO_ENVIRONMENT=production`) sign-up runs only with
 * `OPEN_EVENTS_SIGNUP_PRODUCTION` on, until the lawyer confirms the legal basis; staging and tests always run it.
 */
export function signupAllowedOnInstance(env: Env): boolean {
  if ((env.VEREINO_ENVIRONMENT ?? '').trim() !== 'production') return true
  return isTrue(env.OPEN_EVENTS_SIGNUP_PRODUCTION)
}

export type EntryCounts = {
  confirmed: number
  accepted: number
  rejected: number
  withdrawn: number
  playersCheckedIn: number
}

export type CountedEntry = {
  state: string
  confirmedAt: Date | null
  kind?: string
  checkedInAt?: Date | null
  checkedInPlayers?: number | null
}

/**
 * DD-OE14: the counts `open_events_category_stats` keeps of a category's entries before they are deleted — every
 * confirmed entry (anything that left `unconfirmed`), the accepted, rejected and withdrawn ones, and (phase 4, #1114)
 * the players of the checked-in entries: a team's checked-in players, one per individual entry.
 */
export function entryCounts(rows: readonly CountedEntry[]): EntryCounts {
  const counts: EntryCounts = { confirmed: 0, accepted: 0, rejected: 0, withdrawn: 0, playersCheckedIn: 0 }
  for (const row of rows) {
    if (row.state === 'unconfirmed') continue
    counts.confirmed += 1
    if (row.state === 'accepted') counts.accepted += 1
    if (row.state === 'rejected') counts.rejected += 1
    if (row.state === 'withdrawn') counts.withdrawn += 1
    if (row.checkedInAt) counts.playersCheckedIn += row.kind === 'team' ? (row.checkedInPlayers ?? 0) : 1
  }
  return counts
}

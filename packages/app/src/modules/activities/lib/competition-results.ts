// Participant results of a competition (any-discipline spec REQ-AD08, REQ-AD09, DD-AD08, *Participant result*; #1503):
// which sessions take them, when they may be recorded, how an entry is normalised and how a save that replaces the
// session's results is planned. A result is an optional place (1–999) and/or an optional short value (a time, a
// distance, points; 1–40 characters). Nothing is computed from results — no ranking, no aggregate (brief N01). Pure;
// callers pass "now".

/** The activity types whose sessions take participant results. */
export const RESULT_TYPES = ['competition'] as const

/** The highest place a result may name. */
export const RESULT_PLACE_MAX = 999

/** The longest result value. */
export const RESULT_VALUE_MAX = 40

/** The most rows one save may carry (a roster is far smaller). */
export const RESULT_ITEMS_MAX = 500

export type ResultProblem = 'not_applicable' | 'before_start' | 'cancelled'

/**
 * Why results cannot be recorded, or null: only on a competition (422 `result_not_applicable`), not on a cancelled
 * session (409 `occurrence_not_planned`) and only once it started (409 `score_before_start`) — also after it is closed.
 */
export function resultProblem(
  activityType: string,
  occurrence: { readonly status: string; readonly startAt: Date },
  now: Date,
): ResultProblem | null {
  if (!(RESULT_TYPES as readonly string[]).includes(activityType)) return 'not_applicable'
  if (occurrence.status === 'cancelled') return 'cancelled'
  return occurrence.startAt.getTime() <= now.getTime() ? null : 'before_start'
}

/** Whether a session reader is shown the results card: a competition session that started and was not cancelled. */
export function showsResults(
  activityType: string | null | undefined,
  occurrence: { readonly status: string; readonly startAt: string },
  now: Date,
): boolean {
  if (!activityType) return false
  return resultProblem(activityType, { status: occurrence.status, startAt: new Date(occurrence.startAt) }, now) === null
}

export type ResultEntry = { readonly place: number | null; readonly value: string | null }

/** A submitted entry: the place and the value, a blank value read as none; null when both are empty. */
export function normalizedResult(entry: { place?: number | null; value?: string | null }): ResultEntry | null {
  const value = (entry.value ?? '').trim()
  const place = entry.place ?? null
  if (place === null && value.length === 0) return null
  return { place, value: value.length > 0 ? value : null }
}

export type StoredResult = { readonly id: string; readonly personId: string } & ResultEntry

export type ResultsPlan = {
  /** Persons without a live row who get one. */
  readonly create: ReadonlyArray<{ personId: string } & ResultEntry>
  /** Live rows whose place or value changes. */
  readonly update: ReadonlyArray<{ id: string; personId: string } & ResultEntry>
  /** Live rows of persons the save leaves out (soft-deleted). */
  readonly remove: readonly string[]
}

/**
 * The writes that make the session's live results equal `next` (one PUT replaces them; rows left out are deleted). An
 * unchanged row is not touched, so its `updated_at` and audit trail stay.
 */
export function planResults(
  stored: readonly StoredResult[],
  next: ReadonlyArray<{ personId: string } & ResultEntry>,
): ResultsPlan {
  const byPerson = new Map(stored.map((row) => [row.personId, row]))
  const wanted = new Set(next.map((entry) => entry.personId))
  const create: Array<{ personId: string } & ResultEntry> = []
  const update: Array<{ id: string; personId: string } & ResultEntry> = []
  for (const entry of next) {
    const row = byPerson.get(entry.personId)
    if (!row) create.push(entry)
    else if (row.place !== entry.place || row.value !== entry.value) update.push({ ...entry, id: row.id })
  }
  const remove = stored.filter((row) => !wanted.has(row.personId)).map((row) => row.id)
  return { create, update, remove }
}

/** The person ids a save names more than once (400: one row per person). */
export function duplicatePersonIds(items: ReadonlyArray<{ personId: string }>): string[] {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const item of items) {
    if (seen.has(item.personId)) duplicates.add(item.personId)
    seen.add(item.personId)
  }
  return [...duplicates]
}

/**
 * The rows a member reads (REQ-AD09, Q-AD07): only those of the member and the member's wards — never another child's
 * result, so nothing can be compared or ranked.
 */
export function visibleToMember<T extends { personId: string }>(rows: readonly T[], personIds: readonly string[]): T[] {
  const own = new Set(personIds)
  return rows.filter((row) => own.has(row.personId))
}

/** A person on the results card: the attendance list's row and the stored result, if any. */
export type ResultCardPerson = {
  readonly personId: string
  readonly name: string
  /** Absent people are listed greyed and cannot be edited (the card records results of those who competed). */
  readonly editable: boolean
  readonly place: number | null
  readonly value: string | null
}

/**
 * The rows of the coach's results card: everyone on the attendance list, in its order, then anyone with a stored result
 * not on it; a person marked absent is not editable unless a result was already stored for them.
 */
export function resultCardPeople(
  listed: ReadonlyArray<{ personId: string; name: string; actual: string | null }>,
  stored: ReadonlyArray<{ personId: string; personName: string | null; place: number | null; value: string | null }>,
): ResultCardPerson[] {
  const byPerson = new Map(stored.map((row) => [row.personId, row]))
  const rows: ResultCardPerson[] = listed.map((person) => {
    const result = byPerson.get(person.personId)
    return {
      personId: person.personId,
      name: person.name,
      editable: person.actual !== 'absent' || result !== undefined,
      place: result?.place ?? null,
      value: result?.value ?? null,
    }
  })
  const shown = new Set(rows.map((row) => row.personId))
  for (const row of stored) {
    if (shown.has(row.personId)) continue
    rows.push({
      personId: row.personId,
      name: row.personName ?? '',
      editable: true,
      place: row.place,
      value: row.value,
    })
  }
  return rows
}

export type ResultDraft = { readonly personId: string; readonly place: string; readonly value: string }

export type ResultDraftProblem = { personId: string; field: 'place' | 'value'; problem: 'place_invalid' | 'value_long' }

/**
 * The card's drafts as the save sends them (rows with neither a place nor a value are left out) and the problems that
 * keep it from saving: a place that is not a whole number 1–999, a value over 40 characters.
 */
export function resultDraftsToItems(drafts: readonly ResultDraft[]): {
  items: Array<{ personId: string; place: number | null; value: string | null }>
  problems: ResultDraftProblem[]
} {
  const items: Array<{ personId: string; place: number | null; value: string | null }> = []
  const problems: ResultDraftProblem[] = []
  for (const draft of drafts) {
    const placeText = draft.place.trim()
    const value = draft.value.trim()
    let place: number | null = null
    if (placeText.length > 0) {
      place = /^\d{1,3}$/.test(placeText) && Number(placeText) >= 1 ? Number(placeText) : null
      if (place === null) problems.push({ personId: draft.personId, field: 'place', problem: 'place_invalid' })
    }
    if (value.length > RESULT_VALUE_MAX) {
      problems.push({ personId: draft.personId, field: 'value', problem: 'value_long' })
    }
    if (placeText.length === 0 && value.length === 0) continue
    items.push({ personId: draft.personId, place, value: value.length > 0 ? value : null })
  }
  return { items, problems }
}

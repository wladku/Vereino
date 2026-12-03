// The sign-up set-up rules of an open event (open tournaments spec REQ-OE01, DD-OE02, DD-OE05, DD-OE10, BR-OE6, BR-OE7;
// #1111). Pure: the command reads the club event facts and the stored categories, and applies these rules.

export const CATEGORY_KINDS = ['team', 'individual'] as const
export type CategoryKind = (typeof CATEGORY_KINDS)[number]

/** A partner club of an open event (DD-OE10): a typed name or a club institution's name with its id. */
export type PartnerClub = { id: string; name: string; institutionId: string | null }

/** The bounds of the set-up form (*Data Models*). */
export const SETUP_LIMITS = {
  categories: 20,
  categoryName: 60,
  partnerClubs: 30,
  partnerClubName: 120,
  organisers: 5,
  informationText: 6000,
  places: 500,
  /** The highest fee, in minor units (100 000 zł). */
  fee: 10_000_000,
  contactName: 120,
  contactPhone: 32,
} as const

/** The facts of the club event that the set-up depends on (`activities.clubEventFacts`). */
export type SetupEventFacts = { isPublic: boolean; status: string; startsAt: string | null }

export type SetupCategoryInput = {
  id?: string | null
  kind: CategoryKind
  birthYearFrom: number
  birthYearTo: number
  feeMember?: number | null
}

export type SetupInput = {
  signupEnabled: boolean
  /** ISO instant or null. */
  signupClosesAt: string | null
  categories: readonly SetupCategoryInput[]
}

export type SetupProblemCode =
  | 'event_cancelled'
  | 'event_not_public'
  | 'deadline_required'
  | 'deadline_after_start'
  | 'categories_required'
  | 'category_years_invalid'
  | 'category_member_fee_team'

export type SetupProblem = { code: SetupProblemCode; field?: string }

/**
 * The first problem of a save, or null. A cancelled club event takes no save; sign-up opens only on a public event,
 * with a deadline and at least one category; the deadline is at most the event's start (BR-OE6); a category's birth
 * years are ordered and a team category has no club-member fee (DD-OE10: the member tier is for individual entries).
 */
export function setupProblem(input: SetupInput, facts: SetupEventFacts): SetupProblem | null {
  if (facts.status === 'cancelled') return { code: 'event_cancelled' }
  if (input.signupEnabled && !facts.isPublic) return { code: 'event_not_public', field: 'signupEnabled' }
  if (input.signupEnabled && !input.signupClosesAt) return { code: 'deadline_required', field: 'signupClosesAt' }
  if (input.signupClosesAt && facts.startsAt && Date.parse(input.signupClosesAt) > Date.parse(facts.startsAt)) {
    return { code: 'deadline_after_start', field: 'signupClosesAt' }
  }
  if (input.signupEnabled && input.categories.length === 0) return { code: 'categories_required', field: 'categories' }
  for (const [index, category] of input.categories.entries()) {
    if (category.birthYearFrom > category.birthYearTo) {
      return { code: 'category_years_invalid', field: `categories.${String(index)}.birthYearTo` }
    }
    if (category.kind === 'team' && category.feeMember != null) {
      return { code: 'category_member_fee_team', field: `categories.${String(index)}.feeMember` }
    }
  }
  return null
}

/** Which stored categories a save keeps (by id), which it creates, and which it removes. */
export type CategoryPlan<T> = {
  keep: { id: string; input: T; sortOrder: number }[]
  create: { input: T; sortOrder: number }[]
  remove: string[]
  /** The index of an input naming an id that is not a stored category of this event, or null. */
  unknownIndex: number | null
}

/** Plans a save of the whole category list: the input order is the sort order (DD-OE05). */
export function planCategories<T extends { id?: string | null }>(
  storedIds: readonly string[],
  inputs: readonly T[],
): CategoryPlan<T> {
  const stored = new Set(storedIds)
  const plan: CategoryPlan<T> = { keep: [], create: [], remove: [], unknownIndex: null }
  const kept = new Set<string>()
  for (const [index, input] of inputs.entries()) {
    const id = input.id ?? null
    if (id === null) {
      plan.create.push({ input, sortOrder: index })
      continue
    }
    if (!stored.has(id) || kept.has(id)) {
      plan.unknownIndex = index
      return plan
    }
    kept.add(id)
    plan.keep.push({ id, input, sortOrder: index })
  }
  plan.remove = storedIds.filter((id) => !kept.has(id))
  return plan
}

/**
 * The partner list as stored: trimmed names, the first of names equal but for case and spacing, a stored id kept and
 * a new one made for a new name (`newId`).
 */
export function normalisePartnerClubs(
  input: readonly { id?: string | null; name: string; institutionId?: string | null }[],
  newId: () => string,
): PartnerClub[] {
  const seen = new Set<string>()
  const result: PartnerClub[] = []
  for (const entry of input) {
    const name = entry.name.trim().replace(/\s+/g, ' ')
    const key = name.toLocaleLowerCase('pl')
    if (!name || seen.has(key)) continue
    seen.add(key)
    result.push({ id: entry.id ?? newId(), name, institutionId: entry.institutionId ?? null })
  }
  return result
}

/** A blank text as null, else the trimmed text. */
export function blankToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? ''
  return trimmed ? trimmed : null
}

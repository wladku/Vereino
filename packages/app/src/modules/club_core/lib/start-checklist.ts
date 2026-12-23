// The pure parts of the "Start of the club" checklist (club start checklist spec *Domain Vocabulary*, DD-CS06,
// REQ-CS02, REQ-CS07; #1843): the `club_core` steps' rules, the time limit of one contributor and the route's answer.
// The catalogue and the fold live in `@vereino/core` (`club-start-steps.ts`).
import type {
  ClubStartAnswer,
  ClubStartChecklist,
  ClubStartLine,
  ClubStartModuleOutcome,
  ClubStartState,
} from '@vereino/core'

/** Each contributor's time limit (DD-CS06): past it, the module's lines read `unknown`. */
export const CLUB_START_CONTRIBUTOR_TIMEOUT_MS = 3000

/** What the `club_core` rules read: the settings fields and two counts, all in the club's own scope. */
export type ClubCoreStartFacts = {
  shortName: string | null
  bankAccount: string | null
  contactPhone: string | null
  /** `publication.enabled` of the club settings (Q-CS03: the club page must be published). */
  clubPagePublished: boolean
  activeSections: number
  places: number
}

function filled(value: string | null): boolean {
  return (value ?? '').trim().length > 0
}

/**
 * The `club_core` steps: `settings` = short name, bank account and contact phone filled (Q-CS01); `structure` = at
 * least one active section and at least one place; `club_page` = the club page published.
 */
export function clubCoreStartAnswer(facts: ClubCoreStartFacts): ClubStartAnswer {
  return {
    settings: { done: filled(facts.shortName) && filled(facts.bankAccount) && filled(facts.contactPhone) },
    structure: { done: facts.activeSections > 0 && facts.places > 0 },
    club_page: { done: facts.clubPagePublished },
  }
}

/**
 * Runs one contributor with a time limit: `answered` with whatever it returned (the fold validates it), `failed` when
 * it throws, rejects or runs past `timeoutMs`. Never rejects.
 */
export async function settleWithin(run: () => Promise<unknown>, timeoutMs: number): Promise<ClubStartModuleOutcome> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<ClubStartModuleOutcome>((resolve) => {
    timer = setTimeout(() => {
      resolve({ status: 'failed' })
    }, timeoutMs)
  })
  const answered = Promise.resolve()
    .then(run)
    .then(
      (steps): ClubStartModuleOutcome => ({ status: 'answered', steps }),
      (): ClubStartModuleOutcome => ({ status: 'failed' }),
    )
  try {
    return await Promise.race([answered, timeout])
  } finally {
    clearTimeout(timer)
  }
}

/** One line of the route's answer: `extraHrefs` always present. */
export type ClubStartChecklistLine = ClubStartLine & { extraHrefs: readonly string[] }

/** The route's answer: the folded lines without the dropped keys, which only the server log gets. */
export type ClubStartChecklistResponse = Omit<ClubStartChecklist, 'dropped' | 'items'> & {
  items: ClubStartChecklistLine[]
}

export function checklistResponse(folded: ClubStartChecklist): ClubStartChecklistResponse {
  return {
    items: folded.items.map((item) => ({ ...item, extraHrefs: item.extraHrefs ?? [] })),
    requiredDone: folded.requiredDone,
    requiredTotal: folded.requiredTotal,
    complete: folded.complete,
  }
}

/** The badge of a line's state (spec *UI*): never the colour alone, the badge text is part of the link's name. */
export const START_STATE_BADGE: Readonly<Record<ClubStartState, 'success' | 'neutral' | 'warning'>> = {
  done: 'success',
  open: 'neutral',
  unknown: 'warning',
}

/** The i18n key of a line's extra link `index` (`…steps.structure.extra.0` for the places of the structure step). */
export function startExtraLinkKey(labelKey: string, index: number): string {
  return `${labelKey.replace(/\.title$/, '')}.extra.${String(index)}`
}

/** The help pages for the people who run a club (`docs/help/`, #1877; owner decision on #1859: Markdown, no route). */
export const CLUB_HELP_BASE = 'https://github.com/wladku/Vereino/blob/main/docs/help'

/**
 * The help index in the user's language: `pl` for any Polish locale (`pl`, `pl-PL`), English for every other one,
 * the two languages the guides are written in. Links the index, never a guide, so guides can be renamed freely.
 */
export function clubHelpHref(locale: unknown): string {
  const language = typeof locale === 'string' && /^pl(?:[-_]|$)/i.test(locale.trim()) ? 'pl' : 'en'
  return `${CLUB_HELP_BASE}/${language}/README.md`
}

/** The club name of the folded line: the short name, or null for the generic text (spec *UI*, Localization). */
export function setUpClubName(shortName: unknown): string | null {
  return typeof shortName === 'string' && shortName.trim() ? shortName.trim() : null
}

// The help pages for the people who run a club (`docs/help/`, #1877; owner decision on #1859: Markdown in the public
// repository, no page in the app). Two readers: the administrator's "Start of the club" widget links the language
// index (`club_core`, `clubHelpHref`), and the member profile's "Help" links the guide for the reader's role (#2051).
// Pure: the callers pass the interface locale and the acting contexts of the member profile.

/** Where the help pages are published. */
export const CLUB_HELP_BASE = 'https://github.com/wladku/Vereino/blob/main/docs/help'

/** The languages the guides are written in. */
export type ClubHelpLanguage = 'en' | 'pl'

/**
 * The guides, one per role, in the order a person who holds several roles gets them: the administrator first (who
 * also does the coordinator's and the treasurer's work), then the guardian, and last `participant`, a member who trains
 * themselves (#2134; the caller adds it for an active participant membership, as it adds `guardian` for wards). The file names are the same in every
 * language; renaming one changes this list and `docs/help/README.md` together.
 */
export const CLUB_HELP_GUIDES = [
  { role: 'club_admin', file: 'administrator-first-evening.md' },
  { role: 'coordinator', file: 'coordinator-launch-week.md' },
  { role: 'treasurer', file: 'treasurer-first-month.md' },
  { role: 'coach', file: 'coach-at-training.md' },
  { role: 'guardian', file: 'guardian-first-sign-in.md' },
  { role: 'participant', file: 'training-yourself.md' },
] as const

/** `pl` for any Polish locale (`pl`, `pl-PL`, `pl_PL`), English for every other one. */
export function clubHelpLanguage(locale: unknown): ClubHelpLanguage {
  return typeof locale === 'string' && /^pl(?:[-_]|$)/i.test(locale.trim()) ? 'pl' : 'en'
}

/** The help index in the user's language. */
export function clubHelpIndexHref(locale: unknown): string {
  return `${CLUB_HELP_BASE}/${clubHelpLanguage(locale)}/README.md`
}

/**
 * The guide for the reader's role in the reader's language: the first guide of `CLUB_HELP_GUIDES` whose role the
 * reader holds, or null for a reader with none of them (a member without a participant membership or a facility
 * attendant only), who gets the index.
 */
export function clubHelpGuideHref(roles: readonly unknown[], locale: unknown): string | null {
  const held = new Set(roles)
  const guide = CLUB_HELP_GUIDES.find((entry) => held.has(entry.role))
  return guide ? `${CLUB_HELP_BASE}/${clubHelpLanguage(locale)}/${guide.file}` : null
}

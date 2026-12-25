// The one-line summary of a ward's consents on `/club/profile` (#1946, phone review #1903): each child's consents are
// collapsed by default, and the collapsed line says how many of them are given and whether one needs the guardian's
// answer. A consent needs an answer while nobody has decided it yet (never given nor withdrawn), or while its grant does
// not count because someone other than the guardian recorded it (the image consent recorded by staff, BR-I04, #1005).
// A section with a consent that needs an answer starts open. Pure: the caller passes the consents it already shows.
import { imageGrantNotCounting } from './image-consent'

/** One consent as the profile reads it: its state, when it was last decided and by whom. */
export type SummaryConsent = {
  readonly granted: boolean
  readonly at: string | null
  readonly byPersonId: string | null
}

export type WardConsentSummary = {
  /** Consents given that count. */
  readonly given: number
  /** Consents in the list. */
  readonly total: number
  /** Consents that wait for the guardian's answer. */
  readonly needsAnswer: number
}

/** True while `consent` waits for an answer from `owner` (the guardian whose own image grant counts). */
export function consentNeedsAnswer(kind: string, consent: SummaryConsent, owner: string | undefined): boolean {
  if (kind === 'image' && owner !== undefined && imageGrantNotCounting(consent, owner)) return true
  return !consent.granted && consent.at === null
}

/** Counts the consents of `kinds` in `consents`: given (and counting), all, and waiting for an answer. */
export function summarizeWardConsents(
  kinds: readonly string[],
  consents: Readonly<Record<string, SummaryConsent>>,
  owner: string | undefined,
): WardConsentSummary {
  let given = 0
  let needsAnswer = 0
  for (const kind of kinds) {
    const consent = consents[kind]
    if (consentNeedsAnswer(kind, consent, owner)) {
      needsAnswer += 1
    } else if (consent.granted) {
      given += 1
    }
  }
  return { given, total: kinds.length, needsAnswer }
}

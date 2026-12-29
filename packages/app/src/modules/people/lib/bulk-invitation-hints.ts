// What to fix on the bulk invitation page (#2047, gap analysis round 3 P25): every tab carries one hint, every guardian
// held back by their data one link to the tab of their person page where the fix is made, and every failure of a send
// one hint and that link. Pure: it maps a tab, a row reason or a failure code to catalogue keys and a person-page tab;
// the page renders them. The tab names match `PERSON_RECORD_TABS` of `components/client-helpers.ts`.

/** The tabs of the bulk invitation page. */
export type BulkHintTab = 'toInvite' | 'noEmail' | 'noBirthDate' | 'sharedEmail' | 'invited' | 'joined'

/** Why a guardian is listed in a tab; `belowAge` shares the "No birth date" tab. */
export type BulkRowReason = Exclude<BulkHintTab, 'toInvite' | 'joined'> | 'belowAge'

/** The tab of the person page where a fix is made: the data in Details, the invitation in Account. */
export type FixPersonTab = 'details' | 'account'

/** One fix: the link's label and the person-page tab it opens. */
export type BulkFix = { labelKey: string; personTab: FixPersonTab }

const PREFIX = 'people.invitations.bulk'

/** The hint shown above a tab's list. */
export function tabHintKey(tab: BulkHintTab): string {
  return `${PREFIX}.hint.${tab}`
}

const ROW_FIXES: Record<BulkRowReason, BulkFix> = {
  noEmail: { labelKey: `${PREFIX}.fix.noEmail`, personTab: 'details' },
  noBirthDate: { labelKey: `${PREFIX}.fix.noBirthDate`, personTab: 'details' },
  belowAge: { labelKey: `${PREFIX}.fix.belowAge`, personTab: 'details' },
  sharedEmail: { labelKey: `${PREFIX}.fix.sharedEmail`, personTab: 'details' },
  invited: { labelKey: `${PREFIX}.fix.invited`, personTab: 'account' },
}

/** The fix of one listed guardian, or `null` in the tabs where nothing is to fix ("Will be invited", "Already joined"). */
export function rowFix(tab: BulkHintTab, reason: BulkRowReason | null): BulkFix | null {
  if (tab === 'toInvite' || tab === 'joined') return null
  return ROW_FIXES[reason ?? tab]
}

/** The failure codes of a send the page names; any other code reads as `other`. */
export const BULK_FAILURE_CODES = [
  'email_taken',
  'invite_email_failed',
  'account_age_below_threshold',
  'account_birth_date_required',
  'account_exists',
  'other',
] as const
export type BulkFailureCode = (typeof BULK_FAILURE_CODES)[number]

const FAILURE_FIXES: Record<BulkFailureCode, BulkFix> = {
  email_taken: ROW_FIXES.sharedEmail,
  invite_email_failed: ROW_FIXES.invited,
  account_age_below_threshold: ROW_FIXES.belowAge,
  account_birth_date_required: ROW_FIXES.noBirthDate,
  account_exists: { labelKey: `${PREFIX}.fix.account`, personTab: 'account' },
  other: { labelKey: `${PREFIX}.fix.other`, personTab: 'details' },
}

/** A failure code the page knows, else `other`. */
export function knownFailureCode(code: string): BulkFailureCode {
  return BULK_FAILURE_CODES.find((known) => known === code) ?? 'other'
}

/** The reason, the hint and the fix of one failed guardian. */
export function failureGuidance(code: string): { reasonKey: string; hintKey: string; fix: BulkFix } {
  const known = knownFailureCode(code)
  return {
    reasonKey: `${PREFIX}.failure.${known}`,
    hintKey: `${PREFIX}.failureHint.${known}`,
    fix: FAILURE_FIXES[known],
  }
}

// The operator's side of the CRM (operator CRM spec DD-CR02, DD-CR06, Q-CR01, Q-CR04, Q-CR08; #1444): which upstream
// `customers` features the `operator` role holds, and the "Vereino pilots" pipeline `init-operator-scope` ensures in the
// operator tenant. Pure: the installed feature list is passed in.

/** The mailbox features the operator never gets: no mailbox is connected, e-mails are recorded as summaries (Q-CR08). */
const EXCLUDED_CRM_FEATURE_PREFIX = 'customers.email.'

/** The dashboard feature the operator's four CRM widgets need (Q-CR04, Q-CR16). */
export const OPERATOR_DASHBOARD_FEATURE = 'dashboards.view'

/**
 * The user list the CRM's owner picker reads (`/api/auth/users`; the platform has no `staff` module here). The upstream
 * `customers` setup grants it with every CRM role for that reason; without it every owner shows as unknown and each page
 * answers 403 (TEST-CR02). In the operator tenant it lists the operator's own account(s) only.
 */
export const OPERATOR_USER_LIST_FEATURE = 'auth.users.list'

/**
 * The operator's CRM features: every installed `customers.*` feature except `customers.email.*`, plus
 * `dashboards.view` and `auth.users.list`, sorted and unique. Explicit ids, never the `customers.*` wildcard, which
 * would include the mailbox.
 */
export function operatorCrmFeatures(installedCustomerFeatureIds: readonly string[]): string[] {
  const crm = installedCustomerFeatureIds.filter(
    (id) => id.startsWith('customers.') && !id.endsWith('.*') && !id.startsWith(EXCLUDED_CRM_FEATURE_PREFIX),
  )
  return [...new Set([...crm, OPERATOR_DASHBOARD_FEATURE, OPERATOR_USER_LIST_FEATURE])].sort()
}

/** The pipeline's name; `init-operator-scope` finds it by this name, so it is the same in every language. */
export const VEREINO_PILOTS_PIPELINE_NAME = 'Vereino pilots'

/** The stages in order (*Domain Vocabulary* → Pipeline "Vereino pilots"), named in the operator's language (Q-CR01). */
const PIPELINE_STAGES = {
  en: ['Contact', 'Demo', 'Pilot', 'Deciding', 'Paid', 'Refused', 'Silent'],
  pl: ['Kontakt', 'Demo', 'Pilotaż', 'Decyzja', 'Płaci', 'Odmowa', 'Cisza'],
} as const

/** The stage labels of the pipeline in `locale` (`pl` or `en`; anything else falls back to English). */
export function vereinoPilotStages(locale: string): string[] {
  return [...(locale === 'pl' ? PIPELINE_STAGES.pl : PIPELINE_STAGES.en)]
}

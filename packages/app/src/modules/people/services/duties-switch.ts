// The optional `duties` switch of the member profile (#1181, follow-up of #1138; volunteer duty spec REQ-VD01): whether
// the club has volunteer duties on, so the member bar lists Duties behind More only then (every member holds
// `duties.use`, so the feature alone would list it at a club without duties). `duties` requires `people`, never the
// reverse, so `people` declares the contract and reads it through DI with `hasRegistration`, like
// `groups.membershipContribution`; `duties` registers it in its `di.ts`. Without `duties` the switch reads off.
import type { AwilixContainer } from 'awilix'

/** DI token under which `duties` registers its `DutiesSwitch` (`duties/di.ts`). */
export const PEOPLE_DUTIES_SWITCH = 'people.dutiesSwitch'

export type DutiesSwitch = {
  /** Whether the club of the trusted tenant and organization has volunteer duties on. */
  enabled(scope: { tenantId: string; organizationId: string }): Promise<boolean>
}

/** The club's duties switch; false when `duties` is not enabled. */
export async function clubDutiesEnabled(
  container: AwilixContainer,
  scope: { tenantId: string; organizationId: string },
): Promise<boolean> {
  if (!container.hasRegistration(PEOPLE_DUTIES_SWITCH)) return false
  return container.resolve<DutiesSwitch>(PEOPLE_DUTIES_SWITCH).enabled(scope)
}

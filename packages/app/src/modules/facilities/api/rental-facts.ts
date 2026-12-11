// The facts a rental list item gains after the scope filter admitted it (facilities parity spec phase 5, REQ-R04,
// REQ-R05; #279): the payee — the nearest owner institution up the place tree (`clubCoreDirectory.placePayee`), name
// only, never its account — and the charge state read live from `payments.chargeService.statusOf` (`none` while the
// service is absent or the rental has no charge). Since #1244 the billing details are cleared for a caller who is not
// the club administrator (the facility attendant manages rentals of their places but never sees them, REQ-SR06).
import type { CrudCtx } from '@open-mercato/shared/lib/crud/factory'
import { scopeContract } from '@/modules/foundation'
import { NO_BILLING_DETAILS } from '../lib/billing'
import { billingDetailsAllowed } from '../lib/place-scope'
import { rentalChargeState } from '../lib/rental-record'
import { chargeService } from '../services/charges'
import { clubRequestSettings, placePayee, type FacilitiesScope } from '../services/directory'
import type { rentalListItem } from './shared'

type RentalItem = ReturnType<typeof rentalListItem>

function trustedScope(ctx: CrudCtx): FacilitiesScope | null {
  const tenantId = ctx.auth?.tenantId
  const organizationId = ctx.selectedOrganizationId ?? ctx.auth?.orgId
  return tenantId && organizationId ? { tenantId, organizationId } : null
}

/** Adds `payee`, `chargeState` and the club `currency` (#1310) to the rental rows; clears the billing details the caller may not read. */
export async function attachRentalFacts(payload: { items?: unknown[] }, ctx: CrudCtx): Promise<void> {
  const items = (payload.items ?? []) as RentalItem[]
  const scope = trustedScope(ctx)
  if (items.length === 0) return
  // The route requires `facilities.rentals.manage`; the club-wide grant decides the billing details.
  if (!scope || !billingDetailsAllowed(await scopeContract.resolve(ctx), true)) {
    for (const item of items) Object.assign(item, NO_BILLING_DETAILS)
  }
  if (!scope) return
  const payees = new Map<string, RentalItem['payee']>()
  for (const placeId of new Set(items.map((item) => item.placeId))) {
    const payee = await placePayee(ctx.container, scope, placeId)
    payees.set(placeId, payee ? { institutionId: payee.institutionId, name: payee.name } : null)
  }
  const charges = chargeService(ctx.container)
  const chargeIds = items.flatMap((item) => (item.chargeId ? [item.chargeId] : []))
  // The list context carries the same session and organization a command context does (`trustedScopeOf`).
  const statuses = charges && chargeIds.length > 0 ? await charges.statusOf(chargeIds, ctx) : new Map<string, string>()
  const { currency } = await clubRequestSettings(ctx.container, scope)
  for (const item of items) {
    item.currency = currency
    item.payee = payees.get(item.placeId) ?? null
    item.chargeState = rentalChargeState(item.chargeId, statuses)
  }
}

// Raw statements of `duties` (volunteer duty spec *Proposed Solution* 4; #1126).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { DutiesScope } from '../services/directory'

/**
 * Changes a slot's `taken` by `delta` with a targeted update that leaves `updated_at` alone (a sign-up never makes the
 * staff's next edit conflict). The caller holds the slot's row lock; the check constraint refuses a result outside
 * `0..capacity`.
 */
export async function adjustTaken(em: EntityManager, scope: DutiesScope, slotId: string, delta: number): Promise<void> {
  if (delta === 0) return
  await em.execute(
    'update "duties_slots" set "taken" = "taken" + ? where "id" = ? and "tenant_id" = ? and "organization_id" = ?',
    [delta, slotId, scope.tenantId, scope.organizationId],
  )
}

/** Refreshes the window snapshots of a slot's sign-ups after the slot moved. */
export async function refreshSignupWindows(
  em: EntityManager,
  scope: DutiesScope,
  slotId: string,
  window: { startsAt: Date; endsAt: Date },
): Promise<void> {
  await em.execute(
    'update "duties_signups" set "slot_starts_at" = ?, "slot_ends_at" = ? where "slot_id" = ? and "tenant_id" = ? and "organization_id" = ?',
    [window.startsAt, window.endsAt, slotId, scope.tenantId, scope.organizationId],
  )
}

/**
 * Records a help request on a slot (phase 3, #1128; the 6-hour rule) with a targeted update that leaves `updated_at`
 * alone, like `adjustTaken`: asking for help never makes the staff's next edit conflict. The caller holds the row lock.
 */
export async function markHelpRequested(
  em: EntityManager,
  scope: DutiesScope,
  slotId: string,
  at: Date,
): Promise<void> {
  await em.execute(
    'update "duties_slots" set "last_help_request_at" = ? where "id" = ? and "tenant_id" = ? and "organization_id" = ?',
    [at, slotId, scope.tenantId, scope.organizationId],
  )
}

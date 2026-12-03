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

/** The slot's `taken` as stored now (after targeted updates the entity does not see). */
export async function takenOf(em: EntityManager, scope: DutiesScope, slotId: string): Promise<number> {
  const rows = await em.execute<Array<{ taken: number }>>(
    'select "taken" from "duties_slots" where "id" = ? and "tenant_id" = ? and "organization_id" = ?',
    [slotId, scope.tenantId, scope.organizationId],
  )
  return Number(rows[0]?.taken ?? 0)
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

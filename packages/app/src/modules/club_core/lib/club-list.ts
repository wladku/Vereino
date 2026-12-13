// The club list of the instance (#1537, D-063 point 2): every live club with its tenant, organization, public slug and
// club settings id, for callers that legitimately work across clubs (shell commands, tooling outside any club). Ids and
// slugs only, never personal data. This file holds the pure parts: who may ask, and the rows turned into entries; the
// read itself is `clubCoreClubList` (`services/club-list.ts`).

/**
 * Who asks for the club list. `shell`: a shell-only command, never a request. `tenant`: code that runs in one tenant's
 * scope (a request, a job, a subscriber); it is answered only when that tenant holds no club (`club_core` checks).
 */
export type ClubListCaller = { kind: 'shell' } | { kind: 'tenant'; tenantId: string }

/** One club of the instance. `slug` is null while the club has no public address. */
export type ClubListEntry = {
  tenantId: string
  organizationId: string
  slug: string | null
  settingsId: string
}

/** A `club_core_club_settings` row as the list reads it. */
export type ClubListRow = {
  id: string
  tenant_id: string
  organization_id: string
  public_slug: string | null
}

/**
 * The checked caller: `shell`, the tenant id to check for a club, or null when the caller is malformed (no kind, an
 * unknown kind, an empty or missing tenant id). Fails closed: a missing scope is never read as "every club".
 */
export function checkedClubListCaller(
  caller: unknown,
): { kind: 'shell' } | { kind: 'tenant'; tenantId: string } | null {
  if (typeof caller !== 'object' || caller === null) return null
  const { kind, tenantId } = caller as { kind?: unknown; tenantId?: unknown }
  if (kind === 'shell') return { kind: 'shell' }
  if (kind === 'tenant' && typeof tenantId === 'string' && tenantId.trim() !== '') {
    return { kind: 'tenant', tenantId: tenantId.trim() }
  }
  return null
}

/** The rows as entries, in the order read (tenant, then organization). */
export function toClubListEntries(rows: readonly ClubListRow[]): ClubListEntry[] {
  return rows.map((row) => ({
    tenantId: row.tenant_id,
    organizationId: row.organization_id,
    slug: row.public_slug,
    settingsId: row.id,
  }))
}

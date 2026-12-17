// The staff reads of `club_documents` on the phone and in the panel (participation declarations spec phase 2, J-PD04,
// REQ-PD06, REQ-PD07, REQ-PD09, REQ-PD14; #1698): the groups a staff member reaches from their grants (`lib/staff.ts`),
// one group's documents with who is missing (the coach read-only; the coordinator and the administrator with "Remind"
// and paper), and the documents a coordinator or treasurer may print. Every read is narrowed to the caller's tenant and
// organization; a group or document outside the caller's reach reads as unknown (404).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import type { Scope } from '@vereino/core'
import { clubDocumentsErrors } from '../api/errors'
import { ClubDocument, ClubDocumentVersion } from '../data/entities'
import { confirmerRole, confirmersOf } from '../lib/confirmers'
import { isAsking, stateCounts } from '../lib/status'
import { managesGroup, printsVersion, seesGroup, staffReach, type StaffReach } from '../lib/staff'
import type { GroupDirectoryEntry } from '../../groups/lib/group-directory'
import {
  activeGuardians,
  clubClock,
  displayName,
  findGroups,
  findPersons,
  findSections,
  listGroups,
  type DocumentsScope,
} from './directory'
import { reminderAvailability } from './reminders'
import { documentStatus } from './status'

/** Whether the signed-in user holds at least one of the features in the club (the route checked one already). */
export async function holdsAnyFeature(ctx: CommandRuntimeContext, scope: DocumentsScope, features: readonly string[]) {
  const userId = ctx.auth?.sub
  if (!userId || !ctx.container.hasRegistration('rbacService')) return false
  const rbac = ctx.container.resolve<RbacService>('rbacService')
  for (const feature of features) {
    if (await rbac.userHasAllFeatures(userId, [feature], scope)) return true
  }
  return false
}

/** The groups a staff member reaches, by id; null for the club administrator (every group). */
export async function reachableGroups(
  container: AwilixContainer,
  scope: DocumentsScope,
  reach: StaffReach,
  em?: EntityManager,
): Promise<Map<string, GroupDirectoryEntry> | null> {
  if (reach.clubWide) return null
  const result = new Map<string, GroupDirectoryEntry>()
  if (reach.coordinatorSectionIds.size > 0) {
    for (const group of await listGroups(container, scope, { sectionIds: [...reach.coordinatorSectionIds] }, em)) {
      result.set(group.id, group)
    }
  }
  if (reach.coachIds.size > 0) {
    for (const group of (await findGroups(container, scope, [...reach.coachIds], em)).values()) {
      if (group.isActive) result.set(group.id, group)
    }
  }
  return result
}

/** The section of a document: its own, the section of its group, or null for a club-wide one. */
export async function documentSectionId(
  container: AwilixContainer,
  scope: DocumentsScope,
  document: Pick<ClubDocument, 'scopeKind' | 'sectionId' | 'groupId'>,
  em?: EntityManager,
): Promise<string | null> {
  if (document.scopeKind === 'section') return document.sectionId ?? null
  if (document.scopeKind === 'group') {
    const groups = await findGroups(container, scope, [document.groupId ?? ''], em)
    return groups.get(document.groupId ?? '')?.sectionId ?? null
  }
  return null
}

/** Whether a document's scope covers a group. */
function coversGroup(document: ClubDocument, group: GroupDirectoryEntry): boolean {
  if (document.scopeKind === 'club') return true
  if (document.scopeKind === 'section') return document.sectionId === group.sectionId
  return document.groupId === group.id
}

/**
 * One group's documents for its staff (`GET /api/club_documents/groups/{id}/status`, J-PD04): every published document
 * whose scope covers the group, with the group's participants (confirmed, missing, no confirmer), the counts and — for
 * the coordinator and the administrator holding `remind` or `manage` — the reminder availability and each
 * participant's confirmers (the paper's "confirmed by" picker). A coach reads the names and states only.
 */
export async function groupStatus(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: DocumentsScope,
  grants: Scope,
  groupId: string,
  now: Date,
) {
  const { container } = ctx
  const reach = staffReach(grants)
  const group = (await findGroups(container, scope, [groupId], em)).get(groupId)
  if (!group || !group.isActive || !seesGroup(reach, group)) {
    return clubDocumentsErrors.throw('club_documents_scope_not_found')
  }
  const canRemind =
    managesGroup(reach, group) &&
    (await holdsAnyFeature(ctx, scope, ['club_documents.remind', 'club_documents.manage']))
  const { today } = await clubClock(container, scope, now, em)
  const documents = (
    await em.find(
      ClubDocument,
      { ...scope, deletedAt: null, status: 'published' },
      { orderBy: { createdAt: 'desc', id: 'desc' } },
    )
  ).filter((document) => coversGroup(document, group))
  const versionIds = documents.flatMap((row) => (row.currentVersionId ? [row.currentVersionId] : []))
  const versions = versionIds.length ? await em.find(ClubDocumentVersion, { ...scope, id: { $in: versionIds } }) : []
  const versionOf = new Map(versions.map((row) => [row.id, row]))
  const only = new Set([group.id])
  const items = []
  for (const document of documents) {
    const rows = await documentStatus(container, em, scope, document, today, only)
    const version = document.currentVersionId ? versionOf.get(document.currentVersionId) : undefined
    const asking = isAsking({ status: document.status, validUntil: document.validUntil ?? null }, today)
    let confirmersOfRow: Map<string, Array<{ personId: string; displayName: string | null; role: string }>> | null =
      null
    let reminder: Awaited<ReturnType<typeof reminderAvailability>> | null = null
    if (canRemind) {
      const open = rows.filter((row) => row.state !== 'confirmed').map((row) => row.personId)
      const persons = await findPersons(container, scope, open, em)
      const guardians = await activeGuardians(container, scope, open, today, em)
      const ids = new Map(
        open.map((personId) => [
          personId,
          confirmersOf(
            { personId, birthDate: persons.get(personId)?.birthDate ?? null },
            guardians.get(personId) ?? [],
            today,
          ),
        ]),
      )
      const names = await findPersons(container, scope, [...new Set([...ids.values()].flat())], em)
      confirmersOfRow = new Map(
        [...ids].map(([personId, confirmerIds]) => [
          personId,
          confirmerIds.map((confirmerId) => ({
            personId: confirmerId,
            displayName: displayName(names.get(confirmerId)),
            role:
              confirmerRole(
                confirmerId,
                { personId, birthDate: persons.get(personId)?.birthDate ?? null },
                guardians.get(personId) ?? [],
                today,
              ) ?? 'guardian',
          })),
        ]),
      )
      reminder = asking
        ? await reminderAvailability(container, em, scope, document.id, rows, today)
        : { recipients: 0, available: false, nextAllowedOn: null }
    }
    items.push({
      id: document.id,
      kind: document.kind,
      title: version?.title ?? document.title,
      scopeKind: document.scopeKind,
      validFrom: document.validFrom ?? null,
      validUntil: document.validUntil ?? null,
      asking,
      currentVersion: version
        ? { id: version.id, number: version.number, publishedAt: version.publishedAt.toISOString() }
        : null,
      counts: { inScope: rows.length, ...stateCounts(rows.map((row) => row.state)) },
      reminder,
      rows: rows.map((row) => ({
        personId: row.personId,
        displayName: row.displayName,
        state: row.state,
        confirmationId: canRemind ? row.confirmationId : null,
        confirmedAt: row.confirmedAt,
        confirmedByName: row.confirmedByName,
        channel: row.channel,
        versionNumber: row.versionNumber,
        confirmers: confirmersOfRow?.get(row.personId) ?? null,
      })),
    })
  }
  return {
    group: { id: group.id, name: group.name, sectionId: group.sectionId },
    today,
    canRemind,
    items,
    total: items.length,
    page: 1,
    pageSize: Math.max(items.length, 1),
    totalPages: 1,
  }
}

/**
 * The published documents a staff member may print as blank versions on the phone (`GET
 * /api/club_documents/staff/documents`, REQ-PD14): the administrator and the treasurer every one; the coordinator those
 * of their sections and of their sections' groups. Anyone else gets an empty list (the member page asks every member).
 */
export async function staffDocuments(
  container: AwilixContainer,
  em: EntityManager,
  scope: DocumentsScope,
  grants: Scope,
) {
  const reach = staffReach(grants)
  const empty = { items: [], total: 0, page: 1, pageSize: 1, totalPages: 1 }
  if (!reach.clubWide && !reach.treasurer && reach.coordinatorSectionIds.size === 0) return empty
  const documents = await em.find(
    ClubDocument,
    { ...scope, deletedAt: null, status: 'published' },
    { orderBy: { createdAt: 'desc', id: 'desc' } },
  )
  const groups = await findGroups(
    container,
    scope,
    [...new Set(documents.flatMap((row) => (row.groupId ? [row.groupId] : [])))],
    em,
  )
  const sectionOf = (document: ClubDocument): string | null =>
    document.scopeKind === 'section'
      ? (document.sectionId ?? null)
      : document.scopeKind === 'group'
        ? (groups.get(document.groupId ?? '')?.sectionId ?? null)
        : null
  const allowed = documents.filter((document) => printsVersion(reach, sectionOf(document)))
  const sections = await findSections(
    container,
    scope,
    [...new Set(allowed.flatMap((row) => (row.sectionId ? [row.sectionId] : [])))],
    em,
  )
  const versionIds = allowed.flatMap((row) => (row.currentVersionId ? [row.currentVersionId] : []))
  const versions = versionIds.length ? await em.find(ClubDocumentVersion, { ...scope, id: { $in: versionIds } }) : []
  const versionOf = new Map(versions.map((row) => [row.id, row]))
  const items = allowed.flatMap((document) => {
    const version = document.currentVersionId ? versionOf.get(document.currentVersionId) : undefined
    if (!version) return []
    return [
      {
        id: document.id,
        kind: document.kind,
        title: version.title,
        scopeKind: document.scopeKind,
        scopeName:
          document.scopeKind === 'section'
            ? (sections.get(document.sectionId ?? '')?.name ?? null)
            : document.scopeKind === 'group'
              ? (groups.get(document.groupId ?? '')?.name ?? null)
              : null,
        validFrom: document.validFrom ?? null,
        validUntil: document.validUntil ?? null,
        currentVersion: { id: version.id, number: version.number, publishedAt: version.publishedAt.toISOString() },
      },
    ]
  })
  return { items, total: items.length, page: 1, pageSize: Math.max(items.length, 1), totalPages: 1 }
}

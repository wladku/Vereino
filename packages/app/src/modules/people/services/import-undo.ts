// What the undo of a committed people import (#2102, `people.imports.undo`) reads about the persons the import created,
// inside the undo's transaction and in the import's club only: their own records in `people` outside the import, the
// family links of the import, the other imports that wrote them, the `groups` memberships (through the
// `groups.membershipImporter` hook, which tells the import's own memberships apart) and every other module's history
// (the departure contributors). The rules that turn these facts into reasons are `lib/import-undo.ts`.
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { DepartureRequest, Guardianship, Person, PersonConsentEvent, RoleAssignment } from '../data/entities'
import { importGuardianshipChanged, type CreatedPersonFacts, type UndoReason } from '../lib/import-undo'
import type { ClubScope } from './club-clock'
import { departureContributors } from './departure'
import type { MembershipImporter } from './membership-importer'

/** The `groups` departure contributor: the hook answers for it, telling the import's own memberships apart. */
const GROUPS_MODULE = 'groups'

export type UndoSubjects = {
  /** The created persons still alive (one removed since, by the undo of its own entry, is gone already). */
  persons: Person[]
  /** The import's family links still alive. */
  guardianships: Guardianship[]
}

/** Loads and row-locks the created persons and the import's family links that are still alive, in id order. */
export async function lockUndoSubjects(
  em: EntityManager,
  scope: ClubScope,
  personIds: readonly string[],
  guardianshipIds: readonly string[],
): Promise<UndoSubjects> {
  const lock = { lockMode: LockMode.PESSIMISTIC_WRITE as const, orderBy: { id: 'asc' as const } }
  const persons =
    personIds.length > 0 ? await em.find(Person, { ...scope, id: { $in: [...personIds] }, deletedAt: null }, lock) : []
  const guardianships =
    guardianshipIds.length > 0
      ? await em.find(Guardianship, { ...scope, id: { $in: [...guardianshipIds] }, deletedAt: null }, lock)
      : []
  return { persons, guardianships }
}

function countIds(ids: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  return counts
}

/** The created persons another committed import wrote too (it matched or updated them). */
async function personsInOtherImports(
  em: EntityManager,
  scope: ClubScope,
  importId: string,
  personIds: readonly string[],
): Promise<Set<string>> {
  // The ids are uuids read from the database, so the array literal holds nothing but hex digits and dashes.
  const rows = await em.getConnection().execute<Array<{ person_id: string }>>(
    `select distinct p.person_id
       from people_import_rows r
       cross join lateral jsonb_array_elements_text(coalesce(r.result::jsonb -> 'personIds', '[]'::jsonb)) as p(person_id)
      where r.tenant_id = ? and r.organization_id = ? and r.deleted_at is null and r.import_id <> ?
        and r.committed_at is not null and p.person_id = any(?::text[])`,
    [scope.tenantId, scope.organizationId, importId, `{${personIds.join(',')}}`],
  )
  return new Set(rows.map((row) => row.person_id))
}

export type UndoFacts = {
  created: CreatedPersonFacts[]
  /** The reasons about what the import created for persons it only matched. */
  matched: UndoReason[]
}

/**
 * Per created person, everything outside the import that stops the undo; and, for what the import created for persons
 * it only matched, a changed family link (named by its ward) and a membership used since (named by its participant).
 */
export async function undoFacts(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: ClubScope,
  input: {
    importId: string
    subjects: UndoSubjects
    membershipIds: readonly string[]
    rowNoByGuardianship: ReadonlyMap<string, number>
    rowNoByMembership: ReadonlyMap<string, number>
    importer: MembershipImporter | null
  },
): Promise<UndoFacts> {
  const persons = input.subjects.persons
  const ids = persons.map((person) => person.id)
  const created = new Set(ids)
  const matched: UndoReason[] = []
  for (const link of input.subjects.guardianships) {
    if (created.has(link.guardianPersonId) || created.has(link.wardPersonId) || !importGuardianshipChanged(link))
      continue
    matched.push({
      code: 'guardianship_changed',
      personId: link.wardPersonId,
      rowNo: input.rowNoByGuardianship.get(link.id) ?? 0,
    })
  }
  const groupFacts = input.importer?.importUndoFacts
    ? await input.importer.importUndoFacts({ ...ctx, transactionalEm: em }, scope, {
        personIds: ids,
        membershipIds: input.membershipIds,
      })
    : null
  for (const used of groupFacts?.usedMemberships ?? []) {
    if (created.has(used.personId)) continue
    matched.push({
      code: 'membership_in_use',
      personId: used.personId,
      rowNo: input.rowNoByMembership.get(used.membershipId) ?? 0,
    })
  }
  if (persons.length === 0) return { created: [], matched }
  const importLinks = new Set(input.subjects.guardianships.map((row) => row.id))
  const [roles, departures, consents, links, inOtherImport] = await Promise.all([
    em.find(RoleAssignment, { ...scope, deletedAt: null, personId: { $in: ids } }, { fields: ['id', 'personId'] }),
    em.find(
      DepartureRequest,
      { ...scope, deletedAt: null, subjectPersonId: { $in: ids } },
      { fields: ['id', 'subjectPersonId'] },
    ),
    em.find(PersonConsentEvent, { ...scope, subjectPersonId: { $in: ids } }, { fields: ['id', 'subjectPersonId'] }),
    // Every live family link of the created persons: the import's own (changed or not) and any other.
    em.find(Guardianship, {
      ...scope,
      deletedAt: null,
      $or: [{ guardianPersonId: { $in: ids } }, { wardPersonId: { $in: ids } }],
    }),
    personsInOtherImports(em, scope, input.importId, ids),
  ])
  const roleCounts = countIds(roles.map((row) => row.personId))
  const departureCounts = countIds(departures.map((row) => row.subjectPersonId))
  const consentCounts = countIds(consents.map((row) => row.subjectPersonId))
  const otherLinks = new Map<string, number>()
  const changedLinks = new Set<string>()
  for (const link of links) {
    for (const personId of new Set([link.guardianPersonId, link.wardPersonId])) {
      if (!created.has(personId)) continue
      if (!importLinks.has(link.id)) otherLinks.set(personId, (otherLinks.get(personId) ?? 0) + 1)
      else if (importGuardianshipChanged(link)) changedLinks.add(personId)
    }
  }
  const usedBy = new Set((groupFacts?.usedMemberships ?? []).map((used) => used.personId))
  const otherMembers = new Set(groupFacts?.personsWithOtherMemberships ?? [])
  const contributors = departureContributors(ctx.container).filter(
    (entry) => !(groupFacts && entry.module === GROUPS_MODULE),
  )
  const facts: CreatedPersonFacts[] = []
  for (const person of persons) {
    const modules: string[] = []
    for (const entry of contributors) {
      if (await entry.contributor.hasHistory(em, { ...scope, personId: person.id })) modules.push(entry.module)
    }
    facts.push({
      personId: person.id,
      hasAccount: Boolean(person.userId),
      roleAssignments: roleCounts.get(person.id) ?? 0,
      departureRequests: departureCounts.get(person.id) ?? 0,
      otherGuardianships: otherLinks.get(person.id) ?? 0,
      changedImportGuardianship: changedLinks.has(person.id),
      consentEvents: consentCounts.get(person.id) ?? 0,
      inOtherImport: inOtherImport.has(person.id),
      membershipInUse: usedBy.has(person.id),
      otherMemberships: otherMembers.has(person.id),
      modulesWithHistory: modules,
    })
  }
  return { created: facts, matched }
}

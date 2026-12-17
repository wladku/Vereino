// The reads of `club_documents` (participation declarations spec *API* and *UI*; #1697): the panel list, a document
// with its versions, the publish preview, the member's documents and pending count, a confirmation's print payload and
// a version's print payload. Every read is narrowed to the caller's tenant and organization; a club B id reads as
// unknown (404).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { Scope } from '@vereino/core'
import { clubDocumentsErrors } from '../api/errors'
import { ClubDocument, ClubDocumentConfirmation, ClubDocumentVersion } from '../data/entities'
import { confirmerRole, confirmersOf } from '../lib/confirmers'
import type { DocumentKind, DocumentStatus, ScopeKind } from '../lib/documents'
import { birthYear, hashLabel, referenceNumber } from '../lib/print'
import { printsVersion, staffReach } from '../lib/staff'
import { askingFloor, currentConfirmation, isAsking, scopeCovers, stateCounts } from '../lib/status'
import {
  activeGuardians,
  clubClock,
  clubName,
  displayName,
  findGroups,
  findPersons,
  findSections,
  participantMemberships,
  type DocumentsScope,
} from './directory'
import { documentSectionId } from './staff'
import { documentStatus, subjectsInScope, versionsOf, type StatusRow } from './status'

export const PAGE_SIZE_DEFAULT = 25
export const PAGE_SIZE_MAX = 100

export function versionView(row: ClubDocumentVersion) {
  return {
    id: row.id,
    number: row.number,
    title: row.title,
    asksAgain: row.asksAgain,
    changeReason: row.changeReason ?? null,
    publishedAt: row.publishedAt.toISOString(),
    bodySha256: row.bodySha256,
  }
}

/** The names of the sections and groups the documents are scoped to, by id. */
async function scopeNames(
  container: AwilixContainer,
  scope: DocumentsScope,
  documents: readonly ClubDocument[],
  em?: EntityManager,
): Promise<(document: ClubDocument) => string | null> {
  const sections = await findSections(
    container,
    scope,
    [...new Set(documents.flatMap((row) => (row.sectionId ? [row.sectionId] : [])))],
    em,
  )
  const groups = await findGroups(
    container,
    scope,
    [...new Set(documents.flatMap((row) => (row.groupId ? [row.groupId] : [])))],
    em,
  )
  return (document) => {
    if (document.scopeKind === 'section') return sections.get(document.sectionId ?? '')?.name ?? null
    if (document.scopeKind === 'group') return groups.get(document.groupId ?? '')?.name ?? null
    return null
  }
}

function documentBase(row: ClubDocument, scopeName: string | null) {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    scopeKind: row.scopeKind,
    sectionId: row.sectionId ?? null,
    groupId: row.groupId ?? null,
    scopeName,
    validFrom: row.validFrom ?? null,
    validUntil: row.validUntil ?? null,
    status: row.status,
    currentVersionId: row.currentVersionId ?? null,
    updatedAt: row.updatedAt.toISOString(),
  }
}

/** A live document of the club, or 404. */
export async function loadDocument(em: EntityManager, scope: DocumentsScope, id: string): Promise<ClubDocument> {
  const row = await em.findOne(ClubDocument, { id, ...scope, deletedAt: null })
  if (!row) return clubDocumentsErrors.throw('club_documents_not_found')
  return row
}

export type DocumentListFilter = {
  status?: DocumentStatus
  kind?: DocumentKind
  scopeKind?: ScopeKind
  page: number
  pageSize: number
}

/** The panel list: the club's documents, newest first, with the confirmed and in-scope counts of today. */
export async function listDocuments(
  container: AwilixContainer,
  em: EntityManager,
  scope: DocumentsScope,
  filter: DocumentListFilter,
  now: Date,
) {
  const where = {
    ...scope,
    deletedAt: null,
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.kind ? { kind: filter.kind } : {}),
    ...(filter.scopeKind ? { scopeKind: filter.scopeKind } : {}),
  }
  const [rows, total] = await em.findAndCount(ClubDocument, where, {
    orderBy: { createdAt: 'desc', id: 'desc' },
    limit: filter.pageSize,
    offset: (filter.page - 1) * filter.pageSize,
  })
  const { today } = await clubClock(container, scope, now, em)
  const nameOf = await scopeNames(container, scope, rows, em)
  const versionIds = rows.flatMap((row) => (row.currentVersionId ? [row.currentVersionId] : []))
  const versions = versionIds.length
    ? await em.find(ClubDocumentVersion, { ...scope, id: { $in: versionIds } }, { fields: ['id', 'number'] })
    : []
  const numberOf = new Map(versions.map((row) => [row.id, row.number]))
  const items = []
  for (const row of rows) {
    const status = row.status === 'draft' ? null : await documentStatus(container, em, scope, row, today)
    const inScope = status ? status.length : (await subjectsInScope(container, scope, row, today, em)).size
    const counts = stateCounts((status ?? []).map((entry) => entry.state))
    items.push({
      ...documentBase(row, nameOf(row)),
      currentVersionNumber: row.currentVersionId ? (numberOf.get(row.currentVersionId) ?? null) : null,
      inScopeCount: inScope,
      confirmedCount: counts.confirmed,
      missingCount: counts.missing,
      noConfirmerCount: counts.no_confirmer,
    })
  }
  return { items, total, page: filter.page, pageSize: filter.pageSize, totalPages: Math.ceil(total / filter.pageSize) }
}

/** The panel editor: the document with its draft text and its versions (newest first). */
export async function documentDetail(container: AwilixContainer, em: EntityManager, scope: DocumentsScope, id: string) {
  const row = await loadDocument(em, scope, id)
  const nameOf = await scopeNames(container, scope, [row], em)
  const versions = await versionsOf(em, scope, row.id)
  return {
    ...documentBase(row, nameOf(row)),
    draftBody: row.draftBody ?? null,
    versions: versions.reverse().map(versionView),
  }
}

/** What a publish would ask: the subjects in scope, the people who would be reminded and those with nobody. */
export async function publishPreview(
  container: AwilixContainer,
  em: EntityManager,
  scope: DocumentsScope,
  id: string,
  now: Date,
) {
  const row = await loadDocument(em, scope, id)
  const { today } = await clubClock(container, scope, now, em)
  const subjects = [...(await subjectsInScope(container, scope, row, today, em)).keys()]
  const persons = await findPersons(container, scope, subjects, em)
  const guardians = await activeGuardians(container, scope, subjects, today, em)
  const confirmers = new Set<string>()
  let guardianConfirmers = 0
  let adults = 0
  let noConfirmer = 0
  for (const personId of subjects) {
    const ids = confirmersOf(
      { personId, birthDate: persons.get(personId)?.birthDate ?? null },
      guardians.get(personId) ?? [],
      today,
    )
    if (ids.length === 0) noConfirmer += 1
    else if (ids.length === 1 && ids[0] === personId) adults += 1
    for (const confirmer of ids) {
      if (confirmer !== personId && !confirmers.has(confirmer)) guardianConfirmers += 1
      confirmers.add(confirmer)
    }
  }
  const versions = await versionsOf(em, scope, row.id)
  return {
    inScope: subjects.length,
    confirmers: confirmers.size,
    guardians: guardianConfirmers,
    adults,
    noConfirmer,
    nextNumber: versions.length + 1,
  }
}

/**
 * The status table of one document, filtered by section, group and state, paged. `onlyGroupIds` is the caller's reach
 * below the administrator (a coordinator's sections' groups, a coach's groups; phase 2, #1698): only those groups'
 * participants are listed and counted, and a section or group filter outside it answers 404.
 */
export async function statusTable(
  container: AwilixContainer,
  em: EntityManager,
  scope: DocumentsScope,
  filter: {
    documentId: string
    groupId?: string
    sectionId?: string
    state?: StatusRow['state']
    page: number
    pageSize: number
  },
  now: Date,
  onlyGroupIds: ReadonlySet<string> | null = null,
) {
  const row = await loadDocument(em, scope, filter.documentId)
  if (onlyGroupIds !== null && filter.groupId && !onlyGroupIds.has(filter.groupId)) {
    return clubDocumentsErrors.throw('club_documents_scope_not_found')
  }
  const { today } = await clubClock(container, scope, now, em)
  const all = await documentStatus(container, em, scope, row, today, onlyGroupIds)
  let sectionGroups: Set<string> | null = null
  if (filter.sectionId) {
    const groups = await findGroups(
      container,
      scope,
      [...new Set(all.flatMap((entry) => entry.groups.map((g) => g.id)))],
      em,
    )
    sectionGroups = new Set(
      [...groups.values()].filter((group) => group.sectionId === filter.sectionId).map((group) => group.id),
    )
  }
  const rows = all.filter(
    (entry) =>
      (!filter.groupId || entry.groups.some((group) => group.id === filter.groupId)) &&
      (!sectionGroups || entry.groups.some((group) => sectionGroups.has(group.id))) &&
      (!filter.state || entry.state === filter.state),
  )
  const counts = stateCounts(all.map((entry) => entry.state))
  const start = (filter.page - 1) * filter.pageSize
  return {
    items: rows.slice(start, start + filter.pageSize),
    total: rows.length,
    page: filter.page,
    pageSize: filter.pageSize,
    totalPages: Math.ceil(rows.length / filter.pageSize),
    counts: { inScope: all.length, ...counts },
  }
}

/** The persons the caller confirms or reads for: themself (`self` grant) and their wards (`guardian` grant). */
export function callerSubjects(grants: Scope): { selfId: string | null; wardIds: string[] } {
  const selfId = grants.find((grant) => grant.kind === 'self')?.ids?.[0] ?? null
  const wardIds = [...new Set(grants.filter((grant) => grant.kind === 'guardian').flatMap((grant) => grant.ids ?? []))]
  return { selfId, wardIds: wardIds.filter((id) => id !== selfId) }
}

type MemberSubject = {
  personId: string
  displayName: string | null
  relation: 'self' | 'ward'
  state: 'confirmed' | 'missing'
  canConfirm: boolean
  confirmation: {
    id: string
    versionNumber: number
    confirmedAt: string
    confirmedByName: string | null
    channel: string
  } | null
}

/**
 * The documents that apply to the caller or the caller's wards: published documents whose scope covers a subject
 * today, and archived ones a subject confirmed (read-only). Awaiting first, then confirmed, then archived.
 */
export async function memberDocuments(
  container: AwilixContainer,
  em: EntityManager,
  scope: DocumentsScope,
  grants: Scope,
  now: Date,
  options: { personId?: string; documentId?: string } = {},
) {
  const { selfId, wardIds } = callerSubjects(grants)
  let subjectIds = [...(selfId ? [selfId] : []), ...wardIds]
  if (options.personId) {
    if (!subjectIds.includes(options.personId)) return clubDocumentsErrors.throw('club_documents_not_found')
    subjectIds = [options.personId]
  }
  const { today } = await clubClock(container, scope, now, em)
  const documents = subjectIds.length
    ? await em.find(
        ClubDocument,
        {
          ...scope,
          deletedAt: null,
          status: { $in: ['published', 'archived'] },
          ...(options.documentId ? { id: options.documentId } : {}),
        },
        { orderBy: { createdAt: 'desc', id: 'desc' } },
      )
    : []
  if (documents.length === 0) return { items: [], today }
  const documentIds = documents.map((row) => row.id)
  const versions = await em.find(
    ClubDocumentVersion,
    { ...scope, documentId: { $in: documentIds } },
    { orderBy: { number: 'asc' } },
  )
  const confirmations = await em.find(
    ClubDocumentConfirmation,
    { ...scope, documentId: { $in: documentIds }, subjectPersonId: { $in: subjectIds } },
    { orderBy: { confirmedAt: 'asc' } },
  )
  const memberships = await participantMemberships(container, scope, subjectIds, today, em)
  const persons = await findPersons(container, scope, subjectIds, em)
  const guardians = await activeGuardians(container, scope, subjectIds, today, em)
  const confirmerNames = await findPersons(
    container,
    scope,
    [...new Set(confirmations.flatMap((row) => (row.byPersonId ? [row.byPersonId] : [])))],
    em,
  )
  const nameOf = await scopeNames(container, scope, documents, em)
  const callerId = selfId ?? ''
  const items: Array<{
    document: ClubDocument
    view: {
      id: string
      kind: DocumentKind
      title: string
      scopeKind: ScopeKind
      scopeName: string | null
      status: DocumentStatus
      validFrom: string | null
      validUntil: string | null
      asking: boolean
      awaiting: boolean
      currentVersion: ReturnType<typeof versionView> | null
      subjects: MemberSubject[]
    }
    currentVersion: ClubDocumentVersion | null
    history: Array<{
      id: string
      subjectPersonId: string
      versionNumber: number
      confirmedAt: string
      confirmedByName: string | null
      channel: string
    }>
  }> = []
  for (const document of documents) {
    const docVersions = versions.filter((row) => row.documentId === document.id)
    const floor = askingFloor(docVersions)
    const asking = isAsking({ status: document.status, validUntil: document.validUntil ?? null }, today)
    const subjects: MemberSubject[] = []
    for (const personId of subjectIds) {
      const rows = confirmations.filter((row) => row.documentId === document.id && row.subjectPersonId === personId)
      const covered =
        document.status === 'published' ? scopeCovers(document, memberships.get(personId) ?? []) : rows.length > 0
      if (!covered) continue
      const current = currentConfirmation(rows, floor)
      const person = persons.get(personId)
      const role = confirmerRole(
        callerId,
        { personId, birthDate: person?.birthDate ?? null },
        guardians.get(personId) ?? [],
        today,
      )
      subjects.push({
        personId,
        displayName: displayName(person),
        relation: personId === selfId ? 'self' : 'ward',
        state: current ? 'confirmed' : 'missing',
        canConfirm: asking && !current && role !== null,
        confirmation: current
          ? {
              id: current.id,
              versionNumber: current.versionNumber,
              confirmedAt: current.confirmedAt.toISOString(),
              confirmedByName: current.byPersonId ? displayName(confirmerNames.get(current.byPersonId)) : null,
              channel: current.channel,
            }
          : null,
      })
    }
    if (subjects.length === 0) continue
    const currentVersion = docVersions.find((row) => row.id === document.currentVersionId) ?? null
    const awaiting = subjects.some((subject) => subject.canConfirm)
    items.push({
      document,
      view: {
        id: document.id,
        kind: document.kind,
        title: currentVersion?.title ?? document.title,
        scopeKind: document.scopeKind,
        scopeName: nameOf(document),
        status: document.status,
        validFrom: document.validFrom ?? null,
        validUntil: document.validUntil ?? null,
        asking,
        awaiting,
        currentVersion: currentVersion ? versionView(currentVersion) : null,
        subjects,
      },
      currentVersion,
      history: confirmations
        .filter((row) => row.documentId === document.id)
        .map((row) => ({
          id: row.id,
          subjectPersonId: row.subjectPersonId,
          versionNumber: row.versionNumber,
          confirmedAt: row.confirmedAt.toISOString(),
          confirmedByName: row.byPersonId ? displayName(confirmerNames.get(row.byPersonId)) : null,
          channel: row.channel,
        }))
        .reverse(),
    })
  }
  const rank = (entry: (typeof items)[number]) =>
    entry.view.awaiting ? 0 : entry.document.status === 'published' ? 1 : 2
  items.sort((a, b) => rank(a) - rank(b))
  return { items, today }
}

/** The caller's member list (`GET /me/documents`). */
export async function memberDocumentList(
  container: AwilixContainer,
  em: EntityManager,
  scope: DocumentsScope,
  grants: Scope,
  now: Date,
  personId?: string,
) {
  const { items } = await memberDocuments(container, em, scope, grants, now, personId ? { personId } : {})
  const views = items.map((entry) => entry.view)
  return { items: views, total: views.length, page: 1, pageSize: Math.max(views.length, 1), totalPages: 1 }
}

/** One document for the caller (`GET /me/documents/{id}`): the current text and the history; 404 when it does not apply. */
export async function memberDocument(
  container: AwilixContainer,
  em: EntityManager,
  scope: DocumentsScope,
  grants: Scope,
  now: Date,
  documentId: string,
) {
  const { items } = await memberDocuments(container, em, scope, grants, now, { documentId })
  const entry = items.at(0)
  if (!entry) return clubDocumentsErrors.throw('club_documents_not_found')
  return { ...entry.view, body: entry.currentVersion?.body ?? null, history: entry.history }
}

/** How many documents await the caller's confirmation (the Today card). */
export async function pendingCount(
  container: AwilixContainer,
  em: EntityManager,
  scope: DocumentsScope,
  grants: Scope,
  now: Date,
): Promise<number> {
  const { items } = await memberDocuments(container, em, scope, grants, now)
  return items.filter((entry) => entry.view.awaiting).length
}

/** Whether the grants let the caller read a confirmation of `subjectPersonId`: club admin, the adult, a guardian. */
function readsConfirmation(grants: Scope, subjectPersonId: string): boolean {
  return grants.some(
    (grant) =>
      grant.kind === 'club_admin' ||
      ((grant.kind === 'self' || grant.kind === 'guardian') && (grant.ids ?? []).includes(subjectPersonId)),
  )
}

/** Whether a section coordinator reaches the subject: a participant today of a group in one of their sections. */
async function coordinatorReadsConfirmation(
  container: AwilixContainer,
  em: EntityManager,
  scope: DocumentsScope,
  grants: Scope,
  subjectPersonId: string,
  now: Date,
): Promise<boolean> {
  const reach = staffReach(grants)
  if (reach.coordinatorSectionIds.size === 0) return false
  const { today } = await clubClock(container, scope, now, em)
  const memberships = await participantMemberships(container, scope, [subjectPersonId], today, em)
  return (memberships.get(subjectPersonId) ?? []).some((row) => reach.coordinatorSectionIds.has(row.sectionId))
}

/** The print payload of a confirmation (REQ-PD08); 404 for an unknown one or one outside the caller's grants. */
export async function confirmationPrint(
  container: AwilixContainer,
  em: EntityManager,
  scope: DocumentsScope,
  grants: Scope,
  id: string,
) {
  const row = await em.findOne(ClubDocumentConfirmation, { id, ...scope })
  // The coordinator of a section reaches the confirmations of its participants (phase 2, #1698); a treasurer or a coach
  // none.
  if (
    !row ||
    !(
      readsConfirmation(grants, row.subjectPersonId) ||
      (await coordinatorReadsConfirmation(container, em, scope, grants, row.subjectPersonId, new Date()))
    )
  ) {
    return clubDocumentsErrors.throw('club_documents_confirmation_not_found')
  }
  const version = await em.findOne(ClubDocumentVersion, { id: row.versionId, ...scope })
  const document = await em.findOne(ClubDocument, { id: row.documentId, ...scope })
  if (!version || !document) return clubDocumentsErrors.throw('club_documents_confirmation_not_found')
  const ids = [row.subjectPersonId, ...(row.byPersonId ? [row.byPersonId] : [])]
  const persons = await findPersons(container, scope, ids, em)
  const subject = persons.get(row.subjectPersonId)
  const confirmer = row.byPersonId ? persons.get(row.byPersonId) : undefined
  const nameOf = await scopeNames(container, scope, [document], em)
  const { timeZone } = await clubClock(container, scope, row.confirmedAt, em)
  return {
    id: row.id,
    reference: referenceNumber(row.id),
    clubName: await clubName(container, scope, em),
    timeZone,
    document: {
      id: document.id,
      kind: document.kind,
      title: version.title,
      scopeKind: document.scopeKind,
      scopeName: nameOf(document),
    },
    version: {
      id: version.id,
      number: version.number,
      publishedAt: version.publishedAt.toISOString(),
      body: version.body,
    },
    bodySha256: row.bodySha256,
    hashLabel: hashLabel(row.bodySha256),
    subject: { name: displayName(subject), birthYear: birthYear(subject?.birthDate ?? null) },
    // A confirmer erased since reads as unknown: the page shows "guardian (data deleted)".
    confirmer: row.byPersonId
      ? {
          name: confirmer && !confirmer.anonymized ? displayName(confirmer) : null,
          erased: !confirmer || confirmer.anonymized === true,
        }
      : null,
    byRole: row.byRole ?? null,
    channel: row.channel,
    confirmedAt: row.confirmedAt.toISOString(),
    recordedAt: row.recordedAt.toISOString(),
    locale: row.locale,
  }
}

/**
 * The print payload of a document version for a paper signature (REQ-PD14): club texts only, no person. The
 * administrator and the treasurer print every version, the section coordinator those of their sections' documents
 * (phase 2, #1698); anyone else reads it as unknown (404).
 */
export async function versionPrint(
  container: AwilixContainer,
  em: EntityManager,
  scope: DocumentsScope,
  grants: Scope,
  id: string,
) {
  const version = await em.findOne(ClubDocumentVersion, { id, ...scope })
  const document = version
    ? await em.findOne(ClubDocument, { id: version.documentId, ...scope, deletedAt: null })
    : null
  if (!version || !document) return clubDocumentsErrors.throw('club_documents_version_not_found')
  if (!printsVersion(staffReach(grants), await documentSectionId(container, scope, document, em))) {
    return clubDocumentsErrors.throw('club_documents_version_not_found')
  }
  const nameOf = await scopeNames(container, scope, [document], em)
  const { timeZone } = await clubClock(container, scope, version.publishedAt, em)
  return {
    clubName: await clubName(container, scope, em),
    timeZone,
    documentId: document.id,
    documentTitle: version.title,
    kind: document.kind,
    scopeKind: document.scopeKind,
    scopeName: nameOf(document),
    number: version.number,
    publishedAt: version.publishedAt.toISOString(),
    asksAgain: version.asksAgain,
    changeReason: version.changeReason ?? null,
    body: version.body,
    bodySha256: version.bodySha256,
    hashLabel: hashLabel(version.bodySha256),
  }
}

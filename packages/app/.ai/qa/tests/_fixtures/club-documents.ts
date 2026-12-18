// Fixtures of the participation declarations tests (participation declarations spec *Integration Coverage*, #1697): a
// club with the section "Pływanie" (groups A and B) and the section "Piłka" (group C), three guardians, an adult member,
// a 16-year-old ward with an own account, an adult participant without a birth date and without a guardian ("no
// confirmer"), and a family of the other section; plus the `club_documents` API calls and the reminder rows.
import { expect, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { memberAccount, type Member } from './attendance'
import { create } from './club-structure'
import { birthDateTurning, calendarDate, call, createPerson, type Club } from './club'
import { addMembership, createGroup } from './groups'
import { createGuardianship } from './people'

export type DocumentsClub = {
  club: Club
  admin: string
  section: string
  otherSection: string
  groupA: string
  groupB: string
  groupC: string
  /** Guardian of C1 and C2 (two children) and of the teen T. */
  g1: Member
  /** Guardian of C3. */
  g2: Member
  /** Second guardian of C1. */
  g3: Member
  /** An adult participant of group A who confirms for themself. */
  adult: Member
  /** A 16-year-old participant of group A with an own account (ward of G1). */
  teen: Member
  /** The guardian of D1 in the other section. */
  other: Member
  c1: string
  c2: string
  c3: string
  /** An adult participant of group A without a birth date and without a guardian: nobody may confirm. */
  nobody: string
  d1: string
}

async function person(request: APIRequestContext, club: Club, firstName: string, lastName: string, age: number | null) {
  return createPerson(request, club.adminToken, {
    firstName,
    lastName,
    ...(age === null ? {} : { birthDate: birthDateTurning(age) }),
  })
}

async function member(
  request: APIRequestContext,
  club: Club,
  firstName: string,
  lastName: string,
  age: number,
  label: string,
) {
  return memberAccount(request, club, await person(request, club, firstName, lastName, age), label)
}

export async function documentsClubFor(request: APIRequestContext, club: Club): Promise<DocumentsClub> {
  const admin = club.adminToken
  const section = await create(request, admin, 'sections', { name: 'Pływanie' })
  const otherSection = await create(request, admin, 'sections', { name: 'Piłka' })
  const groupA = await createGroup(request, admin, { sectionId: section, name: 'Delfinki', kind: 'class_group' })
  const groupB = await createGroup(request, admin, { sectionId: section, name: 'Rekiny', kind: 'class_group' })
  const groupC = await createGroup(request, admin, { sectionId: otherSection, name: 'Żaki', kind: 'team' })
  const since = calendarDate(-30)
  const join = (groupId: string, personId: string) =>
    addMembership(request, admin, { groupId, personId, role: 'participant', validFrom: since })
  const g1 = await member(request, club, 'Anna', 'Kowalska', 40, 'docs-g1')
  const g2 = await member(request, club, 'Ewa', 'Mazur', 38, 'docs-g2')
  const g3 = await member(request, club, 'Piotr', 'Kowalski', 41, 'docs-g3')
  const other = await member(request, club, 'Olga', 'Obca', 42, 'docs-other')
  const adult = await member(request, club, 'Adam', 'Dorosły', 19, 'docs-adult')
  const teen = await member(request, club, 'Tola', 'Kowalska', 16, 'docs-teen')
  const c1 = await person(request, club, 'Jan', 'Kowalski', 10)
  const c2 = await person(request, club, 'Ola', 'Kowalska', 8)
  const c3 = await person(request, club, 'Leo', 'Mazur', 9)
  const nobody = await person(request, club, 'Nikt', 'Bezdaty', null)
  const d1 = await person(request, club, 'Zoe', 'Obca', 9)
  for (const personId of [c1, c3, adult.personId, teen.personId, nobody]) await join(groupA, personId)
  await join(groupB, c2)
  await join(groupC, d1)
  const guard = (guardianPersonId: string, wardPersonId: string, isPrimaryPayer = true) =>
    createGuardianship(request, admin, { guardianPersonId, wardPersonId, isPrimaryPayer, validFrom: since })
  await guard(g1.personId, c1)
  await guard(g3.personId, c1, false)
  await guard(g1.personId, c2)
  await guard(g1.personId, teen.personId)
  await guard(g2.personId, c3)
  await guard(other.personId, d1)
  return {
    club,
    admin,
    section,
    otherSection,
    groupA,
    groupB,
    groupC,
    g1,
    g2,
    g3,
    adult,
    teen,
    other,
    c1,
    c2,
    c3,
    nobody,
    d1,
  }
}

export type DocBody = Record<string, unknown> & { code?: string; id?: string; updatedAt?: string; status?: string }

export const SAMPLE_BODY =
  '§1. Zajęcia odbywają się według planu sekcji.\n\n§2. Uczestnik przychodzi 10 minut wcześniej.'

export function createDocument(request: APIRequestContext, token: string, data: Record<string, unknown>) {
  return call<DocBody>(request, 'POST', '/api/club_documents/documents', token, { data })
}

/** A draft the administrator must be able to create (201): its id. */
export async function draftDocument(
  request: APIRequestContext,
  token: string,
  data: Record<string, unknown>,
): Promise<string> {
  const created = await createDocument(request, token, {
    kind: 'rules',
    title: 'Regulamin sekcji Pływanie',
    draftBody: SAMPLE_BODY,
    ...data,
  })
  expect(created.status, `POST /api/club_documents/documents ${JSON.stringify(created.body)}`).toBe(201)
  return String(created.body?.id)
}

export type VersionView = {
  id: string
  number: number
  asksAgain: boolean
  changeReason: string | null
  bodySha256: string
}
export type DocumentDetail = DocBody & {
  draftBody: string | null
  versions: VersionView[]
  status: string
  currentVersionId: string | null
}

export async function documentDetail(request: APIRequestContext, token: string, id: string) {
  return call<DocumentDetail>(request, 'GET', `/api/club_documents/documents/${id}`, token)
}

export async function updateDocument(
  request: APIRequestContext,
  token: string,
  id: string,
  data: Record<string, unknown>,
) {
  return call<DocBody>(request, 'PUT', `/api/club_documents/documents/${id}`, token, { data })
}

export type PublishBody = DocBody & { versionId?: string; number?: number; askedCount?: number }

/** Publishes with the document's current version token. */
export async function publishDocument(
  request: APIRequestContext,
  token: string,
  id: string,
  data: { asksAgain?: boolean; changeReason?: string | null } = {},
) {
  const current = await documentDetail(request, token, id)
  expect(current.status, `GET document ${JSON.stringify(current.body)}`).toBe(200)
  return call<PublishBody>(request, 'POST', `/api/club_documents/documents/${id}/publish`, token, {
    data: { ...data, updatedAt: current.body?.updatedAt },
  })
}

/** A publish that must succeed: the new version's id and the number of people asked. */
export async function published(
  request: APIRequestContext,
  token: string,
  id: string,
  data: { asksAgain?: boolean; changeReason?: string | null } = {},
): Promise<{ versionId: string; number: number; askedCount: number }> {
  const result = await publishDocument(request, token, id, data)
  expect(result.status, `publish ${JSON.stringify(result.body)}`).toBe(200)
  return {
    versionId: String(result.body?.versionId),
    number: Number(result.body?.number),
    askedCount: Number(result.body?.askedCount),
  }
}

export type ConfirmBody = {
  code?: string
  items?: Array<{ subjectPersonId: string; confirmationId: string; created: boolean }>
  skipped?: Array<{ subjectPersonId: string; reason: string }>
}

export function confirmDocument(
  request: APIRequestContext,
  token: string,
  documentId: string,
  versionId: string,
  subjectPersonIds: string[],
) {
  return call<ConfirmBody>(request, 'POST', `/api/club_documents/documents/${documentId}/confirmations`, token, {
    data: { versionId, subjectPersonIds },
  })
}

export type MemberSubject = {
  personId: string
  state: 'confirmed' | 'missing'
  canConfirm: boolean
  confirmation: { id: string; versionNumber: number; confirmedByName: string | null; channel: string } | null
}
export type MemberDocument = DocBody & {
  title: string
  awaiting: boolean
  currentVersion: VersionView | null
  subjects: MemberSubject[]
  body?: string | null
}

export function myDocuments(request: APIRequestContext, token: string, personId?: string) {
  const query = personId ? `?personId=${personId}` : ''
  return call<{ items: MemberDocument[] }>(request, 'GET', `/api/club_documents/me/documents${query}`, token)
}

export function myDocument(request: APIRequestContext, token: string, id: string) {
  return call<MemberDocument>(request, 'GET', `/api/club_documents/me/documents/${id}`, token)
}

export async function pendingCount(request: APIRequestContext, token: string): Promise<number> {
  const result = await call<{ count: number }>(request, 'GET', '/api/club_documents/me/pending', token)
  expect(result.status, `GET me/pending ${JSON.stringify(result.body)}`).toBe(200)
  return Number(result.body?.count)
}

export type StatusRow = {
  personId: string
  state: 'confirmed' | 'missing' | 'no_confirmer'
  confirmationId: string | null
  confirmedByName: string | null
  versionNumber: number | null
  channel: string | null
}
export type StatusBody = {
  code?: string
  items: StatusRow[]
  total: number
  counts: { inScope: number; confirmed: number; missing: number; no_confirmer: number }
}

export function documentStatus(request: APIRequestContext, token: string, documentId: string, query = '') {
  return call<StatusBody>(
    request,
    'GET',
    `/api/club_documents/status?documentId=${documentId}&pageSize=100${query}`,
    token,
  )
}

/** The state of each person in a document's scope, by person id. */
export async function statesOf(
  request: APIRequestContext,
  token: string,
  documentId: string,
): Promise<Map<string, StatusRow>> {
  const result = await documentStatus(request, token, documentId)
  expect(result.status, `GET status ${JSON.stringify(result.body)}`).toBe(200)
  return new Map((result.body?.items ?? []).map((row) => [row.personId, row]))
}

export function confirmationPrint(request: APIRequestContext, token: string, id: string) {
  return call<Record<string, unknown> & { code?: string }>(
    request,
    'GET',
    `/api/club_documents/confirmations/${id}`,
    token,
  )
}

export function versionPrint(request: APIRequestContext, token: string, id: string) {
  return call<Record<string, unknown> & { code?: string }>(
    request,
    'GET',
    `/api/club_documents/versions/${id}/print`,
    token,
  )
}

export type ReminderRow = { idempotency_key: string; template_id: string; channel: string; person_id: string | null }

/** The reminder deliveries of a document (every channel), keyed by the reminder's idempotency key. */
export async function reminderRows(documentId: string): Promise<ReminderRow[]> {
  return withClient(async (client) => {
    const { rows } = await client.query<ReminderRow>(
      `select d.idempotency_key, d.template_id, r.channel, r.person_id
         from foundation_dispatches d join foundation_deliveries r on r.dispatch_id = d.id
        where d.source_module = 'club_documents' and d.idempotency_key like $1
        order by d.idempotency_key, r.channel`,
      [`club_documents:remind:${documentId}:%`],
    )
    return rows
  })
}

/** The people reminded about a document (the recipients named in the keys). */
export async function remindedPeople(documentId: string): Promise<string[]> {
  const rows = await reminderRows(documentId)
  return [...new Set(rows.map((row) => row.idempotency_key.split(':')[3]))].sort()
}

/** The confirmation rows of a document straight from the table (ids, roles and channels only). */
export async function confirmationRows(documentId: string) {
  return withClient(async (client) => {
    const { rows } = await client.query<{
      id: string
      version_number: number
      subject_person_id: string
      by_person_id: string | null
      by_role: string | null
      channel: string
      body_sha256: string
    }>(
      `select id, version_number, subject_person_id, by_person_id, by_role, channel, body_sha256
         from club_documents_confirmations where document_id = $1 order by recorded_at, id`,
      [documentId],
    )
    return rows
  })
}

// Phase 2 (#1698): staff reads and writes.

export type StaffDocument = { id: string; title: string; currentVersion: { id: string; number: number } }

export function staffDocuments(request: APIRequestContext, token: string) {
  return call<{ items: StaffDocument[] }>(request, 'GET', '/api/club_documents/staff/documents', token)
}

export type GroupStatusRow = StatusRow & {
  displayName: string | null
  confirmers: Array<{ personId: string; displayName: string | null; role: string }> | null
}
export type GroupStatusDocument = {
  id: string
  title: string
  asking: boolean
  currentVersion: { id: string; number: number } | null
  counts: { inScope: number; confirmed: number; missing: number; no_confirmer: number }
  reminder: { recipients: number; available: boolean; nextAllowedOn: string | null } | null
  rows: GroupStatusRow[]
}
export type GroupStatusBody = {
  code?: string
  canRemind: boolean
  group: { id: string; name: string }
  items: GroupStatusDocument[]
}

export function groupStatus(request: APIRequestContext, token: string, groupId: string) {
  return call<GroupStatusBody>(request, 'GET', `/api/club_documents/groups/${groupId}/status`, token)
}

export function remind(
  request: APIRequestContext,
  token: string,
  documentId: string,
  data: Record<string, unknown> = {},
) {
  return call<{ code?: string; recipients?: number; nextAllowedAt?: string | null; nextAllowedOn?: string | null }>(
    request,
    'POST',
    `/api/club_documents/documents/${documentId}/reminders`,
    token,
    { data },
  )
}

export function recordPaper(
  request: APIRequestContext,
  token: string,
  documentId: string,
  data: {
    versionId: string
    subjectPersonIds: string[]
    confirmedOn: string
    byPersonId?: string | null
    note?: string | null
  },
) {
  return call<ConfirmBody & { field?: string }>(
    request,
    'POST',
    `/api/club_documents/documents/${documentId}/confirmations`,
    token,
    { data: { channel: 'paper', ...data } },
  )
}

export function copyDocument(
  request: APIRequestContext,
  token: string,
  documentId: string,
  data: Record<string, unknown> = {},
) {
  return call<DocBody>(request, 'POST', `/api/club_documents/documents/${documentId}/copy`, token, { data })
}

/**
 * Moves every reminder key of a document `days` back in time, as if the reminders had been sent then (the 3-day window
 * of "Remind" reads the club date in the key; the test cannot move the server's clock).
 */
export async function ageReminders(documentId: string, days: number): Promise<number> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ id: string; idempotency_key: string }>(
      `select id, idempotency_key from foundation_dispatches where idempotency_key like $1`,
      [`club_documents:remind:${documentId}:%`],
    )
    for (const row of rows) {
      const parts = row.idempotency_key.split(':')
      const date = new Date(`${parts[parts.length - 1]}T12:00:00Z`)
      date.setUTCDate(date.getUTCDate() - days)
      parts[parts.length - 1] = date.toISOString().slice(0, 10)
      await client.query(`update foundation_dispatches set idempotency_key = $1 where id = $2`, [
        parts.join(':'),
        row.id,
      ])
    }
    return rows.length
  })
}

/** The paper rows of a document straight from the table, with the stored (encrypted) note. */
export async function paperRows(documentId: string) {
  return withClient(async (client) => {
    const { rows } = await client.query<{
      subject_person_id: string
      by_person_id: string | null
      recorded_by_person_id: string
      by_role: string | null
      confirmed_at: Date
      note: string | null
    }>(
      `select subject_person_id, by_person_id, recorded_by_person_id, by_role, confirmed_at, note
         from club_documents_confirmations where document_id = $1 and channel = 'paper' order by recorded_at, id`,
      [documentId],
    )
    return rows
  })
}

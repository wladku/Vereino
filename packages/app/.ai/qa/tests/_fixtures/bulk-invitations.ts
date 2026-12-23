// Bulk family invitation (family invitations after the import spec phase 1, TEST-FI01…TEST-FI04; #1846): the KS Victoria
// fixture of TEST-FI01 — one section, two groups, six children — and the preview and send calls; phase 2 (TEST-FI05,
// TEST-FI06, TEST-FI08; #1847) adds the joined counter and the coach and coordinator of that section.
import { expect, type APIRequestContext } from '@playwright/test'
import { addDays } from './activities'
import { birthDateTurning, calendarDate, call, createPerson, type Club } from './club'
import { create as createStructure } from './club-structure'
import { addMembership, createGroup, signedInStaff } from './groups'
import { memberAccount } from './attendance'
import { uniqueAddress } from './messaging'
import { updateClubSettings } from './members'
import { createGuardianship } from './people'

export type BulkItem = { personId: string; displayName: string; children: { firstName: string; groupName: string }[] }
export type BulkPreview = {
  selection?: 'club' | 'section' | 'group'
  counts?: Record<
    'toInvite' | 'invited' | 'joined' | 'blocked' | 'noEmail' | 'noBirthDate' | 'belowAge' | 'sharedEmail',
    number
  >
  items?: Record<'toInvite' | 'invited' | 'joined' | 'noEmail' | 'noBirthDate' | 'belowAge' | 'sharedEmail', BulkItem[]>
  /** Guardians IL-D03 leaves to the administrator, without an account yet (#1902). */
  heldForAdministrator?: number
  /** The invitation e-mail preview (#1899); `from` is the club's sender address, the only `@` of the answer. */
  email?: Record<string, string | null>
  code?: string
}
export type BulkSend = {
  invited?: number
  failed?: { personId: string; code: string }[]
  skipped?: { personId: string; category: string }[]
  code?: string
  error?: string
}

/** `GET /api/people/invitations/bulk` as the token's user. */
export function previewBulk(request: APIRequestContext, token: string, query = '') {
  return call<BulkPreview>(request, 'GET', `/api/people/invitations/bulk${query ? `?${query}` : ''}`, token)
}

/** `POST /api/people/invitations/bulk` as the token's user. */
export function sendBulk(
  request: APIRequestContext,
  token: string,
  body: { personIds: string[]; groupId?: string; sectionId?: string },
) {
  return call<BulkSend>(request, 'POST', '/api/people/invitations/bulk', token, { data: body })
}

type Guardian = { personId: string; firstName: string; lastName: string; email: string | null }

export type BulkFamilies = {
  section: string
  orliki: string
  zaki: string
  /** The two guardians with their own e-mail and the first of the shared address: the "will be invited" ones. */
  toInvite: Guardian[]
  noEmail: Guardian
  noBirthDate: Guardian
  /** The second guardian of the shared address, who sorts after the first. */
  sharedEmail: Guardian
  joined: Guardian & { userId: string; token: string }
  /** Every e-mail of a guardian, for the "no contact data" check. */
  emails: string[]
}

/**
 * KS Victoria after an import (TEST-FI01): section "Piłka nożna", groups "Orliki" (Ala, Bartek, Celina) and "Żaki"
 * (Darek, Ela, Franek). Guardians: Anna and Bogdan with their own e-mail (wards Ala, Bartek), Cezary without e-mail
 * (Celina), Dorota without a birth date (Darek), Ewa and Zenon sharing one address (Ela, Franek), Jan already active
 * (second guardian of Ala).
 */
export async function bulkFamilies(request: APIRequestContext, club: Club, label: string): Promise<BulkFamilies> {
  const admin = club.adminToken
  const settings = await updateClubSettings(request, admin, { ownAccountMinAge: 13 })
  expect(settings.status, JSON.stringify(settings.body)).toBe(200)
  const section = await createStructure(request, admin, 'sections', { name: 'Piłka nożna' })
  const orliki = await createGroup(request, admin, { sectionId: section, name: 'Orliki', kind: 'team' })
  const zaki = await createGroup(request, admin, { sectionId: section, name: 'Żaki', kind: 'team' })
  const since = addDays(calendarDate(), -30)

  const child = async (firstName: string, groupId: string) => {
    const personId = await createPerson(request, admin, {
      firstName,
      lastName: 'Victoria',
      birthDate: birthDateTurning(9),
    })
    await addMembership(request, admin, { groupId, personId, role: 'participant', validFrom: since })
    return personId
  }
  const ala = await child('Ala', orliki)
  const bartek = await child('Bartek', orliki)
  const celina = await child('Celina', orliki)
  const darek = await child('Darek', zaki)
  const ela = await child('Ela', zaki)
  const franek = await child('Franek', zaki)

  const guardian = async (
    firstName: string,
    lastName: string,
    wardId: string,
    options: { email: string | null; birthDate?: string | null },
  ): Promise<Guardian> => {
    const personId = await createPerson(request, admin, {
      firstName,
      lastName,
      ...(options.birthDate === null ? {} : { birthDate: options.birthDate ?? birthDateTurning(38) }),
      ...(options.email ? { email: options.email } : {}),
    })
    await createGuardianship(request, admin, {
      guardianPersonId: personId,
      wardPersonId: wardId,
      isPrimaryPayer: false,
      consents: { regulations: true },
      validFrom: since,
    })
    return { personId, firstName, lastName, email: options.email }
  }
  const shared = uniqueAddress(`${label}-family`)
  const anna = await guardian('Anna', 'Adamska', ala, { email: uniqueAddress(`${label}-anna`) })
  const bogdan = await guardian('Bogdan', 'Bielski', bartek, { email: uniqueAddress(`${label}-bogdan`) })
  const cezary = await guardian('Cezary', 'Cichy', celina, { email: null })
  const dorota = await guardian('Dorota', 'Dudek', darek, { email: uniqueAddress(`${label}-dorota`), birthDate: null })
  const ewa = await guardian('Ewa', 'Ewska', ela, { email: shared })
  const zenon = await guardian('Zenon', 'Zielny', franek, { email: shared })
  const jan = await guardian('Jan', 'Adamski', ala, { email: null })
  const joined = await memberAccount(request, club, jan.personId, `${label}-jan`)
  return {
    section,
    orliki,
    zaki,
    toInvite: [anna, bogdan, ewa],
    noEmail: cezary,
    noBirthDate: dorota,
    sharedEmail: zenon,
    joined: { ...jan, email: joined.email, userId: joined.userId, token: joined.token },
    emails: [anna, bogdan, dorota, ewa].map((row) => String(row.email)).concat(joined.email),
  }
}

/** The person ids of a category, sorted, for an order-free comparison. */
export function idsOf(items: readonly BulkItem[] | undefined): string[] {
  return (items ?? []).map((item) => item.personId).sort()
}

export type SummaryRow = {
  groupId: string
  groupName: string
  sectionId: string
  sectionName: string | null
  families: number
  joined: number
  invited: number
  notInvited: number
  noEmail: number
}

/** `GET /api/people/invitations/summary` as the token's user (#1847). */
export function familiesSummary(request: APIRequestContext, token: string, query = '') {
  return call<{ items?: SummaryRow[]; total?: number; page?: number; totalPages?: number; code?: string }>(
    request,
    'GET',
    `/api/people/invitations/summary${query ? `?${query}` : ''}`,
    token,
  )
}

export type SignedInStaff = { personId: string; userId: string; email: string; token: string }

/** The coach of Orliki and the coordinator of the section of `bulkFamilies`, signed in (#1847). */
export async function bulkStaff(
  request: APIRequestContext,
  club: Club,
  families: Pick<BulkFamilies, 'section' | 'orliki'>,
): Promise<{ coach: SignedInStaff; coordinator: SignedInStaff }> {
  const coach = await signedInStaff(request, club, { firstName: 'Tomasz', lastName: 'Trener', role: 'coach' })
  await addMembership(request, club.adminToken, {
    groupId: families.orliki,
    personId: coach.personId,
    role: 'coach',
    validFrom: addDays(calendarDate(), -30),
  })
  const coordinator = await signedInStaff(request, club, {
    firstName: 'Agnieszka',
    lastName: 'Koordynator',
    role: 'coordinator',
    sectionId: families.section,
  })
  return { coach, coordinator }
}

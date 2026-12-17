// Helpers of the section vocabulary tests (section vocabulary spec phase 1, TEST-SV03…SV05; #1680): the vocabulary map
// and a club with a football and a swimming section, a hidden third section, a coach in both and a swimming participant.
import { expect, type APIRequestContext } from '@playwright/test'
import { familyFor, memberAccount, type Family, type Member } from './attendance'
import { birthDateTurning, calendarDate, call, createPerson, type Club } from './club'
import { createSection, updateSection } from './disciplines'
import { addMembership } from './groups'

export type VocabularyId = 'sport' | 'instruction' | 'classes'

export type VocabularyMap = {
  club: VocabularyId
  sections: { sectionId: string; vocabulary: VocabularyId }[]
  person: { coach: VocabularyId; participant: VocabularyId }
}

export const VOCABULARY_ROUTE = '/api/club_core/vocabulary'

/** `GET /api/club_core/vocabulary` as `token`. */
export async function readVocabulary(request: APIRequestContext, token: string) {
  return call<VocabularyMap & { error?: string }>(request, 'GET', VOCABULARY_ROUTE, token)
}

/** The map of `token`, 200 expected. */
export async function vocabularyOf(request: APIRequestContext, token: string): Promise<VocabularyMap> {
  const result = await readVocabulary(request, token)
  expect(result.status, `GET /api/club_core/vocabulary ${JSON.stringify(result.body)}`).toBe(200)
  return result.body as VocabularyMap
}

export type MixedClub = Family & { robotics: string; swimmer: Member }

/**
 * The TEST-008 family with the pool section switched to swimming, a hidden "other" section without groups, the pool
 * instructor coaching Żaki (football) too, and an adult swimmer who belongs to the pool group only.
 */
export async function mixedClub(request: APIRequestContext, club: Club): Promise<MixedClub> {
  const family = await familyFor(request, club)
  const admin = club.adminToken
  const swimming = await updateSection(request, admin, { id: family.pool, discipline: 'swimming' })
  expect(swimming.status, `PUT /api/club_core/sections ${JSON.stringify(swimming.body)}`).toBe(200)
  const robotics = await createSection(request, admin, { name: 'Robotyka', discipline: 'other' })
  const since = calendarDate(-30)
  await addMembership(request, admin, {
    groupId: family.zaki,
    personId: family.instructor.personId,
    role: 'coach',
    validFrom: since,
  })
  const swimmerId = await createPerson(request, admin, {
    firstName: 'Ola',
    lastName: 'Pływak',
    birthDate: birthDateTurning(20),
  })
  await addMembership(request, admin, {
    groupId: family.poolGroup,
    personId: swimmerId,
    role: 'participant',
    validFrom: since,
  })
  const swimmer = await memberAccount(request, club, swimmerId, 'ola')
  return { ...family, robotics, swimmer }
}

// Helpers of the any-discipline tests (any-discipline spec phases 1 and 2, TEST-AD01…AD07; #1501, #1502): sections with
// a discipline, the age categories and levels of a discipline and the group options of a section.
import { expect, type APIRequestContext } from '@playwright/test'
import { OPTIMISTIC_LOCK_HEADER, call } from './club'

export type SectionWithDiscipline = {
  id: string
  name: string | null
  discipline?: string
  /** The section's words override (section vocabulary spec REQ-SV11, #1740); null = the discipline default. */
  vocabulary?: string | null
  updatedAt: string | null
}

export type AgeCategoryRow = {
  entryId: string
  value: string
  label: string
  uFrom: number | null
  uTo: number | null
  updatedAt: string | null
}

export type AgeCategoryList = { items: AgeCategoryRow[]; disciplines?: string[]; referenceYear: number }

export type SectionAgeCategoryOptions = {
  items: { id: string; value: string; label: string }[]
  discipline: string
  groupKinds: string[]
}

/** `POST /api/club_core/sections` → the new id (201 expected). */
export async function createSection(
  request: APIRequestContext,
  token: string,
  data: { name: string; discipline?: string },
): Promise<string> {
  const result = await call<{ id?: string }>(request, 'POST', '/api/club_core/sections', token, { data })
  expect(result.status, `POST /api/club_core/sections ${JSON.stringify(result.body)}`).toBe(201)
  return String(result.body?.id)
}

export async function getSection(
  request: APIRequestContext,
  token: string,
  id: string,
): Promise<SectionWithDiscipline | undefined> {
  const result = await call<{ items?: SectionWithDiscipline[] }>(
    request,
    'GET',
    `/api/club_core/sections?ids=${id}&pageSize=1`,
    token,
  )
  expect(result.status).toBe(200)
  return result.body?.items?.find((item) => item.id === id)
}

/** `PUT /api/club_core/sections` with the section's current lock token. */
export async function updateSection(
  request: APIRequestContext,
  token: string,
  data: Record<string, unknown> & { id: string },
) {
  const current = await getSection(request, token, data.id)
  return call<{ code?: string; error?: string; details?: { groups?: number }; fieldErrors?: Record<string, string> }>(
    request,
    'PUT',
    '/api/club_core/sections',
    token,
    { data, headers: current?.updatedAt ? { [OPTIMISTIC_LOCK_HEADER]: current.updatedAt } : {} },
  )
}

/** `GET /api/groups/age-categories[?discipline=]`. */
export async function ageCategories(request: APIRequestContext, token: string, discipline?: string) {
  const query = discipline ? `?discipline=${encodeURIComponent(discipline)}` : ''
  return call<AgeCategoryList & { code?: string }>(request, 'GET', `/api/groups/age-categories${query}`, token)
}

/** `GET /api/groups/options/age-categories[?sectionId=]`. */
export async function sectionAgeCategoryOptions(request: APIRequestContext, token: string, sectionId?: string) {
  const query = sectionId ? `?sectionId=${sectionId}` : ''
  return call<SectionAgeCategoryOptions>(request, 'GET', `/api/groups/options/age-categories${query}`, token)
}

export type LevelOptions = {
  items: { value: string; label: string; discipline: string }[]
  discipline: string | null
  hasLevels: boolean
}

/** `GET /api/groups/options/levels[?sectionId=|?discipline=]` (#1502). */
export async function levelOptions(
  request: APIRequestContext,
  token: string,
  query: { sectionId?: string; discipline?: string } = {},
) {
  const params = new URLSearchParams(query).toString()
  return call<LevelOptions & { code?: string }>(
    request,
    'GET',
    `/api/groups/options/levels${params ? `?${params}` : ''}`,
    token,
  )
}

/** The id of the level `label` among a section's level options (the test fails without it). */
export async function levelId(request: APIRequestContext, token: string, sectionId: string, label: string) {
  const options = await levelOptions(request, token, { sectionId })
  expect(options.status, JSON.stringify(options.body)).toBe(200)
  const id = options.body?.items.find((item) => item.label === label)?.value
  expect(id, `level ${label}`).toBeTruthy()
  return String(id)
}

/** The id of the club's dictionary `key` (`GET /api/dictionaries`, the club administrator). */
export async function dictionaryId(request: APIRequestContext, token: string, key: string): Promise<string> {
  const result = await call<{ items?: { id: string; key: string }[] }>(request, 'GET', '/api/dictionaries', token)
  expect(result.status).toBe(200)
  const id = result.body?.items?.find((item) => item.key === key)?.id
  expect(id, `dictionary ${key}`).toBeTruthy()
  return String(id)
}

/** The ids of the club's dictionaries by key (`GET /api/dictionaries`, the club administrator). */
export async function dictionaryKeys(request: APIRequestContext, token: string): Promise<string[]> {
  const result = await call<{ items?: { key: string }[] }>(request, 'GET', '/api/dictionaries', token)
  expect(result.status).toBe(200)
  return (result.body?.items ?? []).map((item) => item.key).sort()
}

/** The labels of the PZPN categories every club starts with (football, unchanged; REQ-AD03). */
export const PZPN_LABELS = [
  'Kids (U4–U5)',
  'Skrzat (U6–U7)',
  'Żak (U8–U9)',
  'Orlik (U10–U11)',
  'Młodzik (U12–U13)',
  'Trampkarz (U14–U15)',
  'Junior młodszy (U16–U17)',
  'Junior starszy (U18–U19)',
  'Senior',
]

/** The labels of the swimming template (`@vereino/core` `disciplines.ts`). */
export const SWIMMING_LABELS = [
  'Dzieci do 8 lat',
  'Dzieci 9–10',
  'Młodzicy 11–12',
  'Juniorzy młodsi 13–14',
  'Juniorzy 15–18',
  'Dorośli',
]

/** The levels of the swimming template (`@vereino/core` `disciplines.ts`; #1502). */
export const SWIMMING_LEVELS = [
  'Oswajanie z wodą',
  'Początkujący',
  'Średniozaawansowany',
  'Zaawansowany',
  'Grupa sportowa',
]

/** The levels of the "other" template (Q-AD04). */
export const OTHER_LEVELS = ['Początkujący', 'Średniozaawansowany', 'Zaawansowany']

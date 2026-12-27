// The HTTP side of the `training` member pages (training outlines spec M-O5, M-O6, M-O7; #683): the member profile
// (`GET /api/people/me`, the same query key as `people`'s pages), the outline list and one outline, and the writes —
// create, update (with the lock token), delete, attach, ensure-copy and the images. Authorization stays on the routes
// and commands.
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { apiCall, apiCallOrThrow, withScopedApiRequestHeaders } from '@open-mercato/ui/backend/utils/apiCall'
import { buildOptimisticLockHeader } from '@open-mercato/ui/backend/utils/optimisticLock'
import type { OutlineFileView } from '../../lib/files'
import type { OutlineLanguage, OutlinePart, OutlineParts } from '../../lib/outline'
import type { OutlineReviewStatus } from '../../lib/review'

export const OUTLINES_HREF = '/club/training/outlines'

export function outlineHref(id: string): string {
  return `${OUTLINES_HREF}/${encodeURIComponent(id)}`
}

export function outlinePrintHref(id: string): string {
  return `${outlineHref(id)}/print`
}

/** The editor of a new outline, optionally written straight for a session or as a series outline. */
export function newOutlineHref(target?: { occurrenceId?: string; activityId?: string }): string {
  const params = new URLSearchParams()
  if (target?.occurrenceId) params.set('occurrenceId', target.occurrenceId)
  if (target?.activityId) params.set('activityId', target.activityId)
  const query = params.toString()
  return `${OUTLINES_HREF}/new${query ? `?${query}` : ''}`
}

export function sessionHref(occurrenceId: string): string {
  return `/club/occurrences/${encodeURIComponent(occurrenceId)}?as=coach`
}

export type ClubProfile = {
  person: { id: string; firstName: string; lastName: string }
  wards: { personId: string; firstName: string; lastName: string }[]
  contexts: string[]
  locale: string
  club: {
    shortName: string | null
    /** The club's full name: the member header shows it when there is no short name (#1152). */
    name?: string | null
    defaultLocale: string
    timezone: string
    logoUrl: string | null
    accent: { color: string; foreground: '#000000' | '#ffffff' } | null
  }
  paymentsVisible: boolean
  /** The club has volunteer duties on: the member bar lists Duties behind More only then (#1181). */
  dutiesEnabled?: boolean
  isParticipant?: boolean
}

export type ClubProfileLoad = { status: 'ok'; profile: ClubProfile } | { status: 'not_linked' }

/** The query key of `people`'s member pages: the same entry, the same `{ status, profile }` shape. */
export const MEMBER_PROFILE_QUERY_KEY = ['people-me'] as const

export function useClubProfile() {
  return useQuery({
    queryKey: MEMBER_PROFILE_QUERY_KEY,
    queryFn: async (): Promise<ClubProfileLoad> => {
      const call = await apiCall<ClubProfile>('/api/people/me')
      if (call.status === 404) return { status: 'not_linked' }
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return { status: 'ok', profile: call.result }
    },
  })
}

// --- Outlines ---

export type OutlineListItem = {
  id: string
  topic: string
  ageCategory: string
  language: OutlineLanguage
  durationMinutes: number
  authorPersonId: string | null
  authorName: string | null
  groupId: string | null
  groupName: string | null
  activityId: string | null
  occurrenceId: string | null
  sessionDate: string | null
  sourceOutlineId: string | null
  /** How many files the outline carries (#1732). */
  fileCount?: number
  /** The coordinator's review, informational only (#2028). */
  reviewStatus?: OutlineReviewStatus
  createdAt: string | null
  updatedAt: string | null
}

export type OutlineListView = 'all' | 'mine' | 'sessions' | 'series' | 'review'

export type OutlineListFilters = {
  view: OutlineListView
  search: string
  ageCategory: string
  /** Only outlines with at least one exercise in this part (M-O5's part filter; #847). */
  part?: OutlinePart | ''
  /** Only outlines of this review status (#2028); the order is unchanged. */
  reviewStatus?: OutlineReviewStatus | ''
}

export const OUTLINES_QUERY_KEY = 'training-outlines'
export const OUTLINE_QUERY_KEY = 'training-outline'

/** Views that hold session outlines list by session date, the next session first; the others by last change (#1270). */
export function outlinesSortField(view: OutlineListView | undefined): 'sessionDate' | 'updatedAt' {
  return view === 'sessions' || view === 'all' || view === undefined ? 'sessionDate' : 'updatedAt'
}

export function outlinesUrl(
  filters: Partial<OutlineListFilters> & { occurrenceId?: string; pageSize?: number; page?: number },
): string {
  // The review list shows the longest-waiting outline first (#2028).
  const review = filters.view === 'review'
  const params = new URLSearchParams({
    sortField: review ? 'updatedAt' : outlinesSortField(filters.view),
    sortDir: review ? 'asc' : 'desc',
    pageSize: String(filters.pageSize ?? 50),
  })
  if (filters.page && filters.page > 1) params.set('page', String(filters.page))
  if (filters.view && filters.view !== 'all') params.set('view', filters.view)
  if (filters.search) params.set('search', filters.search)
  if (filters.ageCategory) params.set('ageCategory', filters.ageCategory)
  if (filters.part) params.set('part', filters.part)
  if (filters.reviewStatus) params.set('reviewStatus', filters.reviewStatus)
  if (filters.occurrenceId) params.set('occurrenceId', filters.occurrenceId)
  return `/api/training/outlines?${params.toString()}`
}

type OutlinePage = { items: OutlineListItem[]; total: number; page: number; totalPages: number }

async function fetchOutlinePage(filters: Partial<OutlineListFilters> & { page?: number }): Promise<OutlinePage> {
  const call = await apiCall<{ items?: OutlineListItem[]; total?: number; page?: number; totalPages?: number }>(
    outlinesUrl(filters),
  )
  if (!call.ok || !call.result) throw new Error(String(call.status))
  return {
    items: call.result.items ?? [],
    total: call.result.total ?? 0,
    page: call.result.page ?? filters.page ?? 1,
    totalPages: call.result.totalPages ?? 1,
  }
}

export function useOutlines(filters: OutlineListFilters) {
  return useQuery({
    queryKey: [OUTLINES_QUERY_KEY, filters],
    queryFn: async (): Promise<{ items: OutlineListItem[]; total: number }> => {
      const { items, total } = await fetchOutlinePage(filters)
      return { items, total }
    },
  })
}

/** The outline list page by page: "Show more" loads the next page while one is left (#1270). */
export function useOutlinePages(filters: OutlineListFilters) {
  return useInfiniteQuery({
    queryKey: [OUTLINES_QUERY_KEY, 'pages', filters],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => fetchOutlinePage({ ...filters, page: pageParam }),
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
  })
}

/**
 * The labels of the club's age category dictionary (`GET /api/groups/options/age-categories`, `groups.view`): the
 * editor's suggestions and the age category select of the outline list and the library (#1693). Empty when the club
 * has no categories or the read is refused (`apiCall` raises no toast), so the callers fall back to free text.
 */
export function useAgeCategories() {
  return useQuery({
    queryKey: ['training-age-categories'],
    queryFn: async (): Promise<string[]> => {
      const call = await apiCall<{ items?: { label: string }[] }>('/api/groups/options/age-categories')
      return call.ok ? (call.result?.items ?? []).map((item) => item.label) : []
    },
  })
}

export type OutlineSession = {
  id: string
  activityId: string
  activityName: string | null
  type: string
  status: string
  occurrenceDate: string
  startAt: string
  endAt: string
  placeLabel: string | null
  coachName: string | null
}

export type Outline = {
  id: string
  authorPersonId: string
  authorName: string | null
  sectionId: string | null
  groupId: string | null
  groupName: string | null
  activityId: string | null
  occurrenceId: string | null
  sourceOutlineId: string | null
  language: OutlineLanguage
  topic: string
  goal: string
  specificGoals: string
  ageCategory: string
  durationMinutes: number
  playersCount: number | null
  equipment: string
  parts: OutlineParts
  /** The PDFs and photos of the whole outline (#1732). */
  files: OutlineFileView[]
  minutes: Record<OutlinePart, number> & { total: number }
  session: OutlineSession | null
  locked: boolean
  fileName: string
  clubName: string | null
  /** The library entry the outline is shared as (#685), or null. */
  publication: { entryId: string; visibility: 'clubs' | 'public' } | null
  /** The first author of an outline copied from the library. */
  origin: { entryId: string | null; clubName: string; authorName: string | null } | null
  library: { enabled: boolean; maxVisibility: 'club' | 'clubs' | 'public'; termsAccepted: boolean }
  /** The coordinator's review (#2028): the status and the last review, kept as history after an edit. */
  review: { status: OutlineReviewStatus; note: string | null; reviewedAt: string | null; reviewerName: string | null }
  createdAt: string
  updatedAt: string
}

export type OutlineLoad = { status: 'ok'; outline: Outline } | { status: 'not_found' } | { status: 'forbidden' }

export async function fetchOutline(id: string): Promise<OutlineLoad> {
  const call = await apiCall<Outline>(`/api/training/outlines/${encodeURIComponent(id)}`)
  if (call.status === 404) return { status: 'not_found' }
  if (call.status === 403) return { status: 'forbidden' }
  if (!call.ok || !call.result) throw new Error(String(call.status))
  return { status: 'ok', outline: call.result }
}

export function useOutline(id: string | null) {
  return useQuery({
    queryKey: [OUTLINE_QUERY_KEY, id],
    enabled: Boolean(id),
    queryFn: () => fetchOutline(id as string),
  })
}

/** The content a form edits and the create and update routes take. */
export type OutlineInput = {
  language: OutlineLanguage
  topic: string
  goal: string
  specificGoals: string
  ageCategory: string
  durationMinutes: number
  playersCount: number | null
  equipment: string
  parts: OutlineParts
}

export async function createOutline(
  input: OutlineInput & { occurrenceId?: string; activityId?: string; groupId?: string },
  errorMessage: string,
): Promise<{ id: string; updatedAt: string }> {
  const call = await apiCallOrThrow<{ id: string; updatedAt: string }>(
    '/api/training/outlines',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) },
    { errorMessage },
  )
  if (!call.result) throw new Error(errorMessage)
  return call.result
}

export async function updateOutline(
  id: string,
  input: OutlineInput,
  lockToken: string,
  errorMessage: string,
): Promise<{ updatedAt: string }> {
  const call = await withScopedApiRequestHeaders(buildOptimisticLockHeader(lockToken), () =>
    apiCallOrThrow<{ updatedAt: string }>(
      '/api/training/outlines',
      { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, ...input }) },
      { errorMessage },
    ),
  )
  if (!call.result) throw new Error(errorMessage)
  return call.result
}

export async function deleteOutline(id: string, lockToken: string, errorMessage: string): Promise<void> {
  await withScopedApiRequestHeaders(buildOptimisticLockHeader(lockToken), () =>
    apiCallOrThrow(`/api/training/outlines?id=${encodeURIComponent(id)}`, { method: 'DELETE' }, { errorMessage }),
  )
}

export async function attachOutline(
  id: string,
  target: { occurrenceId: string } | { activityId: string },
  errorMessage: string,
): Promise<{ id: string }> {
  const call = await apiCallOrThrow<{ id: string }>(
    `/api/training/outlines/${encodeURIComponent(id)}/attach`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(target) },
    { errorMessage },
  )
  if (!call.result) throw new Error(errorMessage)
  return call.result
}

export async function ensureCopy(occurrenceId: string, errorMessage: string): Promise<{ id: string | null }> {
  const call = await apiCallOrThrow<{ id: string | null }>(
    '/api/training/outlines/ensure-copy',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ occurrenceId }) },
    { errorMessage },
  )
  return { id: call.result?.id ?? null }
}

export async function uploadImage(
  id: string,
  target: { part: OutlinePart; index: number; file: File },
  lockToken: string,
  errorMessage: string,
): Promise<{ attachmentId: string; ownerOutlineId: string; updatedAt: string }> {
  const form = new FormData()
  form.set('file', target.file)
  form.set('part', target.part)
  form.set('index', String(target.index))
  const call = await withScopedApiRequestHeaders(buildOptimisticLockHeader(lockToken), () =>
    apiCallOrThrow<{ attachmentId: string; ownerOutlineId: string; updatedAt: string }>(
      `/api/training/outlines/${encodeURIComponent(id)}/images`,
      { method: 'POST', body: form },
      { errorMessage },
    ),
  )
  if (!call.result) throw new Error(errorMessage)
  return call.result
}

export async function removeImage(
  id: string,
  attachmentId: string,
  lockToken: string,
  errorMessage: string,
): Promise<{ updatedAt: string }> {
  const call = await withScopedApiRequestHeaders(buildOptimisticLockHeader(lockToken), () =>
    apiCallOrThrow<{ updatedAt: string }>(
      `/api/training/outlines/${encodeURIComponent(id)}/images/${encodeURIComponent(attachmentId)}`,
      { method: 'DELETE' },
      { errorMessage },
    ),
  )
  if (!call.result) throw new Error(errorMessage)
  return call.result
}

/** Attaches a PDF or a photo to the outline (#1732); the upload changes the outline's version. */
export async function uploadOutlineFile(
  id: string,
  file: File,
  lockToken: string,
  errorMessage: string,
): Promise<{ file: OutlineFileView; updatedAt: string }> {
  const form = new FormData()
  form.set('file', file)
  const call = await withScopedApiRequestHeaders(buildOptimisticLockHeader(lockToken), () =>
    apiCallOrThrow<{ file: OutlineFileView; updatedAt: string }>(
      `/api/training/outlines/${encodeURIComponent(id)}/files`,
      { method: 'POST', body: form },
      { errorMessage },
    ),
  )
  if (!call.result) throw new Error(errorMessage)
  return call.result
}

/** What "From a file" sends next to the file (#1733); an empty field takes the server's default. */
export type FromFileInput = {
  file: File
  occurrenceId?: string
  activityId?: string
  topic: string
  ageCategory: string
  durationMinutes: string
  language: OutlineLanguage
}

/** Creates a file-only outline holding `file` (DD-OA08, #1733): one request, the outline and its file together. */
export async function createOutlineFromFile(
  input: FromFileInput,
  errorMessage: string,
): Promise<{ id: string; updatedAt: string; copyIds: string[]; file: OutlineFileView }> {
  const form = new FormData()
  form.set('file', input.file)
  if (input.occurrenceId) form.set('occurrenceId', input.occurrenceId)
  if (input.activityId) form.set('activityId', input.activityId)
  form.set('topic', input.topic.trim())
  form.set('ageCategory', input.ageCategory.trim())
  form.set('durationMinutes', input.durationMinutes.trim())
  form.set('language', input.language)
  const call = await apiCallOrThrow<{ id: string; updatedAt: string; copyIds: string[]; file: OutlineFileView }>(
    '/api/training/outlines/from-file',
    { method: 'POST', body: form },
    { errorMessage },
  )
  if (!call.result) throw new Error(errorMessage)
  return call.result
}

export async function removeOutlineFile(
  id: string,
  attachmentId: string,
  lockToken: string,
  errorMessage: string,
): Promise<{ updatedAt: string }> {
  const call = await withScopedApiRequestHeaders(buildOptimisticLockHeader(lockToken), () =>
    apiCallOrThrow<{ updatedAt: string }>(
      `/api/training/outlines/${encodeURIComponent(id)}/files/${encodeURIComponent(attachmentId)}`,
      { method: 'DELETE' },
      { errorMessage },
    ),
  )
  if (!call.result) throw new Error(errorMessage)
  return call.result
}

export function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

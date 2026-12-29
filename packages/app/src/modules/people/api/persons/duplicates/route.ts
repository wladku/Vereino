// `POST /api/people/persons/duplicates` (#2098, gap analysis round 4 P45; the one read route the issue approves): the
// "possible duplicate" warning of a person added by hand — the panel person form and the in-place create of the
// add-guardian flow. It runs the existing `people.duplicateCandidates` matcher (name and birth date; e-mail or phone of
// an adult) in the session's club and returns only the persons the caller may already read (the record scope of the
// person list), by name, birth date and the reasons; never an e-mail, phone or PESEL. A warning, never a block: the
// create command does not call it. Read only; POST so the names and contact data stay out of the URL and access logs.
import type { EntityManager } from '@mikro-orm/postgresql'
import { z } from 'zod'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { findActingRole } from '@vereino/core'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import { Person } from '../../../data/entities'
import { personDuplicatePreviewSchema } from '../../../data/validators'
import {
  DUPLICATE_PREVIEW_LIMIT,
  groupDuplicateCandidates,
  type DuplicateReason,
} from '../../../lib/duplicate-candidates'
import { PEOPLE_DUPLICATE_CANDIDATES, type DuplicateCandidatesService } from '../../../services/duplicate-candidates'
import { PEOPLE_READ_OPTIONS, PERSON_READ_KINDS, errorSchema } from '../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['people.manage'] },
}

type PreviewItem = {
  id: string
  firstName: string
  lastName: string
  birthDate: string | null
  leftOn: string | null
  reasons: DuplicateReason[]
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx?.auth || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const query = personDuplicatePreviewSchema.parse(await request.json().catch(() => ({})))
    const service = ctx.container.resolve<DuplicateCandidatesService>(PEOPLE_DUPLICATE_CANDIDATES)
    const candidates = await service.candidates(scope, query)
    // Only persons the caller may already read (the person list's record scope); the rest are not even counted.
    const grants = await scopeContract.resolve(ctx)
    const readable = candidates.filter(
      (candidate) =>
        findActingRole(
          grants,
          PERSON_READ_KINDS,
          { id: candidate.personId, ...scope, personId: candidate.personId },
          PEOPLE_READ_OPTIONS,
        ) !== null,
    )
    const persons = groupDuplicateCandidates(readable, DUPLICATE_PREVIEW_LIMIT)
    const items: PreviewItem[] = []
    if (persons.length > 0) {
      const em = ctx.container.resolve<EntityManager>('em').fork()
      const rows = await findWithDecryption(
        em,
        Person,
        { id: { $in: persons.map((person) => person.personId) }, ...scope, deletedAt: null, anonymizedAt: null },
        { fields: ['id', 'firstName', 'lastName', 'birthDate', 'leftOn'] },
        scope,
      )
      const byId = new Map(rows.map((row) => [row.id, row]))
      for (const person of persons) {
        const row = byId.get(person.personId)
        if (!row) continue
        items.push({
          id: row.id,
          firstName: row.firstName,
          lastName: row.lastName,
          birthDate: row.birthDate ?? null,
          leftOn: row.leftOn ?? null,
          reasons: person.reasons,
        })
      }
    }
    return Response.json(
      { items, total: items.length, page: 1, pageSize: DUPLICATE_PREVIEW_LIMIT, totalPages: 1 },
      { headers: { 'cache-control': 'private, no-store' } },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'people.persons.duplicates')
  }
}

const itemSchema = z.object({
  id: z.uuid(),
  firstName: z.string(),
  lastName: z.string(),
  birthDate: z.string().nullable(),
  leftOn: z.string().nullable().describe('The last day in the club of a former member; null while a member'),
  reasons: z
    .array(z.enum(['name_birth_date', 'email', 'phone']))
    .describe('Why the person may be the same: name and birth date, or the e-mail or phone of an adult'),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'People',
  summary: 'Possible duplicates of a person being added',
  methods: {
    POST: {
      summary: 'List the possible duplicates of a person being added by hand',
      description: `The live persons of the session's club that may be the person a form is adding (#2098): the same first and last name and birth date (diacritics and case ignored), or the same e-mail or phone of an adult. Only persons the caller may read are listed, at most ${String(DUPLICATE_PREVIEW_LIMIT)}, with their reasons; no contact data. A warning only: adding the person is never refused for it.`,
      requestBody: { contentType: 'application/json', schema: personDuplicatePreviewSchema },
      responses: [
        {
          status: 200,
          description: 'The possible duplicates',
          schema: z.object({
            items: z.array(itemSchema),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
          }),
        },
      ],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Forbidden', schema: errorSchema },
      ],
    },
  },
}

// `GET /api/groups/options/age-categories` — the age category picker of a group (README B-12, club spec REQ-019, #92;
// any-discipline spec REQ-AD04, #1501): the entries of the club's age category dictionary of the discipline of
// `sectionId`'s section (football without `sectionId`, exactly as before), in the dictionary's sort order, with the
// discipline and the group kinds that may carry a category. Everyone who works with groups reads it through
// `groups.view`, so a coordinator needs no `dictionaries` feature. A section of another club answers 404 (D-034).
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { notFound } from '@open-mercato/shared/lib/crud/errors'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { DISCIPLINE_TEMPLATES, disciplineTemplate, type DisciplineId } from '@vereino/core'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { ageCategoryOptionsQuerySchema } from '../../../data/validators'
import { listAgeCategories } from '../../../services/age-categories'
import { findSections } from '../../../services/directory'
import { errorSchema } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['groups.view'] },
}

const responseSchema = z.object({
  items: z.array(z.object({ id: z.uuid(), value: z.string(), label: z.string() })),
  discipline: z.string().describe('The discipline whose categories these are (`football` without `sectionId`).'),
  groupKinds: z.array(z.string()).describe('The group kinds that may carry a category of this discipline.'),
})

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const query = ageCategoryOptionsQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    let discipline: DisciplineId = 'football'
    if (query.sectionId) {
      const section = (await findSections(ctx.container, scope, [query.sectionId])).get(query.sectionId)
      if (!section) {
        const { translate } = await resolveTranslations()
        throw notFound(translate('foundation.errors.not_found', 'Not found'))
      }
      discipline = disciplineTemplate(section.discipline).id
    }
    return Response.json({
      items: await listAgeCategories(ctx.container, scope, discipline),
      discipline,
      groupKinds: [...DISCIPLINE_TEMPLATES[discipline].categoryGroupKinds],
    })
  } catch (error: unknown) {
    return errorResponse(error, 'groups.options.age_categories')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Groups',
  summary: 'Age category options',
  methods: {
    GET: {
      summary: 'List the age categories a group of the section may carry',
      description:
        'The entries of the club’s age category dictionary of the discipline of `sectionId`’s section (`groups.age_categories` for football, `groups.age_categories.<discipline>` otherwise; football without `sectionId`), in the dictionary’s sort order; empty when the club has no such dictionary or it is inactive. The `id` is what a group’s `ageCategoryEntryId` takes; `groupKinds` are the kinds that may carry one. Errors: 404 an unknown `sectionId`.',
      query: ageCategoryOptionsQuerySchema,
      responses: [{ status: 200, description: 'The age category options', schema: responseSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 404, description: 'Unknown section', schema: errorSchema },
      ],
    },
  },
}

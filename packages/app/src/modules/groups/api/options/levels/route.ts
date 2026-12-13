// `GET /api/groups/options/levels` — the level picker of a group and the level filter of the group list (any-discipline
// spec REQ-AD05, DD-AD05; #1502): the entries of the club's level dictionary of the discipline of `sectionId`'s section
// (or of `discipline`), in the dictionary's sort order; without either, the entries of every discipline's level
// dictionary of the club, disciplines in catalogue order (the list's filter). Every entry names its discipline;
// `hasLevels` says whether the discipline's template has levels at all (football has none). Everyone who works with
// groups reads it through `groups.view`, so a coordinator needs no `dictionaries` feature. A section of another club
// answers 404 (D-034); an unknown discipline 422 `age_category_discipline_unknown`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { notFound } from '@open-mercato/shared/lib/crud/errors'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { DISCIPLINE_TEMPLATES, disciplineTemplate, isDisciplineId, type DisciplineId } from '@vereino/core'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { groupsErrors } from '../../errors'
import { levelOptionsQuerySchema } from '../../../data/validators'
import { listLevels } from '../../../services/levels'
import { findSections } from '../../../services/directory'
import { errorSchema } from '../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['groups.view'] },
}

const responseSchema = z.object({
  items: z.array(
    z.object({
      value: z.uuid().describe('The entry id, what a group’s `levelEntryId` takes.'),
      label: z.string(),
      discipline: z.string().describe('The discipline whose level dictionary holds the entry.'),
    }),
  ),
  discipline: z
    .string()
    .nullable()
    .describe('The discipline of `sectionId`’s section or the `discipline` asked for; null for every discipline.'),
  hasLevels: z
    .boolean()
    .describe('Whether the discipline’s template has levels (football: false); true for every discipline.'),
})

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const query = levelOptionsQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    let discipline: DisciplineId | null = null
    if (query.sectionId) {
      const section = (await findSections(ctx.container, scope, [query.sectionId])).get(query.sectionId)
      if (!section) {
        const { translate } = await resolveTranslations()
        throw notFound(translate('foundation.errors.not_found', 'Not found'))
      }
      discipline = disciplineTemplate(section.discipline).id
    } else if (query.discipline !== undefined) {
      if (!isDisciplineId(query.discipline)) {
        await groupsErrors.throw('age_category_discipline_unknown', { field: 'discipline' })
      }
      discipline = query.discipline as DisciplineId
    }
    const items = await listLevels(ctx.container, scope, discipline ?? undefined)
    return Response.json({
      items: items.map((item) => ({ value: item.id, label: item.label, discipline: item.discipline })),
      discipline,
      hasLevels: discipline ? DISCIPLINE_TEMPLATES[discipline].levels.length > 0 : true,
    })
  } catch (error: unknown) {
    return errorResponse(error, 'groups.options.levels')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Groups',
  summary: 'Level options',
  methods: {
    GET: {
      summary: 'List the levels a group of the section may carry',
      description:
        'The entries of the club’s level dictionary (`groups.levels.<discipline>`) of the discipline of `sectionId`’s section, or of `discipline`, in the dictionary’s sort order; without either, the entries of every discipline’s level dictionary. Empty when the club has no such dictionary, it is inactive, or the discipline has no levels (football). The `value` is what a group’s `levelEntryId` takes. Errors: 404 an unknown `sectionId`, 422 `age_category_discipline_unknown` for a discipline outside the catalogue.',
      query: levelOptionsQuerySchema,
      responses: [{ status: 200, description: 'The level options', schema: responseSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 404, description: 'Unknown section', schema: errorSchema },
        { status: 422, description: 'Unknown discipline', schema: errorSchema },
      ],
    },
  },
}

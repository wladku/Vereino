// `POST /api/activities/fixtures/preview` (fixture import spec phase 1, #1853; REQ-FI01, REQ-FI03, REQ-FI04, REQ-FI06;
// DD-FI05, DD-FI07, DD-FI08): the section coordinator of a team, or the club administrator, uploads the filled fixture
// template (CSV or XLSX, `multipart/form-data`: `groupId`, `file`, optional `ourTeam`, `homePlaceId`, `matchMinutes`)
// and gets every row classified — new, adopted, updated, unchanged, moved, conflict, past, not our team or error with
// its column — before anything is saved. Nothing is written and the file is not stored; the log keeps counts only.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AttachmentService } from '@open-mercato/core/modules/attachments'
import { CrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { z } from 'zod'
import { IMPORT_MAX_FILE_BYTES, readImportFile } from '@vereino/core'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { fixturePreviewFormSchema } from '../../../data/validators'
import { previewFixtures } from '../../../services/fixture-import'
import { activitiesErrors } from '../../errors'
import { errorSchema } from '../../shared'
import { authorizedTeam, fixturePreviewResponseSchema } from '../shared'

const logger = createLogger('activities').child({ component: 'fixture-preview' })

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['activities.manage'] },
}

/** A text field of the form; an empty one counts as not given. */
function field(form: FormData, name: string): string | undefined {
  const value = form.get(name)
  return typeof value === 'string' && value.trim() !== '' ? value : undefined
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    if (!ctx.container.hasRegistration('attachmentService')) {
      throw new CrudHttpError(503, { error: 'Attachment service is unavailable' })
    }
    const service = ctx.container.resolve<AttachmentService>('attachmentService')
    if (!service.readUploadForm) throw new CrudHttpError(503, { error: 'Attachment service is unavailable' })
    const form = await service.readUploadForm(request)
    const input = fixturePreviewFormSchema.parse({
      groupId: field(form, 'groupId'),
      ourTeam: field(form, 'ourTeam'),
      homePlaceId: field(form, 'homePlaceId'),
      matchMinutes: field(form, 'matchMinutes'),
    })
    const em = ctx.container.resolve<EntityManager>('em').fork()
    const group = await authorizedTeam(ctx, em, scope, input.groupId)
    const file = form.get('file')
    if (!file || typeof file === 'string') {
      return activitiesErrors.throw('fixture_format_invalid', { problem: 'file_missing', field: 'file' })
    }
    if (file.size > IMPORT_MAX_FILE_BYTES) return activitiesErrors.throw('fixture_too_large', { field: 'file' })
    const read = await readImportFile(new Uint8Array(await file.arrayBuffer()))
    if (!read.ok) {
      const tooLarge = ['too_large', 'too_many_rows', 'too_many_columns'].includes(read.problem)
      return activitiesErrors.throw(tooLarge ? 'fixture_too_large' : 'fixture_format_invalid', {
        problem: read.problem,
        field: 'file',
      })
    }
    const preview = await previewFixtures(ctx, em, scope, group, read.sheet, {
      ourTeam: input.ourTeam ?? null,
      homePlaceId: input.homePlaceId ?? null,
      matchMinutes: input.matchMinutes,
    })
    logger.info('Fixture preview', { ...scope, counts: preview.counts, providerFailed: preview.providerFailed })
    return Response.json(preview)
  } catch (error: unknown) {
    return errorResponse(error, 'activities.fixtures.preview')
  }
}

const formSchema = z.object({
  groupId: z.uuid().describe('A `team` group the caller coordinates (or any team, for the club administrator).'),
  file: z.string().describe('The filled template: CSV (UTF-8, `;` or `,`) or XLSX, at most 5 MB and 200 rows.'),
  ourTeam: z.string().optional().describe('Our team\'s name as written in the file; detected when omitted.'),
  homePlaceId: z.uuid().optional().describe('The place of home rows without a venue; default: the last home match\'s.'),
  matchMinutes: z.number().int().min(30).max(300).optional().describe('The match length (default 120).'),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Preview a fixture import',
  methods: {
    POST: {
      summary: 'Classify the rows of a fixture template',
      description:
        'Reads the template (columns Data/Date, Godzina/Time, Gospodarz/Home, Gość/Away and optional Miejsce/Venue, Kolejka/Round, in Polish or English) and classifies every row against the team\'s matches: `new`, `adopted` (a hand-typed match of that day, opponent and side), `updated`, `unchanged`, `moved` (a postponed match), `conflict` (a booking, another session, the place\'s capacity or its opening hours), `past`, `not_our_team` or `error` with its `code` and `column`. Our team is the one name in every row unless `ourTeam` is given; with none detected the rows come back `unclassified` and `ourTeam` is null. Nothing is saved.',
      requestBody: { contentType: 'multipart/form-data', schema: formSchema },
      responses: [{ status: 200, description: 'The classified rows', schema: fixturePreviewResponseSchema }],
      errors: [
        { status: 400, description: 'Invalid form fields', schema: errorSchema },
        { status: 403, description: 'Missing feature, or `scope_denied` (a team of another section)', schema: errorSchema },
        { status: 404, description: '`group_not_found`, or an unknown home place', schema: errorSchema },
        {
          status: 422,
          description:
            '`activity_type_requires_team` (a class group), `activity_group_inactive`, `place_not_bookable`, `fixture_format_invalid` (with `problem`: the reader\'s code, `file_missing` or `columns_missing` with `columns`), `fixture_too_large` (over 5 MB or 200 rows), `fixture_team_unknown` (`ourTeam` names no team of the file)',
          schema: errorSchema,
        },
      ],
    },
  },
}

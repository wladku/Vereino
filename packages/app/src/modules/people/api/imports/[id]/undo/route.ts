// `POST /api/people/imports/{id}/undo` — `people.imports.undo` (#2102): takes a committed import back as a whole. The
// persons it created, the family links it created and the group memberships it created are removed and the import
// becomes `undone`; the persons it matched or updated stay, with their updates. One created person with an account,
// a role, a departure request, a family link or consent outside the import, another import that wrote them, a used
// membership or history in another module answers 409 `import_undo_blocked` with the reasons (row number and person
// id, never a name) and changes nothing. Send the import's lock token in the platform optimistic-lock header.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import type { ImportUndoResult } from '../../../../commands/imports'
import { findImport } from '../../../../services/import-read'
import { IMPORT_FEATURES, importRouteContext, importViewSchema, unauthorized } from '../../../imports-shared'
import { errorSchema } from '../../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: IMPORT_FEATURES },
}

const paramsSchema = z.object({ id: z.uuid() })

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = paramsSchema.parse(await context.params)
    const route = await importRouteContext(request)
    if (!route) return unauthorized()
    const { result } = await route.ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<unknown, ImportUndoResult>('people.imports.undo', { input: { id }, ctx: route.ctx })
    const view = await findImport(route.ctx.container, route.scope, result.record.id)
    return Response.json({
      ...view,
      undo: {
        removedPersons: result.removedPersonIds.length,
        removedGuardianships: result.removedGuardianshipIds.length,
        removedMemberships: result.removedMembershipIds.length,
        keptPersons: result.keptPersonIds.length,
      },
    })
  } catch (error: unknown) {
    return errorResponse(error, 'people.imports.undo')
  }
}

const undoBlockedSchema = errorSchema.extend({
  reasons: z
    .array(
      z.object({
        code: z.enum([
          'purged',
          'account',
          'role_assignments',
          'departure_requests',
          'guardianships',
          'guardianship_changed',
          'consents',
          'other_import',
          'membership_in_use',
          'other_memberships',
          'history',
        ]),
        personId: z.uuid().optional(),
        rowNo: z.number().int().optional(),
        module: z.string().optional(),
      }),
    )
    .optional(),
  total: z.number().int().optional(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'People',
  summary: 'Undo a committed people import',
  methods: {
    POST: {
      summary: 'Undo the import',
      responses: [
        {
          status: 200,
          description: 'The undone import, with what the undo removed and how many matched persons it kept',
          schema: importViewSchema.extend({
            undo: z.object({
              removedPersons: z.number().int(),
              removedGuardianships: z.number().int(),
              removedMemberships: z.number().int(),
              keptPersons: z.number().int(),
            }),
          }),
        },
      ],
      errors: [
        { status: 400, description: '`lock_token_required` (no import lock token in the header)', schema: errorSchema },
        {
          status: 403,
          description:
            '`scope_denied` or a missing feature; `scope_unlinked` — the account is not linked to a person of this club',
          schema: errorSchema,
        },
        { status: 404, description: 'Not found (also an import of another club)', schema: errorSchema },
        {
          status: 409,
          description:
            '`optimistic_lock_conflict`, `import_not_committed`, `import_cancelled`, `import_undone`, `import_running`; ' +
            '`import_undo_blocked` with `reasons` (at most 50, by row number and person id) and their `total`',
          schema: undoBlockedSchema,
        },
      ],
    },
  },
}

// `POST /api/activities/szsp/marks` → `activities.szsp.mark` (SZSP copy view spec REQ-SZ03, DD-SZ08, DD-SZ09; #1020):
// ticks or unticks school sessions as "planned in SZSP", or their attendance as "copied to SZSP" (#1022). Needs `activities.coach`; the command checks the grant on each
// session's group. One session answers `{ occurrenceId, at, by }` or 409 `szsp_mark_stale`; several answer
// `{ results }` with each session's outcome.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse } from '@/modules/foundation'
import type { SzspMarkResult } from '../../../commands/szsp'
import { szspMarkSchema } from '../../../data/validators'
import { errorSchema } from '../../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['activities.coach'] },
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => null)
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, SzspMarkResult>('activities.szsp.mark', { input: body, ctx })
    const single = Array.isArray((body as { sessions?: unknown[] } | null)?.sessions)
      ? (body as { sessions: unknown[] }).sessions.length === 1
      : false
    if (single && result.results[0]?.ok) {
      return Response.json({
        occurrenceId: result.results[0].occurrenceId,
        at: result.results[0].at,
        by: result.byPersonId,
      })
    }
    return Response.json({ results: result.results })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.szsp.mark')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Mark sessions as planned in SZSP or their attendance as copied',
  methods: {
    POST: {
      summary: 'Tick or untick school sessions as "planned in SZSP"',
      description:
        '`mark` `planned` with `value: true` ticks each session in `sessions` (1–100) with the caller as the author and the instant; each entry sends the `plannedFingerprint` the list returned, and a session whose values changed since is refused (`szsp_mark_stale`). `value: false` removes the ticks (the fingerprint is ignored). The coach of the group, the coordinator of the section or the club administrator; every session must be a school session within that grant, else the whole request answers 404 and nothing is written. One session: 200 `{ occurrenceId, at, by }` (`by` is the author’s person id) or 409 `szsp_mark_stale`. Several: 200 `{ results: [{ occurrenceId, ok: true, at } | { occurrenceId, ok: false, error: "szsp_mark_stale" }] }`. `mark` `copied` (phase 3) ticks the session’s attendance as copied into SZSP the same way, with the `copiedFingerprint` the list returned; a cancelled session cannot be ticked as copied (404). The session’s `updatedAt` does not change. Undoable.',
      requestBody: { contentType: 'application/json', schema: szspMarkSchema },
      responses: [
        {
          status: 200,
          description: 'The mark of one session, or the outcome of each',
          schema: z.union([
            z.object({ occurrenceId: z.string(), at: z.string().nullable(), by: z.string().nullable() }),
            z.object({
              results: z.array(
                z.object({
                  occurrenceId: z.string(),
                  ok: z.boolean(),
                  at: z.string().nullable().optional(),
                  error: z.literal('szsp_mark_stale').optional(),
                }),
              ),
            }),
          ]),
        },
      ],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Missing activities.coach, scope_denied', schema: errorSchema },
        { status: 404, description: 'szsp_session_not_found', schema: errorSchema },
        { status: 409, description: 'szsp_mark_stale (one session)', schema: errorSchema },
      ],
    },
  },
}

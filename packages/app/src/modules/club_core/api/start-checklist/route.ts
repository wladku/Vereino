// `GET /api/club_core/start-checklist` (club start checklist spec *API* table, REQ-CS01…CS07; Q-CS10 approved by the
// owner on #1757, 2026-12-21; #1843): the "Start of the club" steps of the caller's own club in the runbook's order,
// each with its state (`done`, `open`, `unknown`) and its page. The club is always the session's trusted scope, never
// input; the route has no parameters. Each state comes from the owning module's optional contributor
// `clubStartSteps.<module>`: this route reads no other module's table. A failing contributor gives its lines
// `unknown`, never a 5xx. The answer holds step keys, links and booleans only.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { CLUB_START_MODULES, CLUB_START_STATES } from '@vereino/core'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { readClubStartChecklist } from '../../services/start-checklist'
import { errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_core.manage'] },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const checklist = await readClubStartChecklist(ctx.container, scope)
    return Response.json(checklist, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'club_core.start_checklist.read')
  }
}

export const startChecklistLineSchema = z.object({
  key: z.string().describe('The step key of the `@vereino/core` catalogue (`settings`, `structure`, …)'),
  module: z.enum(CLUB_START_MODULES).describe('The module that decides the step'),
  position: z.number().describe('The sort position (the runbook order); not a public number'),
  required: z.boolean().describe('Whether the step counts towards completion; optional steps never block it'),
  state: z.enum(CLUB_START_STATES).describe('`unknown` when the owning module failed or timed out'),
  href: z.string().describe('The panel page of the step'),
  extraHrefs: z.array(z.string()).describe('Further pages of the step (publication, places, age categories)'),
  labelKey: z.string().describe("The owning module's i18n key of the line's title"),
  hintKey: z.string().describe("The owning module's i18n key of the line's hint"),
})

export const startChecklistSchema = z.object({
  items: z.array(startChecklistLineSchema).describe('One line per step whose module is enabled, in catalogue order'),
  requiredDone: z.number().int(),
  requiredTotal: z.number().int(),
  complete: z.boolean().describe('Every required step is done'),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Club core',
  summary: 'The "Start of the club" checklist',
  methods: {
    GET: {
      summary: "Read the caller's club start checklist",
      description:
        "The start steps of the caller's own club (settings, structure, season, groups, …) in the runbook's order, each `done`, `open` or `unknown`, with the page where the administrator does it. Each owning module decides its steps from the club's data; a step of a switched-off module is left out, and a module that fails or takes longer than 3 s gives its steps `unknown`. Nothing is stored.",
      responses: [{ status: 200, description: 'The checklist', schema: startChecklistSchema }],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: 'Missing `club_core.manage`', schema: errorSchema },
      ],
    },
  },
}

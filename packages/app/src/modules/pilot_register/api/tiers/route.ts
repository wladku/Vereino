// `GET|POST|PUT|DELETE /api/pilot_register/tiers` (pilot register spec *API* table, REQ-PR07; #994): the operator's size
// tiers — a label and the smallest count of active players it starts at, no price. Operator scope only (the scope comes
// from the environment, 403 `operator_only` for any other tenant); writes run the `pilot_register.tiers.*` commands,
// which log in the operator scope. A change or deletion sends the tier's `updatedAt` (409 `version_conflict`); a label
// or threshold another live tier has answers 409 `tier_duplicate`. A changed threshold rewrites no stored snapshot.
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import type { TierCommandResult } from '../../commands/tiers'
import { tierCreateSchema, tierDeleteSchema, tierListQuerySchema, tierUpdateSchema } from '../../data/validators'
import { listTiers, tierView } from '../../services/snapshots'
import { NO_STORE, errorSchema, operatorContext, operatorErrors } from '../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['pilot_register.view'] },
  POST: { requireAuth: true, requireFeatures: ['pilot_register.manage'] },
  PUT: { requireAuth: true, requireFeatures: ['pilot_register.manage'] },
  DELETE: { requireAuth: true, requireFeatures: ['pilot_register.manage'] },
}

export async function GET(request: Request): Promise<Response> {
  const operator = await operatorContext(request)
  if (operator instanceof Response) return operator
  try {
    const query = tierListQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    return Response.json(await listTiers(operator.ctx.container, operator.scope, query), { headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, 'pilot_register.tiers.list')
  }
}

/** Runs a tier command with the JSON body (DELETE also takes `id` from the query) and answers the tier. */
async function runTierCommand(request: Request, commandId: string, status: number): Promise<Response> {
  const operator = await operatorContext(request)
  if (operator instanceof Response) return operator
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const queryId = new URL(request.url).searchParams.get('id')
    const input = queryId && body.id === undefined ? { ...body, id: queryId } : body
    const { result } = await operator.ctx.container
      .resolve<CommandBus>('commandBus')
      .execute<Record<string, unknown>, TierCommandResult>(commandId, { input, ctx: operator.ctx })
    return Response.json(tierView(result.tier), { status, headers: NO_STORE })
  } catch (error: unknown) {
    return errorResponse(error, commandId)
  }
}

export function POST(request: Request): Promise<Response> {
  return runTierCommand(request, 'pilot_register.tiers.create', 201)
}

export function PUT(request: Request): Promise<Response> {
  return runTierCommand(request, 'pilot_register.tiers.update', 200)
}

export function DELETE(request: Request): Promise<Response> {
  return runTierCommand(request, 'pilot_register.tiers.delete', 200)
}

const tierSchema = z.object({
  id: z.uuid(),
  label: z.string(),
  minActivePlayers: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string().describe('The optimistic-lock token a change or deletion sends back'),
})

const tierWriteErrors = [
  ...operatorErrors,
  { status: 400, description: 'Invalid input', schema: errorSchema },
  { status: 404, description: 'Unknown tier (`tier_not_found`)', schema: errorSchema },
  {
    status: 409,
    description: 'Another live tier has the label or the threshold (`tier_duplicate`), or a stale `updatedAt`',
    schema: errorSchema,
  },
]

export const openApi: OpenApiRouteDoc = {
  tag: 'Pilot register',
  summary: 'Size tiers',
  methods: {
    GET: {
      summary: 'List the size tiers',
      description: 'Every live tier, lowest threshold first. Operator tenant only.',
      query: tierListQuerySchema,
      responses: [
        {
          status: 200,
          description: 'The tiers',
          schema: z.object({
            items: z.array(tierSchema),
            total: z.number().int(),
            page: z.number().int(),
            pageSize: z.number().int(),
            totalPages: z.number().int(),
          }),
        },
      ],
      errors: operatorErrors,
    },
    POST: {
      summary: 'Add a size tier',
      description: 'A label (1–40 characters) and the smallest count of active players the tier starts at.',
      requestBody: { schema: tierCreateSchema },
      responses: [{ status: 201, description: 'The new tier', schema: tierSchema }],
      errors: tierWriteErrors,
    },
    PUT: {
      summary: 'Change a size tier',
      description: 'Changes the label and/or the threshold. Stored snapshots keep the tier they were taken with.',
      requestBody: { schema: tierUpdateSchema },
      responses: [{ status: 200, description: 'The changed tier', schema: tierSchema }],
      errors: tierWriteErrors,
    },
    DELETE: {
      summary: 'Delete a size tier',
      description: 'Soft-deletes the tier; `id` in the body or the query, `updatedAt` in the body.',
      requestBody: { schema: tierDeleteSchema },
      responses: [{ status: 200, description: 'The deleted tier', schema: tierSchema }],
      errors: tierWriteErrors,
    },
  },
}

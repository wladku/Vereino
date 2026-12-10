// `GET, POST /api/activities/szsp/event-types/default-update` (#1306; SZSP copy view spec REQ-SZ12, J-SZ06 step 4):
// "Update to the new default" for the club's SZSP dictionary. `GET` previews what the update would do — entries added,
// renamed or changed, removed, and kept and marked — with the default version and a fingerprint of the club's rows;
// `POST` applies exactly that preview (`activities.szsp_event_types.update_default`) and answers 409 when the rows or
// the default changed since. Both are the club administrator's (`activities.manage` and the `club_admin` grant); a
// session of another club only ever sees its own club. Nothing here reads from or writes to SZSP (REQ-SZ11).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import {
  assertInScope,
  commandContextForRequest,
  errorResponse,
  scopeContract,
  trustedScopeOf,
} from '@/modules/foundation'
import type { SzspDefaultUpdateCommandResult } from '../../../../commands/szsp-dictionary'
import { szspDefaultUpdateApplySchema } from '../../../../data/validators'
import { SZSP_EVENT_KINDS, type SzspEntry } from '../../../../lib/szsp-dictionary'
import { readSzspDefaultUpdate } from '../../../../services/szsp-dictionary'
import { errorSchema } from '../../../shared'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['activities.manage'] },
  POST: { requireAuth: true, requireFeatures: ['activities.manage'] },
}

function entryOut(item: SzspEntry) {
  return {
    code: item.code,
    label: item.label,
    parentCode: item.parentCode,
    kind: item.kind,
    billable: item.billable,
    topic: item.topic,
    isActive: item.isActive,
  }
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    await assertInScope(await scopeContract.resolve(ctx), ['club_admin'], {
      id: scope.organizationId,
      tenantId: scope.tenantId,
      organizationId: scope.organizationId,
      sectionId: null,
      groupId: null,
    })
    const update = await readSzspDefaultUpdate(ctx.container, scope)
    const { plan } = update
    return Response.json(
      {
        offered: update.offered,
        seeded: update.seeded,
        version: update.version,
        fingerprint: update.fingerprint,
        added: plan.added.map(entryOut),
        changed: plan.changed.map(({ from, to }) => ({ code: to.code, from: entryOut(from), to: entryOut(to) })),
        removed: plan.removed.map(entryOut),
        kept: plan.kept.map((item) => ({
          ...entryOut(item.entry),
          inCurrentDefault: item.inCurrentDefault,
          changedByClub: item.changedByClub,
          usage: item.usage,
          hasSubtypes: item.hasSubtypes,
        })),
      },
      { headers: { 'cache-control': 'private, no-store' } },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'activities.szsp.event_types.default_update.preview')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body: unknown = await request.json().catch(() => null)
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, SzspDefaultUpdateCommandResult>(
      'activities.szsp_event_types.update_default',
      { input: body, ctx },
    )
    return Response.json({
      ok: true,
      version: result.after.version,
      added: result.plan.added.length,
      changed: result.plan.changed.length,
      removed: result.plan.removed.length,
      kept: result.plan.kept.length,
    })
  } catch (error: unknown) {
    return errorResponse(error, 'activities.szsp_event_types.update_default')
  }
}

const entrySchema = z.object({
  code: z.string(),
  label: z.string(),
  parentCode: z.string().nullable().describe('The type of a subtype; null for a type'),
  kind: z.enum(SZSP_EVENT_KINDS).describe('How SZSP treats it: a training or a match'),
  billable: z.boolean(),
  topic: z.string().nullable(),
  isActive: z.boolean(),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Activities',
  summary: 'Update the club’s SZSP dictionary to the new default',
  methods: {
    GET: {
      summary: 'Preview the update of the SZSP dictionary to the new default',
      description:
        'What "Update to the new default" would do to the club’s dictionary: `added` (codes of the current default the club lacks), `changed` (entries still equal to an earlier default that the current one changed, with the fields before and after), `removed` (entries of an earlier default the current one dropped, unused and unchanged; soft-deleted) and `kept` (entries that differ from the current default and stay: changed by the club, used by series or sessions — `usage` — or a type keeping subtypes). Codes no default ever held are not listed. `offered` is true only for a seeded club with something to add, change or remove. Send `version` and `fingerprint` back to apply. The club administrator only.',
      responses: [
        {
          status: 200,
          description: 'The preview',
          schema: z.object({
            offered: z.boolean(),
            seeded: z.boolean().describe('Whether the club has its own dictionary rows'),
            version: z.string().describe('The current default version'),
            fingerprint: z.string().describe('The version of the club’s dictionary rows the preview read'),
            added: z.array(entrySchema),
            changed: z.array(z.object({ code: z.string(), from: entrySchema, to: entrySchema })),
            removed: z.array(entrySchema),
            kept: z.array(
              entrySchema.extend({
                inCurrentDefault: z.boolean().describe('False = marked “Not in the current default”'),
                changedByClub: z.boolean().describe('The club changed it (“Your change kept”)'),
                usage: z.object({ series: z.number().int(), sessions: z.number().int() }).nullable(),
                hasSubtypes: z.boolean().describe('A type kept because subtypes still point to it'),
              }),
            ),
          }),
        },
      ],
      errors: [
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        {
          status: 403,
          description: 'Missing activities.manage, scope_denied (not the club administrator)',
          schema: errorSchema,
        },
      ],
    },
    POST: {
      summary: 'Update the SZSP dictionary to the new default',
      description:
        'Applies the preview: inserts `added`, rewrites the fields of `changed` (an entry’s active state stays), soft-deletes `removed` and leaves `kept` and the club’s own entries as they are, in one transaction and one action-log entry with the dictionary before and after. `version` and `fingerprint` are the preview’s; when the default or any row of the club’s dictionary changed since, it answers 409 `szsp_default_update_stale` and changes nothing. Not undoable.',
      requestBody: { contentType: 'application/json', schema: szspDefaultUpdateApplySchema },
      responses: [
        {
          status: 200,
          description: 'Updated',
          schema: z.object({
            ok: z.literal(true),
            version: z.string(),
            added: z.number().int(),
            changed: z.number().int(),
            removed: z.number().int(),
            kept: z.number().int(),
          }),
        },
      ],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        {
          status: 403,
          description: 'Missing activities.manage, scope_denied (not the club administrator)',
          schema: errorSchema,
        },
        {
          status: 409,
          description:
            'szsp_default_update_stale (the dictionary or the default changed since the preview), szsp_default_update_none (nothing to update)',
          schema: errorSchema,
        },
      ],
    },
  },
}

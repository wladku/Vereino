// `GET`/`POST /api/people/invitations/bulk` (family invitations after the import spec phase 1: REQ-FI01, REQ-FI02,
// DD-FI02…DD-FI04; Ask First approved by the owner on #1756, 2026-12-21; #1846). `GET` previews who of a selection (a
// group, a section, or the whole club) will be invited and who cannot be, with counts and names only — never an e-mail
// or a phone. `POST` invites at most 50 of the previewed ids through `people.invitations.bulk_invite`; the client sends
// the "will be invited" ids in chunks. A group or section of another club, or ids of another club, read and invite
// nothing (D-034). `GET` also answers the invitation e-mail the send delivers, as its preview (#1899).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import type { BulkInviteCommandResult } from '../../../commands/bulk-invitations'
import {
  BULK_INVITATION_CHUNK,
  BULK_SKIP_REASONS,
  bulkPreview,
  bulkReach,
  selectionKind,
} from '../../../lib/bulk-invitations'
import { peopleErrors } from '../../errors'
import { limitBulkInvitations } from '../../../services/account-limits'
import { bulkInvitationEmailPreview, previewBulkInvitationPlan } from '../../../services/bulk-invitations'
import { errorSchema } from '../../shared'

// `people.invitations.bulk` (#1847): the club administrator holds it through `people.*`, a coordinator by Q-FI01.
export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['people.invitations.bulk'] },
  POST: { requireAuth: true, requireFeatures: ['people.invitations.bulk'] },
}

const querySchema = z.object({
  groupId: z.uuid().optional(),
  sectionId: z.uuid().optional(),
})

const bodySchema = z.object({
  groupId: z.uuid().nullish(),
  sectionId: z.uuid().nullish(),
  personIds: z.array(z.uuid()).min(1).max(1000),
})

export async function GET(request: Request): Promise<Response> {
  try {
    const query = querySchema.parse(Object.fromEntries(new URL(request.url).searchParams))
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx?.auth || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const reach = bulkReach(await scopeContract.resolve(ctx))
    const [{ plan, heldForAdministrator }, email] = await Promise.all([
      previewBulkInvitationPlan(ctx.container, scope, reach, query),
      bulkInvitationEmailPreview(ctx.container, scope),
    ])
    return Response.json(
      { selection: selectionKind(query), ...bulkPreview(plan), heldForAdministrator, email },
      { headers: { 'cache-control': 'no-store' } },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'people.invitations.bulk')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx?.auth || !scope) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const body = bodySchema.parse(await request.json().catch(() => ({})))
    const count = new Set(body.personIds).size
    if (count > BULK_INVITATION_CHUNK) {
      return await peopleErrors.throw('bulk_invitation_too_many_ids', { max: BULK_INVITATION_CHUNK })
    }
    const limited = await limitBulkInvitations(ctx.container, request, { ...scope, count })
    if (limited) return limited
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<Record<string, unknown>, BulkInviteCommandResult>(
      'people.invitations.bulk_invite',
      { input: { groupId: body.groupId, sectionId: body.sectionId, personIds: [...new Set(body.personIds)] }, ctx },
    )
    return Response.json({ invited: result.invited, failed: result.failed, skipped: result.skipped })
  } catch (error: unknown) {
    return errorResponse(error, 'people.invitations.bulk_invite')
  }
}

const itemSchema = z.object({
  personId: z.uuid(),
  displayName: z.string(),
  children: z.array(z.object({ firstName: z.string(), groupName: z.string() })),
})

const countsSchema = z.object({
  toInvite: z.number(),
  invited: z.number(),
  joined: z.number(),
  blocked: z.number(),
  noEmail: z.number(),
  noBirthDate: z.number(),
  belowAge: z.number(),
  sharedEmail: z.number(),
})

const previewSchema = z.object({
  selection: z.enum(['club', 'section', 'group']),
  counts: countsSchema,
  items: z.object({
    toInvite: z.array(itemSchema),
    invited: z.array(itemSchema),
    joined: z.array(itemSchema),
    noEmail: z.array(itemSchema),
    noBirthDate: z.array(itemSchema),
    belowAge: z.array(itemSchema),
    sharedEmail: z.array(itemSchema),
  }),
  heldForAdministrator: z.number(),
  email: z.object({
    locale: z.string(),
    senderName: z.string(),
    from: z.string().nullable(),
    subject: z.string(),
    preview: z.string(),
    title: z.string(),
    body: z.string(),
    cta: z.string(),
    hint: z.string(),
  }),
})

const sendResultSchema = z.object({
  invited: z.number(),
  failed: z.array(z.object({ personId: z.uuid(), code: z.string() })),
  skipped: z.array(
    z.object({
      personId: z.uuid(),
      category: z.enum(BULK_SKIP_REASONS),
    }),
  ),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'People',
  summary: 'Invite every family of a selection',
  methods: {
    GET: {
      summary: 'Preview the bulk invitation of a group, a section or the whole club',
      description:
        'The club administrator, or a coordinator for the families of the own sections (Q-FI01: only guardians whose every active ward is in those sections and who hold no staff role, IL-D03; a coach holds no `people.invitations.bulk`). Every active guardian, with an active guardianship today, of an active child who is a participant of a selected group, in exactly one category: will be invited, already invited, already joined, blocked (counted only), no e-mail, no birth date, below the account age, or an e-mail shared with another guardian or already a login. Names and the children’s first names and groups only — no e-mail or phone. `email` is the invitation e-mail the send delivers, in the club’s language and from the same copy and sender, without a link (#1899); reading it creates no account, link or delivery. Without `groupId` or `sectionId` the whole club (a coordinator: the own sections); a group or section of another club or outside the reach yields an empty plan. `heldForAdministrator` (additive, #1902) counts the guardians of the selection that IL-D03 leaves to the club administrator and who have no account yet — a number only, no names or ids; always 0 for the administrator.',
      query: querySchema,
      responses: [{ status: 200, description: 'The preview', schema: previewSchema }],
      errors: [
        { status: 400, description: 'Invalid query', schema: errorSchema },
        { status: 403, description: 'Missing feature', schema: errorSchema },
      ],
    },
    POST: {
      summary: 'Invite the previewed guardians of a selection (at most 50 per call)',
      description:
        'Recomputes the plan of the selection under the club’s bulk lock and invites only the ids it holds as "will be invited", each through `people.persons.create_account` (the existing invitation e-mail). Any other id is skipped with its category now, or `not_in_plan` (unknown, another club). A per-person failure (`email_taken`, `invite_email_failed`, `account_age_below_threshold`, …) is listed in `failed`, never the call’s status. Not undoable; audited with counts only.',
      requestBody: { contentType: 'application/json', schema: bodySchema },
      responses: [{ status: 200, description: 'The outcome of the call', schema: sendResultSchema }],
      errors: [
        { status: 400, description: 'Invalid body, or `bulk_invitation_too_many_ids`', schema: errorSchema },
        {
          status: 403,
          description: 'Missing feature, or neither the club administrator nor a coordinator',
          schema: errorSchema,
        },
        {
          status: 423,
          description: '`bulk_invitation_running`: another bulk invitation of the club',
          schema: errorSchema,
        },
        { status: 429, description: '`rate_limited`: 600 invitations per club per hour', schema: errorSchema },
      ],
    },
  },
}

// `GET /api/communication/threads` — the threads the reader sees (foundation III DD-M12; `as=member` the inbox of
// their own threads), with unread state, newest activity first, in the S6.4 envelope; filters `scopeType`, `scopeId`,
// `sectionId` (the section's threads with its groups', activities' and sessions'; #103), `wardId` (the threads about one of
// the caller's wards; #102), `unread=1`, `isCase=1`. `POST /api/communication/threads` — `communication.threads.create`: an announcement to the
// club, a section, a group, an activity or a session the author's grants cover (REQ-M06); 201
// `{ threadId, messageId, dispatchId, recipientCount }`; recipients get an in-app notification and an e-mail after the commit.
// A scope a module registered (#1860, D-067 PC-8): `GET ?scopeType=<type>&scopeId=<id>` lists that scope's threads and
// `POST { scope: { type, id }, subject, body }` starts one (`communication.threads.create_in_scope`); the scope's provider
// decides instead of the features, which every other request still needs (`communication.view`, `communication.post`),
// checked in the handler with the platform guard's 403.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { errorResponse } from '@/modules/foundation'
import type { ThreadCommandResult } from '../../commands/threads'
import { scopedThreadCreateSchema, threadCreateSchema, threadListQuerySchema } from '../../data/validators'
import { isBuiltInThreadScope, isModuleThreadScopeType } from '../../lib/thread-scopes'
import { listScopeThreads, listThreads } from '../../services/threads'
import {
  builtInFeatureRefusal,
  errorSchema,
  jsonBody,
  queryOf,
  requestReader,
  runCommand,
  threadListSchema,
} from '../shared'

// `communication.view` (GET) and `communication.post` (POST) are checked in the handler for everything but a module
// scope (#1860), with the platform guard's 403.
export const metadata = {
  GET: { requireAuth: true },
  POST: { requireAuth: true },
}

export async function GET(request: Request): Promise<Response> {
  try {
    const reader = await requestReader(request)
    if (reader instanceof Response) return reader
    const raw = queryOf(request)
    if (!isModuleThreadScopeType(raw.scopeType)) {
      const refusal = await builtInFeatureRefusal(reader.viewer, 'communication.view')
      if (refusal) return refusal
    }
    const query = threadListQuerySchema.parse(raw)
    const scopeType = query.scopeType
    if (scopeType !== undefined && !isBuiltInThreadScope(scopeType)) {
      return Response.json(
        await listScopeThreads(reader.viewer, {
          scopeType,
          // The schema requires `scopeId` with a module scope type.
          scopeId: query.scopeId as string,
          page: query.page,
          pageSize: query.pageSize,
          ...(query.isCase === '1' ? { isCase: true } : {}),
          unreadOnly: query.unread === '1',
        }),
      )
    }
    const body = await listThreads(reader.viewer, {
      page: query.page,
      pageSize: query.pageSize,
      filters: {
        scopeType,
        scopeId: query.scopeId,
        sectionId: query.sectionId,
        ...(query.isCase === '1' ? { isCase: true } : {}),
      },
      wardId: query.wardId,
      unreadOnly: query.unread === '1',
      participantOnly: query.as === 'member',
    })
    return Response.json(body)
  } catch (error: unknown) {
    return errorResponse(error, 'communication.threads.list')
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const reader = await requestReader(request)
    if (reader instanceof Response) return reader
    const input = await jsonBody(request)
    const inScope = input.scope !== undefined
    if (!inScope) {
      const refusal = await builtInFeatureRefusal(reader.viewer, 'communication.post')
      if (refusal) return refusal
    }
    const result = await runCommand<ThreadCommandResult>(
      reader.ctx,
      inScope ? 'communication.threads.create_in_scope' : 'communication.threads.create',
      input,
    )
    return Response.json(
      {
        ok: true,
        threadId: result.threadId,
        messageId: result.messageId,
        dispatchId: result.dispatchId,
        actingRole: result.actingRole,
        updatedAt: result.threadUpdatedAt,
        recipientCount: result.recipientCount ?? 0,
      },
      { status: 201 },
    )
  } catch (error: unknown) {
    return errorResponse(error, 'communication.threads.create')
  }
}

export const openApi: OpenApiRouteDoc = {
  tag: 'Communication',
  summary: 'Threads and announcements',
  methods: {
    GET: {
      summary: 'List the threads the caller sees',
      description:
        'Participants, the coordinators of the thread section and the club administrator see a thread (DD-M12). `as=member` lists the caller’s own threads only (the member inbox). `sectionId` narrows the list to a section the caller oversees (the club administrator: any) with the threads of its groups, activities and sessions; another section lists nothing. `wardId` narrows to the threads about one of the caller’s wards (its groups’, those groups’ sections’ own threads and the direct threads it takes part in); another person lists nothing. Each item carries the caller’s unread state, the number of messages they see and the last of them.',
      query: threadListQuerySchema,
      responses: [{ status: 200, description: 'A page of threads', schema: threadListSchema }],
      errors: [
        { status: 400, description: 'Validation failed (a module `scopeType` without `scopeId`)', schema: errorSchema },
        { status: 401, description: 'Not signed in', schema: errorSchema },
        {
          status: 403,
          description:
            'Without `communication.view`; for a module scope: `scope_denied` — its provider does not let the caller read it, or no module registered it',
          schema: errorSchema,
        },
      ],
    },
    POST: {
      summary: 'Post an announcement',
      description:
        'Creates a thread with its first message for an audience the author’s grants cover (club: the administrator; section: its coordinator; group, activity, session: its coach too). Recipients follow the club spec *Thread* rule and get an in-app notification and an e-mail in their language after the commit. With `scope` instead of `audience`, the thread belongs to a scope a module registered: its provider decides whether the caller may post and whom it reaches, and `communication.post` is not needed. Not undoable.',
      requestBody: {
        contentType: 'application/json',
        schema: z.union([threadCreateSchema, scopedThreadCreateSchema]),
      },
      responses: [
        {
          status: 201,
          description: 'The thread, its message and the dispatch',
          schema: z.object({
            ok: z.literal(true),
            threadId: z.uuid(),
            messageId: z.uuid(),
            dispatchId: z.string().nullable(),
            actingRole: z.string(),
            updatedAt: z.string(),
            recipientCount: z
              .number()
              .describe('The recipients the message reaches in the app or by e-mail (unreachable ones not counted)'),
          }),
        },
      ],
      errors: [
        { status: 400, description: 'Validation failed', schema: errorSchema },
        {
          status: 403,
          description:
            'Without `communication.post` (an `audience`); `scope_denied` — the audience is outside the author’s grants, or the module scope’s provider does not let the author post (or no module registered it); `scope_unlinked` — the account is not linked to a person of this club',
          schema: errorSchema,
        },
        {
          status: 422,
          description: '`audience_kind_unavailable`, `audience_too_large`, `dispatch_params_invalid`',
          schema: errorSchema,
        },
      ],
    },
  },
}

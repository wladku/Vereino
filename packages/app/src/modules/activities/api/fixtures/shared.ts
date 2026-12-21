// Shared pieces of `POST /api/activities/fixtures/preview` and `commit` (fixture import spec phase 1, #1853): the team
// check both routes run before anything else (404 `group_not_found` for another club's or an unknown group, 403
// `scope_denied` for a team of another section, 422 for a class group), and the response schemas.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { z } from 'zod'
import { assertInScope, scopeContract, type TrustedScope } from '@/modules/foundation'
import { PLAN_KINDS, groupTarget } from '../../commands/shared'
import { assertImportableTeam, fixtureTeam } from '../../services/fixture-import'
import type { GroupDirectoryEntry } from '../../../groups/services/group-directory'

/** The team of the request, in the caller's coordinator or club administrator scope (DD-FI10). */
export async function authorizedTeam(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: TrustedScope,
  groupId: string,
): Promise<GroupDirectoryEntry> {
  const group = await fixtureTeam(ctx, em, scope, groupId)
  await assertInScope(await scopeContract.resolve(ctx), PLAN_KINDS, groupTarget(groupId, scope, group))
  await assertImportableTeam(group)
  return group
}

const existingRefSchema = z.object({
  activityId: z.uuid(),
  occurrenceId: z.uuid(),
  startAt: z.string(),
  endAt: z.string(),
  updatedAt: z.string(),
})

export const fixtureSchema = z.object({
  rowNo: z.number().int(),
  date: z.string(),
  time: z.string(),
  home: z.string(),
  away: z.string(),
  venue: z.string().nullable(),
  round: z.string().nullable(),
})

export const fixturePreviewRowSchema = z.object({
  rowNo: z.number().int().describe('The row of the file (1-based, the header included).'),
  fixture: fixtureSchema.nullable().describe('Null for an unreadable row (`raw` holds its cells as text).'),
  key: z.string().optional().describe('The fixture key `v1|date|H or A|opponent` (DD-FI03).'),
  classification: z.enum([
    'new',
    'adopted',
    'updated',
    'unchanged',
    'moved',
    'conflict',
    'past',
    'not_our_team',
    'error',
    'unclassified',
  ]),
  wouldBe: z.string().optional().describe('For a `conflict`: the classification it would have had.'),
  changes: z.array(z.enum(['start', 'end', 'place', 'venue'])).optional(),
  conflict: z
    .object({ kind: z.string() })
    .loose()
    .optional()
    .describe('`place` / `coach` with `sessions` and `blocks` (bookings), or `closed` with the day\'s `opening` windows.'),
  error: z.object({ code: z.string(), column: z.string().nullable() }).optional(),
  raw: z.object({}).loose().optional(),
  existing: existingRefSchema.optional().describe('The stored match the row updates, adopts or moves.'),
  possibleMatch: existingRefSchema.optional().describe('A hand-typed match on that day that may be the same one.'),
  target: z
    .object({
      startAt: z.string(),
      endAt: z.string(),
      placeId: z.uuid().nullable(),
      venueName: z.string().nullable(),
      isAway: z.boolean(),
      opponent: z.string(),
      name: z.string(),
      description: z.string().nullable(),
    })
    .optional()
    .describe('What a commit writes for the row.'),
  stamp: z.string().optional().describe('SHA-256 of the row\'s canonical text; only on a writable row (DD-FI07).'),
})

export const fixturePreviewResponseSchema = z.object({
  teamNames: z.array(z.string()),
  ourTeam: z.string().nullable().describe('Detected or given; null when the caller must pick one of `teamNames`.'),
  homePlaceId: z.uuid().nullable(),
  matchMinutes: z.number().int(),
  rows: z.array(fixturePreviewRowSchema),
  notInFile: z.array(z.object({ occurrenceId: z.uuid(), activityId: z.uuid(), startAt: z.string(), name: z.string() })),
  providerFailed: z.boolean(),
  previewHash: z
    .string()
    .describe('SHA-256 of `rowNo:stamp` lines of every writable row; the page rehashes the rows it keeps.'),
  counts: z.record(z.string(), z.number()),
})

// `GET /api/club_core/vocabulary` (section vocabulary spec DD-SV05, *API* table; Q-SV10 approved by default on #1649,
// 2026-12-16; #1680): the words for people of the caller's club — the club's vocabulary, one per section the caller
// may know of, and the caller's own person's words as a coach and as a participant. Pages pick the catalogue key with
// `vocabularyT`; texts change, nothing else (REQ-SV07). Every signed-in user of a club may read it (no feature): a
// holder of `club_core.view` gets every live section, anyone else the public sections and the sections of the groups
// the user or the user's wards coach or belong to, so a hidden section's id never reaches a member outside it. The club
// is always the session's trusted scope, never input; the answer holds section ids and wording ids only.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import type { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'
import { VOCABULARY_IDS } from '@vereino/core'
import { commandContextForRequest, errorResponse, scopeContract, trustedScopeOf } from '@/modules/foundation'
import { CLUB_CORE_VOCABULARY, type ClubCoreVocabulary } from '../../services/vocabulary'
import { errorSchema } from '../shared'

export const metadata = {
  GET: { requireAuth: true },
}

/** The person ids of the caller's grants of one kind (`self`: the caller's own person, `guardian`: the wards). */
function grantIds(grants: readonly { kind: string; ids?: readonly string[] | null }[], kind: string): string[] {
  return [...new Set(grants.filter((grant) => grant.kind === kind).flatMap((grant) => grant.ids ?? []))]
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope || !ctx.auth?.sub) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    const rbac = ctx.container.resolve<RbacService>('rbacService')
    const [seesAllSections, grants] = await Promise.all([
      rbac.userHasAllFeatures(ctx.auth.sub, ['club_core.view'], scope),
      scopeContract.resolve(ctx),
    ])
    const map = await ctx.container.resolve<ClubCoreVocabulary>(CLUB_CORE_VOCABULARY).mapFor(scope, {
      seesAllSections,
      selfIds: grantIds(grants, 'self'),
      wardIds: grantIds(grants, 'guardian'),
    })
    return Response.json(map, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error: unknown) {
    return errorResponse(error, 'club_core.vocabulary.read')
  }
}

const vocabularyId = z.enum(VOCABULARY_IDS)

export const vocabularyMapSchema = z.object({
  club: vocabularyId.describe(
    'The words of club-wide screens: shared by all live sections, `classes` when they differ',
  ),
  sections: z
    .array(z.object({ sectionId: z.uuid(), vocabulary: vocabularyId }))
    .describe("The sections the caller may know of, each with its discipline's words"),
  person: z
    .object({ coach: vocabularyId, participant: vocabularyId })
    .describe("The caller's own words as a coach and as a participant; the club's without a group in that role"),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Club core',
  summary: "The words for people of the caller's club",
  methods: {
    GET: {
      summary: "Read the caller's club vocabulary map",
      description:
        'The vocabulary (`sport`, `instruction`, `classes`) of the club, of each section the caller may know of and of the caller as a coach and a participant. Every live section for a holder of `club_core.view`; anyone else gets the public sections and those of the groups the caller or the wards coach or belong to. Labels only: no role, permission or record depends on it.',
      responses: [{ status: 200, description: 'The vocabulary map', schema: vocabularyMapSchema }],
      errors: [{ status: 401, description: 'Unauthorized', schema: errorSchema }],
    },
  },
}

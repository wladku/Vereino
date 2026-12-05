// `GET /api/club_core/club-finder?label=` — the lookup of the club finder on the instance's own address (Google Play
// spec REQ-GP02, DD-GP02, GP-AC-02; E40-S02 #1191): 200 `{ origin }` for the label of a live club (published or not),
// 404 `club_finder_not_found` for any other well-formed label and for every lookup off the instance host, 400
// `club_finder_label_invalid` for a label that cannot be a club's address, 429 over 20 lookups a minute per client.
//
// No session. The lookup is the D-024/D-026 public-slug lookup through `clubCorePublicSite.isKnownHost` (this caller
// approved as Q-GP04 on #1119, `AGENTS.md`): it reads only whether the slug names a live club and returns only the
// club's deterministic origin, which DNS and the TLS gate already reveal — never a name, an id or anything further, and
// it narrows to no tenant. Every answer is `no-store`.
import { z } from 'zod'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubOrigin } from '@vereino/core'
import { CLUB_CORE_PUBLIC_SITE } from '../../di'
import { clubCoreErrors } from '../errors'
import { requestHost } from '../../lib/club-host'
import { CLUB_FINDER_RATE_LIMIT, CLUB_LABEL_MAX_LENGTH, clubLabel, isFinderHost } from '../../lib/store-app'
import type { ClubCorePublicSite } from '../../services/public-site'

export const metadata = {
  GET: { requireAuth: false, rateLimit: CLUB_FINDER_RATE_LIMIT },
}

const NO_STORE = { 'Cache-Control': 'no-store' }

async function coded(code: 'club_finder_label_invalid' | 'club_finder_not_found'): Promise<Response> {
  const error = await clubCoreErrors.create(code)
  return Response.json(error.body, { status: error.status, headers: NO_STORE })
}

export async function GET(request: Request): Promise<Response> {
  const label = clubLabel(new URL(request.url).searchParams.get('label'))
  if (!label) return coded('club_finder_label_invalid')
  if (!isFinderHost(requestHost(request.headers.get('host'), process.env))) return coded('club_finder_not_found')
  const origin = clubOrigin(label, process.env)
  if (!origin) return coded('club_finder_not_found')
  const container = await createRequestContainer()
  const site = container.resolve<ClubCorePublicSite>(CLUB_CORE_PUBLIC_SITE)
  if (!(await site.isKnownHost(label))) return coded('club_finder_not_found')
  return Response.json({ origin }, { headers: NO_STORE })
}

const errorSchema = z.object({ error: z.string(), code: z.string().optional() })

export const openApi: OpenApiRouteDoc = {
  tag: 'Club core',
  summary: 'Club finder',
  methods: {
    GET: {
      summary: "Find a club's address by its label",
      description:
        "Sessionless, on the instance's own address only. Answers the origin (`https://<label>.<club domain>`) of a live club for the label of its address, and nothing else about the club. 404 for a label that names no live club and for every call on another host; 400 for a label that cannot be a club's address; at most 20 lookups a minute per client.",
      query: z.object({
        label: z
          .string()
          .max(CLUB_LABEL_MAX_LENGTH)
          .describe('The left-most label of the club address, e.g. `orlik` for `orlik.vereino.org`'),
      }),
      responses: [
        {
          status: 200,
          description: "The club's origin",
          schema: z.object({ origin: z.string().describe('The club origin, without a path') }),
        },
      ],
      errors: [
        { status: 400, description: 'The label cannot be a club address', schema: errorSchema },
        {
          status: 404,
          description: 'No live club has this label, or the host is not the instance',
          schema: errorSchema,
        },
        { status: 429, description: 'Over 20 lookups a minute from this client', schema: errorSchema },
      ],
    },
  },
}

// `GET /api/open_events/public/{clubSlug}/events/{eventSlug}/form` (open tournaments spec P-OE2, REQ-OE03, REQ-OE04;
// #1112): what the sign-up form shows — the categories with birth years, fees and a `full` flag (never a count), the
// deadline, the rules link, the information text and the partner clubs. Sessionless: the club comes from the one slug
// lookup of `clubCorePublicSite` (D-024/D-026), the event from `activities.clubEventFacts` by slug within that club.
// 404 `signup_closed` while sign-up is not open (switched off, past the deadline, cancelled, not public, unknown, or
// not allowed on this instance, Q-OE11). Per-IP 60 per minute; `no-store`.
import { z } from 'zod'
import { VOCABULARY_IDS } from '@vereino/core'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { publicForm } from '../../../../../../services/entry-views'
import { openEventsErrors } from '../../../../../errors'
import { categorySchema, errorSchema, publicRoute, routeParam, type RouteContext } from '../../../../../shared'

export const metadata = {
  GET: { requireAuth: false, rateLimit: { points: 60, duration: 60, keyPrefix: 'open_events_public_form' } },
}

export async function GET(_request: Request, context: RouteContext): Promise<Response> {
  return publicRoute('open_events.public.form', async () => {
    const form = await publicForm(
      await createRequestContainer(),
      await routeParam(context, 'clubSlug'),
      await routeParam(context, 'eventSlug'),
    )
    if (!form) {
      const error = await openEventsErrors.create('signup_closed')
      return Response.json(error.body, { status: error.status })
    }
    return Response.json(form)
  })
}

const formSchema = z.object({
  club: z.object({ name: z.string(), slug: z.string() }),
  event: z.object({
    name: z.string(),
    slug: z.string(),
    startsAt: z.string().nullable(),
    endsAt: z.string().nullable(),
  }),
  signupClosesAt: z.string().nullable(),
  timeZone: z.string(),
  rulesUrl: z.string().nullable(),
  informationText: z.string().nullable().describe('Null: the built-in default text'),
  partnerClubs: z.array(z.object({ id: z.uuid(), name: z.string() })),
  categories: z.array(categorySchema.extend({ full: z.boolean() })),
  vocabulary: z
    .enum(VOCABULARY_IDS)
    .describe('The words for people of the event section, or of the club for a whole-club event (#1683)'),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Open events',
  summary: 'Public sign-up form of a club event',
  methods: {
    GET: {
      summary: 'What the sign-up form of an open event shows',
      description: 'Sessionless. Categories, fees, deadline, rules and partner clubs; no counts, no names.',
      responses: [{ status: 200, description: 'The form', schema: formSchema }],
      errors: [
        { status: 404, description: '`signup_closed`', schema: errorSchema },
        { status: 429, description: 'Too many requests', schema: errorSchema },
      ],
    },
  },
}

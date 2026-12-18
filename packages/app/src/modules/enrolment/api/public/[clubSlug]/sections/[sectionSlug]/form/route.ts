// `GET /api/enrolment/public/{clubSlug}/sections/{sectionSlug}/form` (sign-up form spec P-J1, P-J2, REQ-J03, REQ-J05,
// Q-J04; #799): the section's form — the club's header, the reference date the ages count on, the answer time, the
// texts and the offered groups (public, active, accepting) with their fit rule and a `full` flag, never a count; and
// (DD-J17, #1471) the questions optional modules add for the section, labelled in `?locale=` (the club's language
// when absent), only when there are any. The contributors run in the scope the slug lookup narrowed to.
// A group with a course fee carries its `courses` while the club publishes prices (course fees spec REQ-CF05, #1490),
// from the section page's own `payments.publicPrices` block.
// Sessionless: the club and the section come from the one slug lookup of `clubCorePublicSite`. 404
// `applications_closed` while the section (or every group) takes no applications. Per-IP 60 per minute; `no-store`.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { enrolmentErrors } from '../../../../../errors'
import { QUESTION_KINDS } from '../../../../../../lib/questions'
import { publicForm } from '../../../../../../services/views'
import { errorSchema, publicRoute, routeParam, type RouteContext } from '../../../../../shared'

export const metadata = {
  GET: { requireAuth: false, rateLimit: { points: 60, duration: 60, keyPrefix: 'enrolment_public_form' } },
}

const localeSchema = z.string().regex(/^[a-z]{2}(-[A-Za-z]{2,4})?$/)

export async function GET(request: Request, context: RouteContext): Promise<Response> {
  return publicRoute('enrolment.public.form', async () => {
    const container = await createRequestContainer()
    const requested = localeSchema.safeParse(new URL(request.url).searchParams.get('locale'))
    const result = await publicForm(
      container,
      await routeParam(context, 'clubSlug'),
      await routeParam(context, 'sectionSlug'),
      new Date(),
      requested.success ? requested.data : null,
    )
    if (result.status !== 'ok') {
      const error = await enrolmentErrors.create('applications_closed', result.club ? { club: result.club } : undefined)
      return Response.json(error.body, { status: error.status })
    }
    return Response.json(result.value)
  })
}

const fitRuleSchema = z
  .union([
    z.object({
      kind: z.literal('birth_years'),
      uFrom: z.number().int(),
      uTo: z.number().int().nullable(),
      referenceYear: z.number().int(),
      from: z.number().int().nullable(),
      to: z.number().int(),
    }),
    z.object({ kind: z.literal('age'), ageFrom: z.number().int().nullable(), ageTo: z.number().int().nullable() }),
  ])
  .nullable()

const formSchema = z.object({
  club: z.object({ name: z.string(), slug: z.string() }).loose().describe("The club's public header"),
  section: z.object({ name: z.string(), slug: z.string() }),
  referenceDate: z.string().describe('The date ages count on (DD-J03)'),
  today: z.string(),
  answerDays: z.number().int(),
  informationText: z.string().nullable().describe("The club's information for applicants; null = the default text"),
  rulesUrl: z.string().nullable(),
  privacyPolicyUrl: z.string().nullable(),
  contactPhone: z.string().nullable(),
  groups: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      kind: z.string(),
      ageFrom: z.number().int().nullable(),
      ageTo: z.number().int().nullable(),
      ageCategoryLabel: z.string().nullable(),
      fitRule: fitRuleSchema,
      full: z.boolean().describe('The group is full today: a confirmed application goes onto its waiting list'),
      courses: z
        .array(
          z.object({
            amount: z.number().int().describe('grosz'),
            currency: z.literal('PLN'),
            sessionCount: z.number().int(),
            startsOn: z.string(),
            endsOn: z.string(),
            instalmentCount: z
              .number()
              .int()
              .optional()
              .describe(
                'The number of instalments (2–12) when the club split the course (#1640); absent for one payment',
              ),
          }),
        )
        .optional()
        .describe("The group's course fees while the club publishes prices (#1490); absent without one"),
    }),
  ),
  questions: z
    .array(
      z.object({
        module: z.string(),
        questions: z.array(
          z.object({
            key: z.string(),
            kind: z.enum(QUESTION_KINDS),
            label: z.string(),
            hint: z.string().nullable(),
            link: z
              .string()
              .optional()
              .describe('A path on this site the form links to under the question, opened in a new tab (#1699)'),
            required: z.boolean(),
            mustAgree: z
              .literal(true)
              .optional()
              .describe('A required yes/no only "yes" answers, such as a club document to confirm (#1699)'),
            choices: z.array(z.object({ value: z.string(), label: z.string() })).optional(),
          }),
        ),
      }),
    )
    .optional()
    .describe(
      'The questions optional modules add for this section (#1471), after the core fields; absent when none. Answers go to `questions.<module>.<key>` of the application.',
    ),
})

export const openApi: OpenApiRouteDoc = {
  tag: 'Enrolment',
  summary: 'Section sign-up form',
  methods: {
    GET: {
      summary: 'The sign-up form of a public section',
      query: z.object({ locale: z.string().optional().describe('The language of the contributed questions') }),
      description: 'Sessionless. The offered groups with their age rule and whether they are full; no counts.',
      responses: [{ status: 200, description: 'The form', schema: formSchema }],
      errors: [
        { status: 404, description: '`applications_closed`', schema: errorSchema },
        { status: 429, description: 'Too many requests', schema: errorSchema },
      ],
    },
  },
}

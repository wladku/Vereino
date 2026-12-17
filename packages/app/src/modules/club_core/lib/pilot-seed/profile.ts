// The profile of `club_core seed-pilot` (pilot club seed spec PL-REQ-04, *Profile fields*; #968): the only input besides
// the slug. A JSON file of at most 64 KB, validated in full before the club is looked up, with every problem listed in
// one answer. Unknown keys are refused, so a typo never silently falls back to a default. Omitted public contact data
// become fictional placeholders (`kontakt@<slug>.example`, `600 000 0xx`). Pure: the file's text is passed in.
import { z } from 'zod'

export const PILOT_PROFILE_MAX_BYTES = 64 * 1024
export const PILOT_WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type PilotWeekday = (typeof PILOT_WEEKDAYS)[number]
export const PILOT_DEFAULT_CHILDREN_PER_GROUP = 9

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const COLOR = /^#[0-9a-fA-F]{6}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const text = (max: number) => z.string().trim().min(1).max(max)

const groupSchema = z
  .strictObject({
    name: text(80),
    kind: z.literal('team'),
    ageCategory: text(80),
    birthYears: z.array(z.number().int().min(1990).max(2100)).min(1).max(3),
    weekdays: z.array(z.enum(PILOT_WEEKDAYS)).min(1).max(4),
    start: z.string().regex(TIME),
    end: z.string().regex(TIME),
    monthlyFee: z
      .number()
      .min(0)
      .max(2000)
      .refine((fee) => Math.round(fee * 100) === fee * 100, { message: 'at most two decimals' }),
  })
  .superRefine((group, ctx) => {
    if (group.start >= group.end) ctx.addIssue({ code: 'custom', path: ['end'], message: 'end must follow start' })
    if (new Set(group.weekdays).size !== group.weekdays.length) {
      ctx.addIssue({ code: 'custom', path: ['weekdays'], message: 'a weekday is listed twice' })
    }
    if (new Set(group.birthYears).size !== group.birthYears.length) {
      ctx.addIssue({ code: 'custom', path: ['birthYears'], message: 'a year is listed twice' })
    }
  })

export const pilotProfileSchema = z
  .strictObject({
    club: z.strictObject({
      shortName: text(40),
      description: text(2000),
      accentColor: z.string().regex(COLOR),
      mainPlace: z.strictObject({ name: text(120), address: text(300) }),
      contact: z
        .strictObject({ email: z.string().trim().regex(EMAIL).optional(), phone: text(40).optional() })
        .optional(),
    }),
    section: z.strictObject({ name: text(80), publicDescription: text(2000), publicConditions: text(2000) }),
    groups: z.array(groupSchema).min(1).max(6),
    opponentName: text(120),
    accounts: z.strictObject({
      coachFirstName: text(60),
      coachEmail: z.string().trim().toLowerCase().regex(EMAIL),
      parentEmail: z.string().trim().toLowerCase().regex(EMAIL),
    }),
    childrenPerGroup: z.number().int().min(1).max(20).default(PILOT_DEFAULT_CHILDREN_PER_GROUP),
    /**
     * The parent lifts demo (#1686): lifts switched on, an open offer and an open request of fictional families on
     * group 1's near away match. On unless set to false.
     */
    lifts: z.boolean().default(true),
  })
  .superRefine((profile, ctx) => {
    if (profile.accounts.coachEmail === profile.accounts.parentEmail) {
      ctx.addIssue({ code: 'custom', path: ['accounts', 'parentEmail'], message: 'the two e-mails must differ' })
    }
    const names = profile.groups.map((group) => group.name.toLowerCase())
    if (new Set(names).size !== names.length) {
      ctx.addIssue({ code: 'custom', path: ['groups'], message: 'two groups share a name' })
    }
  })

export type PilotProfile = z.infer<typeof pilotProfileSchema>
export type PilotGroupProfile = PilotProfile['groups'][number]

/** One problem of a profile: where (a dotted path, `''` for the whole file) and what. */
export type PilotProfileProblem = { path: string; problem: string }

export type ParsedPilotProfile = { ok: true; profile: PilotProfile } | { ok: false; problems: PilotProfileProblem[] }

/** Parses and validates the profile file's text; every problem is listed. */
export function parsePilotProfile(source: string): ParsedPilotProfile {
  if (Buffer.byteLength(source, 'utf8') > PILOT_PROFILE_MAX_BYTES) {
    return { ok: false, problems: [{ path: '', problem: `larger than ${String(PILOT_PROFILE_MAX_BYTES)} bytes` }] }
  }
  let json: unknown
  try {
    json = JSON.parse(source)
  } catch {
    return { ok: false, problems: [{ path: '', problem: 'not valid JSON' }] }
  }
  const parsed = pilotProfileSchema.safeParse(json)
  if (parsed.success) return { ok: true, profile: parsed.data }
  return {
    ok: false,
    problems: parsed.error.issues.map((issue) => ({ path: issue.path.map(String).join('.'), problem: issue.message })),
  }
}

/** The club's public contact data: the profile's, else the fictional placeholders of the slug. */
export function pilotContact(slug: string, profile: PilotProfile): { email: string; phone: string } {
  return {
    email: profile.club.contact?.email ?? `kontakt@${slug}.example`,
    phone: profile.club.contact?.phone ?? '600 000 001',
  }
}

// Club settings with Zod-typed defaults (foundation spec DD-F16, club spec DD-37, D-022). Pure: the stored row is
// passed in, and an invalid stored value falls back to its default and is named in `invalidKeys`, so the service
// can report it (`club_core.settings.invalid`) without failing the read.
import { z } from 'zod'
import { VOCABULARY_IDS } from '@vereino/core'

/** True when `value` is an IANA time zone this runtime knows (e.g. `Europe/Warsaw`). */
export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return true
  } catch {
    return false
  }
}

/**
 * The time zones a club picks from (#87): the runtime's IANA zones, sorted, with `current` added when the runtime does
 * not list it (an alias such as `UTC`), so the stored value always stays selectable.
 */
export function timeZoneOptions(supported: readonly string[], current: string | null): string[] {
  const zones = new Set(supported)
  if (current) zones.add(current)
  return [...zones].sort((a, b) => a.localeCompare(b))
}

/** The account age threshold a club may set (README B-02; #87 Q1). */
export const OWN_ACCOUNT_MIN_AGE_RANGE = { min: 13, max: 18 } as const

/**
 * The months after which a former participant's data are anonymised (club spec REQ-041, amendment B; #471): 1–120,
 * default 12, no "off" value — the owner chose automatic anonymisation (ENG-Q-07).
 */
export const FORMER_PARTICIPANT_RETENTION_MONTHS_RANGE = { min: 1, max: 120 } as const

/** The days a section coordinator has to answer an application (sign-up form spec REQ-J02, B-J2): 1–60, default 7. */
export const APPLICATION_ANSWER_DAYS_RANGE = { min: 1, max: 60 } as const

/**
 * The days after the invitation before the one reminder to a family that has not joined (family invitations spec
 * REQ-FI05, Q-FI04; #1848): 0–30, default 5, 0 = no reminder.
 */
export const INVITATION_REMINDER_DAYS_RANGE = { min: 0, max: 30 } as const

/** The longest "Information for applicants" text (REQ-J02, B-J2; Markdown-light paragraphs and lists). */
export const APPLICATION_INFORMATION_MAX_LENGTH = 6000

/** The days of each month a reference day may name; 29 February is refused because most years lack it. */
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const

/** A month and a day as `MM-DD`, or null when the month has no such day (29 February included). */
export function monthDayOf(month: number, day: number): string | null {
  if (!Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12) return null
  if (day < 1 || day > MONTH_DAYS[month - 1]) return null
  return `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/**
 * The month and day of an `MM-DD` value — the club's age reference day of applications (sign-up form spec DD-J03,
 * REQ-J02; default `09-01`) — or null when it is not a day every year has.
 */
export function parseMonthDay(value: string): { month: number; day: number } | null {
  const match = /^(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const month = Number(match[1])
  const day = Number(match[2])
  return monthDayOf(month, day) === null ? null : { month, day }
}

/** True for an `MM-DD` value every year has. */
export function isMonthDay(value: string): boolean {
  return parseMonthDay(value) !== null
}

export type ClubSettingsRuleProblem =
  | { code: 'timezone_unknown'; field: 'timezone' }
  | { code: 'account_age_threshold_out_of_range'; field: 'ownAccountMinAge' }
  | { code: 'retention_months_out_of_range'; field: 'formerParticipantRetentionMonths' }

/**
 * The first business rule a well-formed settings update breaks (#87): an unknown IANA zone, a threshold outside
 * `OWN_ACCOUNT_MIN_AGE_RANGE`, or a retention period outside `FORMER_PARTICIPANT_RETENTION_MONTHS_RANGE` (#471). Keys
 * the update does not name are not checked.
 */
export function clubSettingsRuleProblem(patch: {
  timezone?: string
  ownAccountMinAge?: number
  formerParticipantRetentionMonths?: number
}): ClubSettingsRuleProblem | null {
  if (patch.timezone !== undefined && !isTimeZone(patch.timezone)) {
    return { code: 'timezone_unknown', field: 'timezone' }
  }
  const age = patch.ownAccountMinAge
  if (age !== undefined && (age < OWN_ACCOUNT_MIN_AGE_RANGE.min || age > OWN_ACCOUNT_MIN_AGE_RANGE.max)) {
    return { code: 'account_age_threshold_out_of_range', field: 'ownAccountMinAge' }
  }
  const months = patch.formerParticipantRetentionMonths
  const range = FORMER_PARTICIPANT_RETENTION_MONTHS_RANGE
  if (months !== undefined && (months < range.min || months > range.max)) {
    return { code: 'retention_months_out_of_range', field: 'formerParticipantRetentionMonths' }
  }
  return null
}

const BCP47_LANGUAGE_PATTERN = /^[a-z]{2,3}(-[A-Z]{2})?$/
const CURRENCY_PATTERN = /^[A-Z]{3}$/

/**
 * Activity types a club sets the declaration kind for (club spec glossary *Activity*; D-026), in the order of
 * `activities`' types; `competition` is the any-discipline spec's event type (REQ-AD07, #1637).
 */
export const ACTIVITY_TYPES = ['training', 'match', 'sparring', 'tournament', 'competition', 'camp', 'other'] as const
export type ActivityType = (typeof ACTIVITY_TYPES)[number]

/** What a participant declares: only an absence, or a confirmation of attendance (R11). */
export const DECLARATION_KINDS = ['absence_only', 'confirm'] as const
export type DeclarationKind = (typeof DECLARATION_KINDS)[number]
export type DeclarationKinds = Record<ActivityType, DeclarationKind>

/**
 * The widest level the club's coaches may publish training outlines at (training outlines spec B-O1, BR-O4; #685):
 * `club` (never published), `clubs` (clubs on Vereino) or `public`. A new club starts at `clubs` (D-038 §4).
 */
export const OUTLINE_LIBRARY_LEVELS = ['club', 'clubs', 'public'] as const
export type OutlineLibraryLevel = (typeof OUTLINE_LIBRARY_LEVELS)[number]

/**
 * The club's PZPN certification level (SZSP copy view spec REQ-SZ01, DD-SZ03; #1020): `green` (Grassroots) or the
 * higher levels `bronze`, `silver`, `gold` (Elite); null = not a certified school, and nothing of the SZSP view shows.
 */
export const PZPN_CERTIFICATION_LEVELS = ['green', 'bronze', 'silver', 'gold'] as const
export type PzpnCertificationLevel = (typeof PZPN_CERTIFICATION_LEVELS)[number]

/** True for a known certification level. */
export function isPzpnCertificationLevel(value: unknown): value is PzpnCertificationLevel {
  return (PZPN_CERTIFICATION_LEVELS as readonly unknown[]).includes(value)
}

/**
 * The legal form of the club's organiser (#1896, epic #1840): an association, a foundation, a company, a sole trader, a
 * public body or another form; null = not given (the default). Stored and shown only: nothing in the core depends on it.
 */
export const ORGANISER_LEGAL_FORMS = [
  'association',
  'foundation',
  'company',
  'sole_trader',
  'public_body',
  'other',
] as const
export type OrganiserLegalForm = (typeof ORGANISER_LEGAL_FORMS)[number]

/** True for a known legal form of the organiser. */
export function isOrganiserLegalForm(value: unknown): value is OrganiserLegalForm {
  return (ORGANISER_LEGAL_FORMS as readonly unknown[]).includes(value)
}

/**
 * Who writes the season plan of a team group (season plan and inspection pack spec Q3, design choice 1, AF-2; #2027):
 * `coach` (the group's coaches; the default) or `coordinator` (the coordinators of the group's section). The club
 * administrator writes under either; the other side reads.
 */
export const TRAINING_PLAN_AUTHORS = ['coach', 'coordinator'] as const
export type TrainingPlanAuthor = (typeof TRAINING_PLAN_AUTHORS)[number]

/** True for a known season plan author. */
export function isTrainingPlanAuthor(value: unknown): value is TrainingPlanAuthor {
  return (TRAINING_PLAN_AUTHORS as readonly unknown[]).includes(value)
}

/** Who pays the online payment commission (R13). */
export const ONLINE_FEE_MODES = ['club_pays', 'payer_pays'] as const
/** How coaches are settled (R14); a stored setting only until the settlement work (A05). */
export const COACH_SETTLEMENT_MODELS = ['units_per_contract', 'fixed_base_adjusted'] as const
/**
 * Who confirms a substitution a colleague accepted (coach substitutions spec DD-CS04, Q-CS01; #1581): the section's
 * coordinators (`coordinator`, the default) or nobody — an acceptance takes effect at once (`automatic`).
 */
export const COVER_CONFIRMATIONS = ['coordinator', 'automatic'] as const
/** Whether guardians see the other called-up children (R15). */
export const CALLED_UP_CHILDREN_VISIBILITY = ['none', 'consented'] as const
/** The sales document of an order (R16); version 1.0 offers only `none`. */
export const ORDER_SALES_DOCUMENTS = ['none', 'receipt', 'invoice'] as const
export type OrderSalesDocument = (typeof ORDER_SALES_DOCUMENTS)[number]
export const AVAILABLE_ORDER_SALES_DOCUMENTS: readonly OrderSalesDocument[] = ['none']

/** True for a sales document this version offers. */
export function isAvailableSalesDocument(value: OrderSalesDocument): boolean {
  return AVAILABLE_ORDER_SALES_DOCUMENTS.includes(value)
}

/** True when `value` has at most two decimal places (a percentage such as `1.39`). */
export function hasAtMostTwoDecimals(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-9
}

export const DEFAULT_DECLARATION_KINDS: Readonly<DeclarationKinds> = {
  training: 'absence_only',
  match: 'confirm',
  sparring: 'confirm',
  tournament: 'confirm',
  competition: 'confirm',
  camp: 'confirm',
  other: 'confirm',
}

const declarationKindSchema = z.enum(DECLARATION_KINDS)

/** Any subset of the activity types; unknown types are rejected. */
export const declarationKindsPatchSchema = z
  .object({
    training: declarationKindSchema,
    match: declarationKindSchema,
    sparring: declarationKindSchema,
    tournament: declarationKindSchema,
    competition: declarationKindSchema,
    camp: declarationKindSchema,
    other: declarationKindSchema,
  })
  .partial()
  .strict()

/** The kinds per activity type: `base` overridden by the types `patch` names. */
export function mergeDeclarationKinds(
  base: Readonly<DeclarationKinds>,
  patch: Partial<DeclarationKinds> | undefined,
): DeclarationKinds {
  return { ...base, ...patch }
}

/** One schema per setting, so a single invalid stored value does not discard the others. */
export const clubSettingFieldSchemas = {
  /** Minimum age in completed years for an own account (D-022; 13–18, #87 Q1). */
  ownAccountMinAge: z.number().int().min(OWN_ACCOUNT_MIN_AGE_RANGE.min).max(OWN_ACCOUNT_MIN_AGE_RANGE.max),
  /** BCP 47 language tag of the club's default locale. */
  defaultLocale: z.string().regex(BCP47_LANGUAGE_PATTERN),
  /** IANA time zone the club's calendar dates are computed in. */
  timezone: z.string().refine(isTimeZone, { error: 'Expected an IANA time zone' }),
  /** The club's short name; null clears it. */
  shortName: z.string().trim().min(1).max(100).nullable(),
  /** ISO 4217 code of the club currency. */
  currency: z.string().regex(CURRENCY_PATTERN),
  /** Declaration kind per activity type (D-026); a stored subset is completed with the defaults. */
  declarationKinds: declarationKindsPatchSchema.transform((stored) =>
    mergeDeclarationKinds(DEFAULT_DECLARATION_KINDS, stored),
  ),
  onlineFeeMode: z.enum(ONLINE_FEE_MODES),
  /** Percentage of the paid amount (0–100, two decimals). */
  onlineFeePercent: z.number().min(0).max(100).refine(hasAtMostTwoDecimals, { error: 'At most two decimals' }),
  /** Fixed part of the commission in minor units (grosz). */
  onlineFeeFixed: z.number().int().min(0).max(1_000_000),
  coachSettlementModel: z.enum(COACH_SETTLEMENT_MODELS),
  showCalledUpChildren: z.enum(CALLED_UP_CHILDREN_VISIBILITY),
  /** Whether a coach may cancel a session; `false` leaves the coach only reporting an absence (#199, DD-37). */
  coachMayCancel: z.boolean(),
  /** Who confirms a cover request a colleague accepted (#1581, DD-CS04). */
  coverConfirmation: z.enum(COVER_CONFIRMATIONS),
  /** Whether parent lifts are on for the whole club (parent lifts spec REQ-LF01, #922); off by default. */
  liftsEnabled: z.boolean(),
  orderSalesDocument: z
    .enum(ORDER_SALES_DOCUMENTS)
    .refine(isAvailableSalesDocument, { error: 'This sales document is not available in this version' }),
  /** Months without membership after which a former participant is anonymised (REQ-041; 1–120, #471). */
  formerParticipantRetentionMonths: z
    .number()
    .int()
    .min(FORMER_PARTICIPANT_RETENTION_MONTHS_RANGE.min)
    .max(FORMER_PARTICIPANT_RETENTION_MONTHS_RANGE.max),
  /** Days after the invitation before the one reminder to a family that has not joined (REQ-FI05; 0–30, 0 = none). */
  invitationReminderDays: z
    .number()
    .int()
    .min(INVITATION_REMINDER_DAYS_RANGE.min)
    .max(INVITATION_REMINDER_DAYS_RANGE.max),
  /** The widest training outline library level (B-O1, BR-O4; #685). */
  outlineLibraryMaxVisibility: z.enum(OUTLINE_LIBRARY_LEVELS),
  /** Who writes the season plan of a team group (#2027): the coaches (default) or the section coordinators. */
  trainingPlanAuthor: z.enum(TRAINING_PLAN_AUTHORS),
  /** The PZPN certification level (REQ-SZ01, #1020); null = not a certified school. */
  pzpnCertificationLevel: z.enum(PZPN_CERTIFICATION_LEVELS).nullable(),
  /** The day (`MM-DD`) whose latest occurrence fixes an applicant's age (sign-up form spec DD-J03, REQ-J02). */
  applicationAgeReferenceDay: z.string().refine(isMonthDay, { error: 'Expected a day of the year as MM-DD' }),
  /** Days after confirmation before an application counts as overdue (REQ-J02; 1–60). */
  applicationAnswerDays: z.number().int().min(APPLICATION_ANSWER_DAYS_RANGE.min).max(APPLICATION_ANSWER_DAYS_RANGE.max),
  /**
   * The club's "Information for applicants" (REQ-J02, B-J2; not a consent text); null or empty uses the built-in
   * text of the sign-up form.
   */
  applicationInformation: z
    .string()
    .trim()
    .max(APPLICATION_INFORMATION_MAX_LENGTH)
    .transform((value) => (value === '' ? null : value))
    .nullable(),
  /**
   * The club-wide words for people (section vocabulary spec REQ-SV11; #1740); null = the derived rule of REQ-SV03 (the
   * vocabulary all live sections share, else `classes`).
   */
  clubVocabulary: z.enum(VOCABULARY_IDS).nullable(),
  /** The legal form of the club's organiser (#1896); null = not given. */
  organiserLegalForm: z.enum(ORGANISER_LEGAL_FORMS).nullable(),
} as const

export const clubSettingsSchema = z.object(clubSettingFieldSchemas)

/**
 * A partial update: every field optional, each validated with its own schema; `declarationKinds` takes any subset
 * of the activity types, merged into the current kinds by `applyClubSettingsPatch`.
 */
export const clubSettingsPatchSchema = z
  .object({ ...clubSettingFieldSchemas, declarationKinds: declarationKindsPatchSchema })
  .partial()

export type ClubSettingsValues = z.output<typeof clubSettingsSchema>

export type ClubSettingsPatch = z.output<typeof clubSettingsPatchSchema>

export type ClubSettingKey = keyof ClubSettingsValues

export const CLUB_SETTINGS_DEFAULTS: Readonly<ClubSettingsValues> = {
  ownAccountMinAge: 16,
  defaultLocale: 'pl',
  timezone: 'Europe/Warsaw',
  shortName: null,
  currency: 'PLN',
  declarationKinds: DEFAULT_DECLARATION_KINDS,
  onlineFeeMode: 'club_pays',
  onlineFeePercent: 0,
  onlineFeeFixed: 0,
  coachSettlementModel: 'units_per_contract',
  showCalledUpChildren: 'none',
  coachMayCancel: true,
  coverConfirmation: 'coordinator',
  liftsEnabled: false,
  orderSalesDocument: 'none',
  formerParticipantRetentionMonths: 12,
  invitationReminderDays: 5,
  outlineLibraryMaxVisibility: 'clubs',
  trainingPlanAuthor: 'coach',
  pzpnCertificationLevel: null,
  applicationAgeReferenceDay: '09-01',
  applicationAnswerDays: 7,
  applicationInformation: null,
  clubVocabulary: null,
  organiserLegalForm: null,
}

export const CLUB_SETTING_KEYS = Object.keys(clubSettingFieldSchemas) as ClubSettingKey[]

export type ResolvedClubSettings = {
  values: ClubSettingsValues
  /** Stored values that failed validation and were replaced by their default. */
  invalidKeys: ClubSettingKey[]
}

/**
 * The effective settings for a stored row (or `null` when the club has none yet): a missing value takes its
 * default silently; an invalid one takes its default and is listed in `invalidKeys`.
 */
export function resolveClubSettings(stored: Partial<Record<ClubSettingKey, unknown>> | null): ResolvedClubSettings {
  const values: Record<string, unknown> = {}
  const invalidKeys: ClubSettingKey[] = []
  for (const key of CLUB_SETTING_KEYS) {
    const raw = stored?.[key]
    if (raw === undefined || raw === null) {
      values[key] = CLUB_SETTINGS_DEFAULTS[key]
      continue
    }
    const parsed = clubSettingFieldSchemas[key].safeParse(raw)
    if (parsed.success) {
      values[key] = parsed.data
    } else {
      values[key] = CLUB_SETTINGS_DEFAULTS[key]
      invalidKeys.push(key)
    }
  }
  return { values: values as ClubSettingsValues, invalidKeys }
}

/** The settings after a partial update: absent keys keep their value; `declarationKinds` merges per type. */
export function applyClubSettingsPatch(current: ClubSettingsValues, patch: ClubSettingsPatch): ClubSettingsValues {
  const next: Record<string, unknown> = { ...current }
  for (const key of CLUB_SETTING_KEYS) {
    if (key === 'declarationKinds' || patch[key] === undefined) continue
    next[key] = patch[key]
  }
  next.declarationKinds = mergeDeclarationKinds(current.declarationKinds, patch.declarationKinds)
  return next as ClubSettingsValues
}

/** A stored decimal column (the driver returns a string) as a number; any other value is passed through. */
export function storedNumber(value: unknown): unknown {
  if (typeof value !== 'string' || value.trim() === '') return value
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : value
}

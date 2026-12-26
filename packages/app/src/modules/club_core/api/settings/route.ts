// `/api/club_core/settings` — the club's settings with their defaults (foundation spec DD-F16, TEST-F09; club spec
// DD-37). The read is organization-wide (club settings are not person-scoped records); the write is the
// `club_core.settings.update` command, which only the club administrator's scope allows. Since #29 the body may carry
// the club's public slug, description, phone and `publication`; `publication` additionally needs
// `club_core.publication.manage` (club spec API table). The logo is read here and written through `/api/club_core/logo`.
// Since #87 (Q2) the read carries `clubName`, the platform organization's name, and the write may change it: after the
// settings command has authorized the club administrator, the installed `directory.organizations.update` command
// renames the caller's own organization — no Vereino column holds a second name. Since #309 (people life-cycle spec
// REQ-L10) the read carries `consentTexts` (`{ <key>: { text, changedAt } }`, the club's own wording) and the write
// accepts `consentTexts: { <key>: string }`, where an empty string restores the built-in text. Since #486 the club's
// colour: `accentColor` (`#rrggbb` or null) and, in the read, the computed `accentForeground`. Since #1020 (SZSP copy view
// spec REQ-SZ01) the PZPN certification: `pzpnCertificationLevel` (green, bronze, silver, gold or null) and
// `pzpnSchoolSectionIds`, the sections ticked "part of the certified school". Since #1740 (section vocabulary spec REQ-SV11)
// `clubVocabulary`, the club-wide words for people (one of `VOCABULARY_IDS` or null for the derived rule). Since #1896
// `organiserLegalForm`, the legal form of the club's organiser (one of `ORGANISER_LEGAL_FORMS` or null = not given).
// Since #2027 `trainingPlanAuthor`, who writes the season plan of a team group (`coach`, the default, or `coordinator`).
import { z } from 'zod'
import { VOCABULARY_IDS, clubAccent, clubAddressBase } from '@vereino/core'
import type { CommandBus, CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import type { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'
import type { OpenApiRouteDoc } from '@open-mercato/shared/lib/openapi'
import { commandContextForRequest, errorResponse, trustedScopeOf } from '@/modules/foundation'
import { clubCoreErrors } from '../errors'
import type { ClubSettingsUpdateResult } from '../../commands/settings'
import { throwFieldError } from '../../commands/shared'
import { clubSettingsUpdateSchema } from '../../data/validators'
import {
  CALLED_UP_CHILDREN_VISIBILITY,
  COACH_SETTLEMENT_MODELS,
  COVER_CONFIRMATIONS,
  ONLINE_FEE_MODES,
  ORDER_SALES_DOCUMENTS,
  ORGANISER_LEGAL_FORMS,
  TRAINING_PLAN_AUTHORS,
  OUTLINE_LIBRARY_LEVELS,
  PZPN_CERTIFICATION_LEVELS,
  declarationKindsPatchSchema,
} from '../../lib/settings'
import { CONSENT_TEXT_KEYS, parseConsentTexts } from '../../lib/consent-texts'
import { PUBLICATION_BLOCKS } from '../../lib/publication'
import type { ClubCoreSettingsService, ClubPublicSettings, ClubSettingsScope } from '../../services/settings'
import { CLUB_CORE_SETTINGS_SERVICE } from '../../di'

export const metadata = {
  GET: { requireAuth: true, requireFeatures: ['club_core.view'] },
  PUT: { requireAuth: true, requireFeatures: ['club_core.manage'] },
}

const unauthorized = (): Response => Response.json({ error: 'Unauthorized' }, { status: 401 })

const PUBLICATION_FEATURE = 'club_core.publication.manage'

/** The club name as the platform organization stores it (`directory` allows 1–200 characters). */
const clubNameSchema = z.string().trim().min(1).max(200)

/** The name of the caller's own organization, or null when it cannot be read. */
function organizationName(ctx: CommandRuntimeContext, scope: ClubSettingsScope): Promise<string | null> {
  return ctx.container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS_SERVICE).organizationName(scope)
}

/** `clubName` taken out of the body (the settings command rejects unknown keys); 422 `club_name_invalid` when bad. */
async function splitClubName(body: unknown): Promise<{ settings: unknown; clubName: string | undefined }> {
  if (!body || typeof body !== 'object' || !('clubName' in body)) return { settings: body ?? {}, clubName: undefined }
  const { clubName, ...settings } = body as Record<string, unknown>
  const parsed = clubNameSchema.safeParse(clubName)
  if (!parsed.success) return throwFieldError('club_name_invalid', 'clubName')
  return { settings, clubName: parsed.data }
}

/** 403 `publication_forbidden` unless the caller holds `club_core.publication.manage` (wildcard-aware). */
async function assertMayPublish(ctx: CommandRuntimeContext): Promise<void> {
  const auth = ctx.auth
  const scope = trustedScopeOf(ctx)
  const rbac = ctx.container.resolve<RbacService>('rbacService')
  const allowed =
    !!auth?.sub &&
    !!scope &&
    (await rbac.userHasAllFeatures(auth.sub, [PUBLICATION_FEATURE], {
      tenantId: scope.tenantId,
      organizationId: scope.organizationId,
    }))
  if (!allowed) await clubCoreErrors.throw('publication_forbidden')
}

function publicFields(settings: ClubPublicSettings) {
  return {
    publicSlug: settings.publicSlug,
    publicDescription: settings.publicDescription,
    contactPhone: settings.contactPhone,
    bankAccount: settings.bankAccount,
    rulesUrl: settings.rulesUrl,
    privacyPolicyUrl: settings.privacyPolicyUrl,
    accentColor: settings.accentColor,
    accentForeground: clubAccent(settings.accentColor)?.foreground ?? null,
    logoAttachmentId: settings.logoAttachmentId,
    logoUrl: settings.logoUrl,
    publication: settings.publication,
    // What the panel needs to show the club's full public addresses (club domain, `APP_URL`; #1403).
    addressBase: clubAddressBase(process.env),
  }
}

export async function GET(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    const scope = ctx ? trustedScopeOf(ctx) : null
    if (!ctx || !scope) return unauthorized()
    const service = ctx.container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS_SERVICE)
    const settings = await service.get(scope)
    return Response.json({
      ...settings.values,
      pzpnSchoolSectionIds: await service.pzpnSchoolSectionIds(scope),
      clubName: await organizationName(ctx, scope),
      ...publicFields(settings.publicSettings),
      consentTexts: settings.consentTexts,
      defaultsApplied: settings.defaultsApplied,
      updatedAt: settings.updatedAt ? settings.updatedAt.toISOString() : null,
    })
  } catch (error: unknown) {
    return errorResponse(error, 'club_core.settings.read')
  }
}

export async function PUT(request: Request): Promise<Response> {
  try {
    const ctx = await commandContextForRequest(request)
    if (!ctx) return unauthorized()
    const body: unknown = await request.json().catch(() => null)
    if (body && typeof body === 'object' && 'publication' in body) await assertMayPublish(ctx)
    const { settings, clubName } = await splitClubName(body)
    const commandBus = ctx.container.resolve<CommandBus>('commandBus')
    const { result } = await commandBus.execute<unknown, ClubSettingsUpdateResult>('club_core.settings.update', {
      input: settings,
      ctx,
    })
    const scope = { tenantId: result.settings.tenantId, organizationId: result.settings.organizationId }
    const currentName = await organizationName(ctx, scope)
    if (clubName !== undefined && clubName !== currentName) {
      await commandBus.execute('directory.organizations.update', {
        input: { id: scope.organizationId, name: clubName },
        ctx,
      })
    }
    return Response.json({
      ...result.values,
      pzpnSchoolSectionIds: result.pzpnSchoolSectionIds,
      clubName: clubName ?? currentName,
      ...publicFields(result.publicSettings),
      consentTexts: parseConsentTexts(result.settings.consentTexts),
      updatedAt: result.settings.updatedAt.toISOString(),
    })
  } catch (error: unknown) {
    return errorResponse(error, 'club_core.settings.update')
  }
}

const settingsResponseSchema = z.object({
  clubName: z.string().nullable().describe("The platform organization's name"),
  ownAccountMinAge: z.number().int(),
  defaultLocale: z.string(),
  timezone: z.string(),
  shortName: z.string().nullable(),
  currency: z.string(),
  declarationKinds: declarationKindsPatchSchema.required(),
  onlineFeeMode: z.enum(ONLINE_FEE_MODES),
  onlineFeePercent: z.number().describe('Percentage of the paid amount, two decimals'),
  onlineFeeFixed: z.number().int().describe('Minor units (grosz) of the club currency'),
  coachSettlementModel: z.enum(COACH_SETTLEMENT_MODELS),
  showCalledUpChildren: z.enum(CALLED_UP_CHILDREN_VISIBILITY),
  coachMayCancel: z.boolean().describe('Whether a coach may cancel a session; false leaves only reporting an absence'),
  coverConfirmation: z
    .enum(COVER_CONFIRMATIONS)
    .describe(
      'Who confirms a cover request a colleague accepted: the section coordinators, or nobody (automatic; #1581)',
    ),
  liftsEnabled: z.boolean().describe('Whether parent lifts are on for the whole club (off by default; #922)'),
  orderSalesDocument: z.enum(ORDER_SALES_DOCUMENTS),
  formerParticipantRetentionMonths: z
    .number()
    .int()
    .describe("Months without membership after which a former participant's data are anonymised (1–120)"),
  outlineLibraryMaxVisibility: z
    .enum(OUTLINE_LIBRARY_LEVELS)
    .describe('The widest level coaches may publish training outlines at: club (never), clubs on Vereino, public'),
  trainingPlanAuthor: z
    .enum(TRAINING_PLAN_AUTHORS)
    .describe(
      'Who writes the season plan of a team group: its coaches (`coach`, the default) or the coordinators of its section (`coordinator`); the club administrator writes under either (#2027)',
    ),
  pzpnCertificationLevel: z
    .enum(PZPN_CERTIFICATION_LEVELS)
    .nullable()
    .describe('The PZPN certification level of the club’s football school; null = not certified (#1020)'),
  pzpnSchoolSectionIds: z
    .array(z.string())
    .describe('The sections ticked "part of the certified school"; their teams are school teams while a level is set'),
  applicationAgeReferenceDay: z
    .string()
    .describe("`MM-DD`: an applicant's age is counted on the latest occurrence of this day on or before 60 days ahead"),
  applicationAnswerDays: z
    .number()
    .int()
    .describe('Days after confirmation before a section application counts as overdue (1–60)'),
  invitationReminderDays: z
    .number()
    .int()
    .describe('Days after the invitation before the one reminder to a family that has not joined (0–30, 0 = none)'),
  applicationInformation: z
    .string()
    .nullable()
    .describe('The information for applicants of the sign-up form (≤ 6000); null uses the built-in text'),
  clubVocabulary: z
    .enum(VOCABULARY_IDS)
    .nullable()
    .describe(
      'The club-wide words for people (`sport`, `instruction`, `classes`; section vocabulary spec REQ-SV11); null = the vocabulary all live sections share, else `classes`',
    ),
  organiserLegalForm: z
    .enum(ORGANISER_LEGAL_FORMS)
    .nullable()
    .describe(
      'The legal form of the club’s organiser (`association`, `foundation`, `company`, `sole_trader`, `public_body`, `other`; #1896); null = not given',
    ),
  publicSlug: z.string().nullable().describe('Globally unique slug of `/p/{publicSlug}`'),
  publicDescription: z.string().nullable(),
  contactPhone: z.string().nullable(),
  bankAccount: z
    .string()
    .nullable()
    .describe("The club's bank account (NRB, 26 digits), shown in the payers' transfer instructions"),
  rulesUrl: z.string().nullable().describe("The club's rules, linked in the public page footer"),
  privacyPolicyUrl: z.string().nullable().describe("The club's privacy policy, linked in the public page footer"),
  logoAttachmentId: z.string().nullable(),
  accentColor: z
    .string()
    .nullable()
    .describe(
      "The club's colour (`#rrggbb`) on the member header bar, the public hero and the fallback logo; null uses the default",
    ),
  accentForeground: z
    .enum(['#000000', '#ffffff'])
    .nullable()
    .describe('The text colour on `accentColor`: black or white, whichever contrasts more; null without a colour'),
  logoUrl: z.string().nullable().describe('The logo through the authenticated attachment image route'),
  addressBase: z
    .object({
      clubDomain: z.string().nullable().describe('`VEREINO_CLUB_DOMAIN` as configured; null on a one-club instance'),
      appUrl: z.string().nullable().describe('`APP_URL` without a trailing slash; null when unset'),
    })
    .describe("What the panel builds the club's full public addresses from (`clubPageAddress` of `@vereino/core`)"),
  publication: z.object({
    enabled: z.boolean(),
    blocks: z.object(Object.fromEntries(PUBLICATION_BLOCKS.map((block) => [block, z.boolean()]))),
  }),
  consentTexts: z
    .partialRecord(
      z.enum(CONSENT_TEXT_KEYS),
      z.object({ text: z.string(), changedAt: z.string().describe('The instant of the last change') }),
    )
    .describe("The club's own consent texts; a key without an entry uses the built-in text"),
  defaultsApplied: z.array(z.string()).optional(),
  updatedAt: z.string().nullable(),
})
const errorSchema = z.object({ error: z.string(), code: z.string().optional() }).loose()

export const openApi: OpenApiRouteDoc = {
  tag: 'Club core',
  summary: 'Club settings',
  methods: {
    GET: {
      summary: 'Read the club settings',
      description:
        'Returns the effective settings: stored values, or their defaults when unset; `defaultsApplied` lists stored values that were invalid and were replaced by their default.',
      responses: [{ status: 200, description: 'Effective settings', schema: settingsResponseSchema }],
      errors: [{ status: 401, description: 'Unauthorized', schema: errorSchema }],
    },
    PUT: {
      summary: 'Update the club settings',
      description:
        'Partial update by the club administrator; `timezone` must be an IANA zone and `ownAccountMinAge` 13–18 and `formerParticipantRetentionMonths` 1–120 (422 with a field error otherwise); `outlineLibraryMaxVisibility` (`club`, `clubs` or `public`) caps the training outline library, and lowering it withdraws the club’s published outlines above it; `clubName` renames the platform organization of the club; `declarationKinds` may name a subset of the activity types, `shortName: null` clears the short name and `orderSalesDocument` accepts only `none` in 1.0. `publicSlug` (lower-case letters, digits and single hyphens, 3–60 characters; globally unique), `publicDescription`, `contactPhone`, `rulesUrl` and `privacyPolicyUrl` (absolute http(s) URLs of the footer links; blank or null clears them), `accentColor` (the club colour, a hex colour such as `#1b8f3a` or `#fd0`, stored as `#rrggbb`; blank or null restores the default) and a partial `publication` (`{ enabled?, blocks?: { <block>: boolean } }`, which also needs `club_core.publication.manage`) configure the public page. `pzpnCertificationLevel` (`green`, `bronze`, `silver`, `gold` or null; 400 `pzpn_level_invalid` otherwise) and `pzpnSchoolSectionIds` (the club’s sections that form the certified school, written in the same transaction; 404 `section_not_found` for any other id; without it, turning the level on in a club with one section ticks that section) set the PZPN certification. `clubVocabulary` (`sport`, `instruction`, `classes` or null for the derived rule; 422 `club_vocabulary_unknown` otherwise) sets the club-wide words for people. `organiserLegalForm` (`association`, `foundation`, `company`, `sole_trader`, `public_body`, `other` or null for not given; 400 otherwise) sets the legal form of the club’s organiser. `trainingPlanAuthor` (`coach` or `coordinator`; 400 otherwise) says who writes the season plan of a team group. `consentTexts` (`{ <key>: string }`, at most 1000 characters each) sets the club consent texts; an empty string restores the built-in text, and a changed text keeps every consent given earlier valid (it reads "given to an earlier wording"). Send the lock token in the platform optimistic-lock header once the settings exist (the read returns `updatedAt`); without it the save answers 400 `lock_token_required` unless it is the first one.',
      requestBody: {
        contentType: 'application/json',
        schema: clubSettingsUpdateSchema.extend({ clubName: clubNameSchema.optional() }),
      },
      responses: [{ status: 200, description: 'Updated settings', schema: settingsResponseSchema }],
      errors: [
        { status: 400, description: 'Invalid setting value, `pzpn_level_invalid`', schema: errorSchema },
        { status: 401, description: 'Unauthorized', schema: errorSchema },
        { status: 403, description: '`scope_denied`, `publication_forbidden`', schema: errorSchema },
        { status: 404, description: '`section_not_found`', schema: errorSchema },
        { status: 409, description: '`optimistic_lock_conflict`, `public_slug_taken`', schema: errorSchema },
        {
          status: 422,
          description:
            '`publication_slug_required`, `locale_unsupported`, `timezone_unknown`, `account_age_threshold_out_of_range`, `retention_months_out_of_range`, `club_name_invalid`, `consent_text_too_long`',
          schema: errorSchema,
        },
      ],
    },
  },
}

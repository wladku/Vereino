// `club_core.settings.update` (foundation spec DD-F16, DD-F18; club spec DD-37): a partial update of the club's
// settings by the club administrator. `execute` creates the row on the first update, row-locks it and authorizes
// through `authorizeScoped` inside one write transaction; undo restores the previous values after `authorizeReplay`
// re-checks the current scope. Since #29 it also writes the club's public slug, description, phone and publication
// (and since #195 the rules and privacy-policy URLs of the page footer; since #262 online requests need the facility
// calendar, checked only when either flag changes — 422 on the field)
// (glossary *Publication*): a page switched on needs the slug (422), and a slug another club holds answers 409 from
// the unique index — no lookup across clubs runs here. The logo has its own commands (`commands/logos.ts`). Since #309
// it writes the club's consent texts (people life-cycle spec REQ-L10, DD-L11): a text over 1000 characters answers 422
// `consent_text_too_long` on the field `consentTexts.<key>`, an empty one restores the built-in text, and a changed one
// records the instant of the change (a consent given earlier then reads "given to an earlier wording"). Since #1020 (SZSP
// copy view spec REQ-SZ01, DD-SZ03) it writes the PZPN certification level (400 `pzpn_level_invalid` for an unknown
// one) and, in the same transaction, the "part of the certified school" flag of every live section of the club from
// `pzpnSchoolSectionIds` (404 `section_not_found` for an id that is not one of them) — the only write path of that flag.
// Turning the level on without naming sections in a club with exactly one live section ticks that section. Since #1740
// (section vocabulary spec REQ-SV11) it writes the club-wide words for people: one of `VOCABULARY_IDS` or null (the
// derived rule); another id answers 422 `club_vocabulary_unknown` on the field `clubVocabulary`.
import type { EntityManager } from '@mikro-orm/postgresql'
import { z } from 'zod'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { withAtomicFlush } from '@open-mercato/shared/lib/commands/flush'
import { emitCrudSideEffects, emitCrudUndoSideEffects } from '@open-mercato/shared/lib/commands/helpers'
import type { CrudEventsConfig } from '@open-mercato/shared/lib/crud/types'
import type { DataEngine } from '@open-mercato/shared/lib/data/engine'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { isVocabularyId, normalizeBankAccount, normalizeHexColor, type ActingRole } from '@vereino/core'
import { assertSupportedLocale, authorizeScoped, trustedScopeOf, type AuthorizeScopedSpec } from '@/modules/foundation'
import { clubCoreErrors } from '../api/errors'
import { ClubSettings, Section } from '../data/entities'
import { ensureClubSettingsRow } from '../data/queries'
import { isReservedClubSlug } from '../lib/club-onboarding'
import { clubSettingsUpdateSchema } from '../data/validators'
import {
  applyConsentTextsPatch,
  consentTextTooLong,
  parseConsentTexts,
  type ConsentTexts,
  type ConsentTextsPatch,
} from '../lib/consent-texts'
import {
  applyPublicationPatch,
  clubPublicationProblem,
  publicationRequestsProblem,
  resolvePublication,
  type Publication,
} from '../lib/publication'
import {
  applyClubSettingsPatch,
  clubSettingsRuleProblem,
  isOrganiserLegalForm,
  isPzpnCertificationLevel,
  type ClubSettingKey,
  type ClubSettingsValues,
} from '../lib/settings'
import {
  publicSettingsOf,
  resolveStoredSettings,
  storedSettingsOf,
  type ClubPublicSettings,
} from '../services/settings'
import { isUniqueViolation, throwFieldError, untouchedSinceCreated } from './shared'

export const CLUB_SETTINGS_RESOURCE_KIND = 'club_core.club_settings'

/** `club_core.settings.updated`; the payload carries ids only (S4.6). */
export const clubSettingsEvents: CrudEventsConfig<ClubSettings> = {
  module: 'club_core',
  entity: 'settings',
  persistent: true,
  buildPayload: (ctx) => ({
    id: ctx.identifiers.id,
    tenantId: ctx.identifiers.tenantId,
    organizationId: ctx.identifiers.organizationId,
  }),
}

/** The stored columns before the update, as they were (an undo writes them back unchanged). */
type SettingsSnapshot = Record<ClubSettingKey, unknown> & {
  id: string
  tenantId: string
  organizationId: string
  // Public page settings (#29); absent in log entries written before #29.
  publicSlug?: string | null
  publicDescription?: string | null
  contactPhone?: string | null
  // The club's bank account (#111); absent in log entries written before it.
  bankAccount?: string | null
  // The footer links (#195); absent in log entries written before them.
  rulesUrl?: string | null
  privacyPolicyUrl?: string | null
  // The club's colour (#486); absent in log entries written before it.
  accentColor?: string | null
  publication?: Publication
  // The consent texts (#309); absent in log entries written before them.
  consentTexts?: ConsentTexts
  // The sections of the certified school (#1020); absent in log entries written before them.
  pzpnSchoolSectionIds?: string[]
}

export type ClubSettingsUpdateResult = {
  settings: ClubSettings
  /** The effective settings after the update. */
  values: ClubSettingsValues
  publicSettings: ClubPublicSettings
  /** The live sections ticked "part of the certified school" after the update (#1020). */
  pzpnSchoolSectionIds: string[]
  before: SettingsSnapshot
  actingRole: ActingRole
}

function snapshot(row: ClubSettings): SettingsSnapshot {
  return {
    id: row.id,
    tenantId: row.tenantId,
    organizationId: row.organizationId,
    ...storedSettingsOf(row),
    publicSlug: row.publicSlug ?? null,
    publicDescription: row.publicDescription ?? null,
    contactPhone: row.contactPhone ?? null,
    bankAccount: row.bankAccount ?? null,
    rulesUrl: row.rulesUrl ?? null,
    privacyPolicyUrl: row.privacyPolicyUrl ?? null,
    accentColor: row.accentColor ?? null,
    publication: resolvePublication(row.publication),
    consentTexts: parseConsentTexts(row.consentTexts),
  }
}

type PublicPatch = {
  publicSlug?: string | null
  publicDescription?: string | null
  contactPhone?: string | null
  rulesUrl?: string | null
  privacyPolicyUrl?: string | null
  publication?: Parameters<typeof applyPublicationPatch>[1]
}

type PublicSettingsProblem =
  { code: 'publication_slug_required' } | { code: 'publication_requests_need_calendar'; field: 'online_requests' }

/** Writes the public page settings a patch names; returns the problem that refuses the result, if any. */
function writePublicSettings(row: ClubSettings, patch: PublicPatch): PublicSettingsProblem | null {
  if (patch.publicSlug !== undefined) row.publicSlug = patch.publicSlug
  if (patch.publicDescription !== undefined) row.publicDescription = patch.publicDescription
  if (patch.contactPhone !== undefined) row.contactPhone = patch.contactPhone
  if (patch.rulesUrl !== undefined) row.rulesUrl = patch.rulesUrl
  if (patch.privacyPolicyUrl !== undefined) row.privacyPolicyUrl = patch.privacyPolicyUrl
  const current = resolvePublication(row.publication)
  const publication = applyPublicationPatch(current, patch.publication)
  row.publication = publication
  // Online requests need the facility calendar (navigation spec REQ-N12), checked only when either flag changes (DD-N13).
  if (publicationRequestsProblem(current, publication)) {
    return { code: 'publication_requests_need_calendar', field: 'online_requests' }
  }
  const slugProblem = clubPublicationProblem({ publication, publicSlug: row.publicSlug ?? null })
  return slugProblem ? { code: slugProblem } : null
}

function writeValues(row: ClubSettings, values: ClubSettingsValues): void {
  row.ownAccountMinAge = values.ownAccountMinAge
  row.defaultLocale = values.defaultLocale
  row.timezone = values.timezone
  row.shortName = values.shortName
  row.currency = values.currency
  row.declarationKinds = { ...values.declarationKinds }
  row.onlineFeeMode = values.onlineFeeMode
  row.onlineFeePercent = values.onlineFeePercent.toFixed(2)
  row.onlineFeeFixed = values.onlineFeeFixed
  row.coachSettlementModel = values.coachSettlementModel
  row.showCalledUpChildren = values.showCalledUpChildren
  row.coachMayCancel = values.coachMayCancel
  row.coverConfirmation = values.coverConfirmation
  row.liftsEnabled = values.liftsEnabled
  row.orderSalesDocument = values.orderSalesDocument
  row.formerParticipantRetentionMonths = values.formerParticipantRetentionMonths
  row.outlineLibraryMaxVisibility = values.outlineLibraryMaxVisibility
  row.trainingPlanAuthor = values.trainingPlanAuthor
  row.pzpnCertificationLevel = values.pzpnCertificationLevel
  row.applicationAgeReferenceDay = values.applicationAgeReferenceDay
  row.applicationAnswerDays = values.applicationAnswerDays
  row.invitationReminderDays = values.invitationReminderDays
  row.applicationInformation = values.applicationInformation
  row.clubVocabulary = values.clubVocabulary
  row.organiserLegalForm = values.organiserLegalForm
  row.updatedAt = new Date()
}

const text = (value: unknown, fallback: string): string => (typeof value === 'string' ? value : fallback)
const integer = (value: unknown, fallback: number): number => (typeof value === 'number' ? value : fallback)

/** Writes a snapshot's stored columns back; a column the snapshot lacks (an older log entry) keeps its value. */
function restoreSnapshot(row: ClubSettings, before: SettingsSnapshot): void {
  row.ownAccountMinAge = integer(before.ownAccountMinAge, row.ownAccountMinAge)
  row.defaultLocale = text(before.defaultLocale, row.defaultLocale)
  row.timezone = text(before.timezone, row.timezone)
  if (before.shortName !== undefined) row.shortName = typeof before.shortName === 'string' ? before.shortName : null
  row.currency = text(before.currency, row.currency)
  if (before.declarationKinds && typeof before.declarationKinds === 'object') {
    row.declarationKinds = { ...(before.declarationKinds as Record<string, string>) }
  }
  row.onlineFeeMode = text(before.onlineFeeMode, row.onlineFeeMode)
  if (typeof before.onlineFeePercent === 'number') row.onlineFeePercent = before.onlineFeePercent.toFixed(2)
  row.onlineFeeFixed = integer(before.onlineFeeFixed, row.onlineFeeFixed)
  row.coachSettlementModel = text(before.coachSettlementModel, row.coachSettlementModel)
  row.showCalledUpChildren = text(before.showCalledUpChildren, row.showCalledUpChildren)
  if (typeof before.coachMayCancel === 'boolean') row.coachMayCancel = before.coachMayCancel
  row.coverConfirmation = text(before.coverConfirmation, row.coverConfirmation)
  if (typeof before.liftsEnabled === 'boolean') row.liftsEnabled = before.liftsEnabled
  row.orderSalesDocument = text(before.orderSalesDocument, row.orderSalesDocument)
  row.formerParticipantRetentionMonths = integer(
    before.formerParticipantRetentionMonths,
    row.formerParticipantRetentionMonths,
  )
  row.outlineLibraryMaxVisibility = text(before.outlineLibraryMaxVisibility, row.outlineLibraryMaxVisibility)
  row.trainingPlanAuthor = text(before.trainingPlanAuthor, row.trainingPlanAuthor)
  if (before.pzpnCertificationLevel !== undefined) {
    row.pzpnCertificationLevel = isPzpnCertificationLevel(before.pzpnCertificationLevel)
      ? before.pzpnCertificationLevel
      : null
  }
  row.applicationAgeReferenceDay = text(before.applicationAgeReferenceDay, row.applicationAgeReferenceDay)
  row.applicationAnswerDays = integer(before.applicationAnswerDays, row.applicationAnswerDays)
  row.invitationReminderDays = integer(before.invitationReminderDays, row.invitationReminderDays)
  if (before.applicationInformation !== undefined) {
    row.applicationInformation =
      typeof before.applicationInformation === 'string' ? before.applicationInformation : null
  }
  if (before.clubVocabulary !== undefined) {
    row.clubVocabulary = isVocabularyId(before.clubVocabulary) ? before.clubVocabulary : null
  }
  if (before.organiserLegalForm !== undefined) {
    row.organiserLegalForm = isOrganiserLegalForm(before.organiserLegalForm) ? before.organiserLegalForm : null
  }
  if (before.publicSlug !== undefined) row.publicSlug = before.publicSlug
  if (before.publicDescription !== undefined) row.publicDescription = before.publicDescription
  if (before.contactPhone !== undefined) row.contactPhone = before.contactPhone
  if (before.bankAccount !== undefined) row.bankAccount = before.bankAccount
  if (before.rulesUrl !== undefined) row.rulesUrl = before.rulesUrl
  if (before.privacyPolicyUrl !== undefined) row.privacyPolicyUrl = before.privacyPolicyUrl
  if (before.accentColor !== undefined) row.accentColor = before.accentColor
  if (before.publication !== undefined) row.publication = resolvePublication(before.publication)
  if (before.consentTexts !== undefined) row.consentTexts = { ...parseConsentTexts(before.consentTexts) }
  row.updatedAt = new Date()
}

/** The club's live sections, by id order. */
function liveSections(em: EntityManager, row: ClubSettings): Promise<Section[]> {
  return em.find(
    Section,
    { tenantId: row.tenantId, organizationId: row.organizationId, deletedAt: null },
    { orderBy: { id: 'asc' } },
  )
}

const schoolIdsOf = (sections: readonly Section[]): string[] =>
  sections.filter((section) => section.pzpnSchool).map((section) => section.id)

/** Ticks exactly the sections in `wanted` as part of the certified school. */
function writeSchoolSections(sections: readonly Section[], wanted: ReadonlySet<string>): void {
  for (const section of sections) {
    const flag = wanted.has(section.id)
    if (section.pzpnSchool !== flag) section.pzpnSchool = flag
  }
}

/**
 * The sections the update ticks (#1020): the named ones (404 `section_not_found` for an id that is no live section of
 * the club); without names, the only section of a club whose level is turned on; otherwise null (unchanged).
 */
async function wantedSchoolSections(
  sections: readonly Section[],
  named: readonly string[] | undefined,
  levelTurnedOn: boolean,
): Promise<Set<string> | null> {
  if (named !== undefined) {
    const known = new Set(sections.map((section) => section.id))
    if (named.some((id) => !known.has(id))) await clubCoreErrors.throw('section_not_found')
    return new Set(named)
  }
  return levelTurnedOn && sections.length === 1 ? new Set([sections[0].id]) : null
}

function settingsSpec(
  input: z.ZodType<Record<string, unknown>>,
  ctx: CommandRuntimeContext,
): AuthorizeScopedSpec<z.ZodType<Record<string, unknown>>, ClubSettings> {
  const trusted = trustedScopeOf(ctx)
  return {
    input,
    resourceKind: CLUB_SETTINGS_RESOURCE_KIND,
    // Club-wide settings: only the club administrator changes them.
    allowedKinds: ['club_admin'],
    loadTarget: (_parsed, em, lock) =>
      trusted ? em.findOne(ClubSettings, { ...trusted, deletedAt: null }, lock) : Promise.resolve(null),
    acceptsMissingToken: untouchedSinceCreated,
    resolveTarget: (_parsed, entity, scope) => ({
      id: entity?.id ?? scope.organizationId,
      tenantId: entity?.tenantId ?? scope.tenantId,
      organizationId: entity?.organizationId ?? scope.organizationId,
    }),
  }
}

const replayInputSchema = z.object({}).loose()

async function authorizeSettingsReplay(ctx: CommandRuntimeContext): Promise<ClubSettings> {
  const em = ctx.transactionalEm
  if (!em) throw new Error('[internal] club settings replay needs the replay transaction')
  const { entity } = await authorizeScoped(settingsSpec(replayInputSchema, ctx), {}, ctx, em, { mode: 'replay' })
  if (!entity) throw new Error('[internal] club settings row missing on replay')
  return entity
}

const updateClubSettingsCommand: CommandHandler<Record<string, unknown>, ClubSettingsUpdateResult> = {
  id: 'club_core.settings.update',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    // A redo runs in the replay transaction (`atomicReplay`): its own fork would open a second transaction on a second
    // pooled connection, apart from the redo claim (#836).
    const em = ctx.transactionalEm ?? ctx.container.resolve<EntityManager>('em').fork()
    let result: ClubSettingsUpdateResult | null = null
    try {
      await withAtomicFlush(
        em,
        [
          async () => {
            const trusted = trustedScopeOf(ctx)
            if (trusted) await ensureClubSettingsRow(em, trusted)
            const authorized = await authorizeScoped(settingsSpec(clubSettingsUpdateSchema, ctx), rawInput, ctx, em)
            const row = authorized.entity
            if (!row) throw new Error('[internal] club settings row missing after ensure')
            const before = snapshot(row)
            const current = resolveStoredSettings(row, row.organizationId).values
            const patch = authorized.parsed
            // An unknown zone, a threshold outside 13–18 or a retention period outside 1–120 → 422 with a field error (#87, #471).
            const rule = clubSettingsRuleProblem(patch)
            if (rule) await throwFieldError(rule.code, rule.field)
            // Unknown locale → 422 `locale_unsupported` (club spec glossary *Language*); stored in its canonical form.
            const defaultLocale =
              typeof patch.defaultLocale === 'string' ? await assertSupportedLocale(patch.defaultLocale) : undefined
            // The PZPN certification (#1020): a known level or null; the school sections in the same transaction.
            const level = patch.pzpnCertificationLevel
            if (level !== undefined && level !== null && !isPzpnCertificationLevel(level)) {
              await clubCoreErrors.throw('pzpn_level_invalid')
            }
            // The club-wide words for people (#1740): a known vocabulary or null (the derived rule).
            const clubVocabulary = patch.clubVocabulary
            if (clubVocabulary !== undefined && clubVocabulary !== null && !isVocabularyId(clubVocabulary)) {
              await throwFieldError('club_vocabulary_unknown', 'clubVocabulary')
            }
            const values = applyClubSettingsPatch(current, {
              ...patch,
              ...(defaultLocale ? { defaultLocale } : {}),
              pzpnCertificationLevel: level === undefined ? undefined : isPzpnCertificationLevel(level) ? level : null,
              clubVocabulary:
                clubVocabulary === undefined ? undefined : isVocabularyId(clubVocabulary) ? clubVocabulary : null,
            })
            writeValues(row, values)
            const sections = await liveSections(em, row)
            before.pzpnSchoolSectionIds = schoolIdsOf(sections)
            const wanted = await wantedSchoolSections(
              sections,
              patch.pzpnSchoolSectionIds as string[] | undefined,
              current.pzpnCertificationLevel === null && values.pzpnCertificationLevel !== null,
            )
            if (wanted) writeSchoolSections(sections, wanted)
            // The club's bank account (#111): an NRB stored as its 26 digits, or 422 `bank_account_invalid`.
            const bankAccount = patch.bankAccount
            if (bankAccount === null) row.bankAccount = null
            else if (typeof bankAccount === 'string' && bankAccount !== row.bankAccount) {
              row.bankAccount =
                normalizeBankAccount(bankAccount) ?? (await throwFieldError('bank_account_invalid', 'bankAccount'))
            }
            // The club's colour (#486): a hex colour stored as `#rrggbb`, or 422 `accent_color_invalid`.
            const accentColor = patch.accentColor
            if (accentColor === null) row.accentColor = null
            else if (typeof accentColor === 'string') {
              row.accentColor =
                normalizeHexColor(accentColor) ?? (await throwFieldError('accent_color_invalid', 'accentColor'))
            }
            // The club's consent texts (#309): the limit first, then the change with its instant.
            const consentPatch = patch.consentTexts as ConsentTextsPatch | undefined
            const tooLong = consentPatch ? consentTextTooLong(consentPatch) : null
            if (tooLong) await throwFieldError('consent_text_too_long', `consentTexts.${tooLong}`)
            const texts = applyConsentTextsPatch(parseConsentTexts(row.consentTexts), consentPatch, new Date())
            if (texts.changed.length > 0) row.consentTexts = { ...texts.texts }
            // The club's slug becomes its subdomain (many clubs spec, *Club address*; #630): a new reserved label is
            // refused; a slug the club already holds stays as it is.
            if (
              typeof patch.publicSlug === 'string' &&
              patch.publicSlug !== row.publicSlug &&
              isReservedClubSlug(patch.publicSlug)
            ) {
              await throwFieldError('slug_reserved', 'publicSlug')
            }
            const problem = writePublicSettings(row, patch)
            if (problem?.code === 'publication_requests_need_calendar')
              await throwFieldError(problem.code, problem.field)
            if (problem) await clubCoreErrors.throw(problem.code)
            result = {
              settings: row,
              values,
              publicSettings: publicSettingsOf(row),
              pzpnSchoolSectionIds: schoolIdsOf(sections),
              before,
              actingRole: authorized.actingRole,
            }
          },
        ],
        { transaction: true, label: 'club_core.settings.update' },
      )
    } catch (error: unknown) {
      // The globally unique slug (DD-23): another club holds it.
      if (isUniqueViolation(error)) return clubCoreErrors.throw('public_slug_taken')
      throw error
    }
    const done = result as ClubSettingsUpdateResult | null
    if (!done) throw new Error('[internal] club settings update produced no result')
    await emitCrudSideEffects({
      dataEngine: ctx.container.resolve<DataEngine>('dataEngine'),
      action: 'updated',
      entity: done.settings,
      identifiers: {
        id: done.settings.id,
        tenantId: done.settings.tenantId,
        organizationId: done.settings.organizationId,
      },
      events: clubSettingsEvents,
    })
    return done
  },
  async buildLog({ result }) {
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('club_core.audit.settings.update', 'Update club settings'),
      resourceKind: CLUB_SETTINGS_RESOURCE_KIND,
      resourceId: result.settings.id,
      tenantId: result.settings.tenantId,
      organizationId: result.settings.organizationId,
      snapshotBefore: result.before,
      snapshotAfter: { ...snapshot(result.settings), pzpnSchoolSectionIds: result.pzpnSchoolSectionIds },
      context: { actingRole: result.actingRole },
    }
  },
  async authorizeReplay({ ctx }) {
    await authorizeSettingsReplay(ctx)
  },
  async undo({ logEntry, ctx }) {
    const before = logEntry.snapshotBefore as SettingsSnapshot | null | undefined
    if (!before?.id) throw new Error('[internal] missing club settings snapshot for undo')
    const row = await authorizeSettingsReplay(ctx)
    if (row.id !== before.id) throw new Error('[internal] club settings snapshot belongs to another row')
    restoreSnapshot(row, before)
    const em = ctx.transactionalEm
    if (em && Array.isArray(before.pzpnSchoolSectionIds)) {
      writeSchoolSections(await liveSections(em, row), new Set(before.pzpnSchoolSectionIds))
    }
    await em?.flush()
    await emitCrudUndoSideEffects({
      dataEngine: ctx.container.resolve<DataEngine>('dataEngine'),
      action: 'updated',
      entity: row,
      identifiers: { id: row.id, tenantId: row.tenantId, organizationId: row.organizationId },
      events: clubSettingsEvents,
    })
  },
}

registerCommand(updateClubSettingsCommand)

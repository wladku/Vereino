'use client'
// `/backend/club/settings` (club spec UI table, DD-37): the club settings with their defaults, edited in one
// `CrudForm`; the lock token comes from `initialValues.updatedAt` (null until the first save creates the row). Since
// #29 the club logo panel sits under the form (upload, replace, remove; REQ-028). Since #87 the club name (the platform
// organization's) is edited here and the time zone is picked from the runtime's IANA zones. Since #199 it holds
// `coach_may_cancel`, whether a coach may cancel a session; since #111 the club's bank account for the payers' transfer
// instructions. Since #309 (people life-cycle spec B-02, REQ-L10, DD-L11) the group "Consent texts" holds one textarea
// per consent key (at most 1000 characters; empty restores the built-in text, shown as the placeholder) with the date it
// was last changed; a consent given before a change stays valid and reads "given to an earlier wording". Since #486 the
// group "Club" holds the club's colour (a hex colour; empty uses the default), painting the member header bar, the public
// hero and the fallback logo. Since #471 (club spec REQ-041) the group "Data retention" holds the months after which a
// former participant is anonymised. Since #798 (sign-up form spec REQ-J02, B-J2) the group "Online applications" holds
// the age reference day (day and month) and the answer time, and the group "Consent texts" ends with the "Information
// for applicants" (not a consent text: up to 6000 characters, no "earlier wording"; empty uses the built-in text). Since
// #922 (parent lifts spec B-P1, REQ-LF01) the group "Parent lifts" holds the club switch; switching it off first reads
// `GET /api/lifts/impact` and asks for a confirmation naming what it closes (the route is read by URL only, so
// `club_core` imports nothing of `lifts`; without the module the confirmation shows no numbers). Since #1020 (SZSP copy
// view spec REQ-SZ01, J-SZ01) the group "PZPN certification" holds the level (not certified, green, bronze, silver,
// gold) and one tick per section of the club, "part of the certified school". Since #1848 (family invitations spec
// REQ-FI05) the group "Club" holds the days after which a family that has not joined gets its one reminder (0 = none).
// Since #1896 the group "Club" holds the organiser's legal form (not given, association, foundation, company, sole
// trader, public body, other).
import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CrudForm, type CrudField, type CrudFormGroup } from '@open-mercato/ui/backend/CrudForm'
import { ErrorMessage, LoadingMessage } from '@open-mercato/ui/backend/detail'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { apiCall, apiCallOrThrow, readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { reloadVocabulary, useClubVocabularyT } from '@vereino/ui'
import { createCrudFormError, normalizeCrudServerError } from '@open-mercato/ui/backend/utils/serverErrors'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { formatBankAccount, isVocabularyId, VOCABULARY_IDS } from '@vereino/core'
import {
  ACTIVITY_TYPES,
  APPLICATION_ANSWER_DAYS_RANGE,
  APPLICATION_INFORMATION_MAX_LENGTH,
  AVAILABLE_ORDER_SALES_DOCUMENTS,
  CALLED_UP_CHILDREN_VISIBILITY,
  OUTLINE_LIBRARY_LEVELS,
  PZPN_CERTIFICATION_LEVELS,
  COACH_SETTLEMENT_MODELS,
  COVER_CONFIRMATIONS,
  DECLARATION_KINDS,
  FORMER_PARTICIPANT_RETENTION_MONTHS_RANGE,
  INVITATION_REMINDER_DAYS_RANGE,
  ONLINE_FEE_MODES,
  ORGANISER_LEGAL_FORMS,
  TRAINING_PLAN_AUTHORS,
  OWN_ACCOUNT_MIN_AGE_RANGE,
  isOrganiserLegalForm,
  monthDayOf,
  parseMonthDay,
  timeZoneOptions,
  type ClubSettingsValues,
} from '../lib/settings'
import {
  CONSENT_TEXT_KEYS,
  CONSENT_TEXT_MAX_LENGTH,
  type ConsentTextKey,
  type ConsentTexts,
} from '../lib/consent-texts'
import { nameInitial } from '../lib/files'
import { enumOptions, errorMessage, numberOrNull, textOrNull } from './client-helpers'
import { LogoPanel } from './LogoPanel'

const SETTINGS_API = '/api/club_core/settings'
/** What switching parent lifts off closes (`lifts` module, B-P1); read by URL only. */
const LIFTS_IMPACT_API = '/api/lifts/impact'

type LiftsImpact = { openOffers: number; openRequests: number; agreedFutureLifts: number; families: number }

/** The impact of switching lifts off, or null when it cannot be read (the module absent, an error). */
async function readLiftsImpact(): Promise<LiftsImpact | null> {
  try {
    const call = await apiCall<LiftsImpact>(LIFTS_IMPACT_API)
    return call.ok && call.result ? call.result : null
  } catch {
    return null
  }
}
const LOCALES = ['pl', 'en'] as const
/** The club's sections, for the PZPN school ticks (#1020). */
const SECTIONS_API = '/api/club_core/sections?pageSize=100&sortField=name&sortDir=asc'

type SectionOption = { id: string; name: string }

/** The "not certified" choice of the level select; the API takes null for it. */
const NO_PZPN_LEVEL = 'none'
/** The "automatic" choice of the club-wide words select (#1740); the API takes null for it (the derived rule). */
const AUTO_VOCABULARY = 'auto'
/** The "not given" choice of the organiser's legal form (#1896); the API takes null for it. */
const NO_LEGAL_FORM = 'none'
const schoolSectionField = (id: string) => `pzpnSchoolSection_${id}`

type SettingsResponse = ClubSettingsValues & {
  clubName: string | null
  bankAccount: string | null
  accentColor: string | null
  logoAttachmentId: string | null
  logoUrl: string | null
  consentTexts?: ConsentTexts
  pzpnSchoolSectionIds?: string[]
  updatedAt: string | null
}

type FormValues = Record<string, unknown> & { updatedAt: string | null }

const kindField = (type: string) => `declarationKind_${type}`
/** The age reference day is one setting (`MM-DD`) edited as a day and a month. */
const REFERENCE_DAY_FIELD = 'applicationAgeReferenceDayOfMonth'
const REFERENCE_MONTH_FIELD = 'applicationAgeReferenceMonth'
const DAYS = Array.from({ length: 31 }, (_, index) => index + 1)
const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1)
const consentTextField = (key: ConsentTextKey) => `consentText_${key}`

/** The API names a too-long text `consentTexts.<key>`; the form's field is `consentText_<key>`. */
function remapConsentTextErrors(error: unknown, fallback: string): unknown {
  const normalized = normalizeCrudServerError(error)
  const fieldErrors = normalized.fieldErrors
  if (!fieldErrors) return error
  const mapped = Object.fromEntries(
    Object.entries(fieldErrors).map(([field, message]) => [
      field.startsWith('consentTexts.')
        ? consentTextField(field.slice('consentTexts.'.length) as ConsentTextKey)
        : field === 'applicationAgeReferenceDay'
          ? REFERENCE_DAY_FIELD
          : field,
      message,
    ]),
  )
  return createCrudFormError(normalized.message ?? fallback, mapped, { status: normalized.status })
}

/** The IANA zones this browser knows; empty where `Intl.supportedValuesOf` is missing (the stored zone stays listed). */
function supportedTimeZones(): string[] {
  return typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []
}

function toFormValues(settings: SettingsResponse, sections: readonly SectionOption[]): FormValues {
  const referenceDay = parseMonthDay(settings.applicationAgeReferenceDay) ?? { month: 9, day: 1 }
  const values: FormValues = {
    clubName: settings.clubName ?? '',
    shortName: settings.shortName ?? '',
    defaultLocale: settings.defaultLocale,
    timezone: settings.timezone,
    currency: settings.currency,
    ownAccountMinAge: settings.ownAccountMinAge,
    onlineFeeMode: settings.onlineFeeMode,
    onlineFeePercent: settings.onlineFeePercent,
    // Shown in major units (e.g. 1.00 PLN); stored in minor units.
    onlineFeeFixed: settings.onlineFeeFixed / 100,
    coachSettlementModel: settings.coachSettlementModel,
    showCalledUpChildren: settings.showCalledUpChildren,
    outlineLibraryMaxVisibility: settings.outlineLibraryMaxVisibility,
    trainingPlanAuthor: settings.trainingPlanAuthor,
    coachMayCancel: settings.coachMayCancel,
    coverConfirmation: settings.coverConfirmation,
    liftsEnabled: settings.liftsEnabled,
    pzpnCertificationLevel: settings.pzpnCertificationLevel ?? NO_PZPN_LEVEL,
    clubVocabulary: settings.clubVocabulary ?? AUTO_VOCABULARY,
    organiserLegalForm: settings.organiserLegalForm ?? NO_LEGAL_FORM,
    orderSalesDocument: settings.orderSalesDocument,
    formerParticipantRetentionMonths: settings.formerParticipantRetentionMonths,
    invitationReminderDays: settings.invitationReminderDays,
    [REFERENCE_DAY_FIELD]: String(referenceDay.day),
    [REFERENCE_MONTH_FIELD]: String(referenceDay.month),
    applicationAnswerDays: settings.applicationAnswerDays,
    applicationInformation: settings.applicationInformation ?? '',
    bankAccount: settings.bankAccount ? formatBankAccount(settings.bankAccount) : '',
    accentColor: settings.accentColor ?? '',
    updatedAt: settings.updatedAt,
  }
  for (const type of ACTIVITY_TYPES) values[kindField(type)] = settings.declarationKinds[type]
  for (const key of CONSENT_TEXT_KEYS) values[consentTextField(key)] = settings.consentTexts?.[key]?.text ?? ''
  const school = new Set(settings.pzpnSchoolSectionIds ?? [])
  for (const section of sections) values[schoolSectionField(section.id)] = school.has(section.id)
  return values
}

/** The PZPN fields of the payload (#1020): the level (null = not certified) and the ticked school sections. */
function pzpnPayload(values: Record<string, unknown>, sections: readonly SectionOption[]) {
  const level = values.pzpnCertificationLevel
  return {
    pzpnCertificationLevel: typeof level === 'string' && level !== NO_PZPN_LEVEL ? level : null,
    pzpnSchoolSectionIds: sections
      .filter((section) => values[schoolSectionField(section.id)] === true)
      .map((section) => section.id),
  }
}

/** The reference day as `MM-DD`; a day the month lacks (31 April, 29 February) is refused on the day field. */
function referenceDayOf(values: Record<string, unknown>, t: (key: string) => string): string {
  const day = monthDayOf(Number(values[REFERENCE_MONTH_FIELD]), Number(values[REFERENCE_DAY_FIELD]))
  if (day) return day
  const message = t('club_core.settings.errors.applicationAgeReferenceDay')
  throw createCrudFormError(message, { [REFERENCE_DAY_FIELD]: message })
}

function toPayload(values: Record<string, unknown>, t: (key: string) => string, sections: readonly SectionOption[]) {
  const declarationKinds = Object.fromEntries(ACTIVITY_TYPES.map((type) => [type, values[kindField(type)]]))
  const fixed = numberOrNull(values.onlineFeeFixed)
  const clubName = textOrNull(values.clubName)
  return {
    ...(clubName ? { clubName } : {}),
    shortName: textOrNull(values.shortName),
    defaultLocale: values.defaultLocale,
    timezone: textOrNull(values.timezone) ?? undefined,
    currency: textOrNull(values.currency)?.toUpperCase() ?? undefined,
    ownAccountMinAge: numberOrNull(values.ownAccountMinAge) ?? undefined,
    declarationKinds,
    onlineFeeMode: values.onlineFeeMode,
    onlineFeePercent: numberOrNull(values.onlineFeePercent) ?? 0,
    onlineFeeFixed: fixed === null ? 0 : Math.round(fixed * 100),
    coachSettlementModel: values.coachSettlementModel,
    showCalledUpChildren: values.showCalledUpChildren,
    outlineLibraryMaxVisibility: values.outlineLibraryMaxVisibility,
    trainingPlanAuthor: values.trainingPlanAuthor,
    coachMayCancel: values.coachMayCancel === true,
    coverConfirmation: values.coverConfirmation,
    clubVocabulary: isVocabularyId(values.clubVocabulary) ? values.clubVocabulary : null,
    organiserLegalForm: isOrganiserLegalForm(values.organiserLegalForm) ? values.organiserLegalForm : null,
    liftsEnabled: values.liftsEnabled === true,
    orderSalesDocument: values.orderSalesDocument,
    formerParticipantRetentionMonths: numberOrNull(values.formerParticipantRetentionMonths) ?? undefined,
    invitationReminderDays: numberOrNull(values.invitationReminderDays) ?? undefined,
    applicationAgeReferenceDay: referenceDayOf(values, t),
    applicationAnswerDays: numberOrNull(values.applicationAnswerDays) ?? undefined,
    // An empty text uses the built-in information of the sign-up form.
    applicationInformation: textOrNull(values.applicationInformation),
    bankAccount: textOrNull(values.bankAccount),
    accentColor: textOrNull(values.accentColor),
    ...pzpnPayload(values, sections),
    // An empty text restores the built-in one; an unchanged text keeps its "last changed" date (DD-L11).
    consentTexts: Object.fromEntries(
      CONSENT_TEXT_KEYS.map((key) => {
        const value = values[consentTextField(key)]
        return [key, typeof value === 'string' ? value : '']
      }),
    ),
  }
}

export function ClubSettingsForm() {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const queryClient = useQueryClient()
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const { data: settings, error } = useQuery({
    queryKey: ['club_core-settings'],
    queryFn: () => readApiResultOrThrow<SettingsResponse>(SETTINGS_API),
  })
  const sectionList = useQuery({
    queryKey: ['club_core-settings-sections'],
    queryFn: async () => (await readApiResultOrThrow<{ items?: SectionOption[] }>(SECTIONS_API)).items ?? [],
  })
  const sections = React.useMemo(() => sectionList.data ?? [], [sectionList.data])

  const currentTimeZone = settings?.timezone ?? null
  const consentTexts = settings?.consentTexts
  const fields = React.useMemo<CrudField[]>(() => {
    const kindOptions = enumOptions(DECLARATION_KINDS, 'club_core.settings.declarationKind', t)
    const zones = timeZoneOptions(supportedTimeZones(), currentTimeZone).map((zone) => ({ value: zone, label: zone }))
    return [
      {
        id: 'clubName',
        label: t('club_core.settings.fields.clubName'),
        type: 'text',
        maxLength: 200,
        description: t('club_core.settings.fields.clubName.description'),
        required: true,
      },
      { id: 'shortName', label: t('club_core.settings.fields.shortName'), type: 'text', maxLength: 100 },
      {
        id: 'organiserLegalForm',
        label: t('club_core.settings.fields.organiserLegalForm'),
        type: 'select',
        description: t('club_core.settings.fields.organiserLegalForm.description'),
        options: [NO_LEGAL_FORM, ...ORGANISER_LEGAL_FORMS].map((form) => ({
          value: form,
          label: t(`club_core.settings.organiserLegalForm.${form}`),
        })),
        // "Not given" is a choice of its own (null in the API), so the select needs no empty placeholder option.
        required: true,
      },
      {
        id: 'accentColor',
        label: t('club_core.settings.fields.accentColor'),
        type: 'text',
        maxLength: 7,
        placeholder: '#1b8f3a',
        description: t('club_core.settings.fields.accentColor.description'),
      },
      {
        id: 'defaultLocale',
        label: t('club_core.settings.fields.defaultLocale'),
        type: 'select',
        options: enumOptions(LOCALES, 'club_core.settings.locale', t),
        required: true,
      },
      {
        id: 'timezone',
        label: t('club_core.settings.fields.timezone'),
        type: 'select',
        options: zones,
        description: t('club_core.settings.fields.timezone.description'),
        required: true,
      },
      {
        id: 'currency',
        label: t('club_core.settings.fields.currency'),
        type: 'text',
        maxLength: 3,
        description: t('club_core.settings.fields.currency.description'),
        required: true,
      },
      {
        id: 'ownAccountMinAge',
        label: t('club_core.settings.fields.ownAccountMinAge'),
        type: 'number',
        description: t('club_core.settings.fields.ownAccountMinAge.description', OWN_ACCOUNT_MIN_AGE_RANGE),
        required: true,
      },
      {
        id: 'invitationReminderDays',
        label: t('club_core.settings.fields.invitationReminderDays'),
        type: 'number',
        description: t('club_core.settings.fields.invitationReminderDays.description', INVITATION_REMINDER_DAYS_RANGE),
        required: true,
      },
      {
        id: 'formerParticipantRetentionMonths',
        label: t('club_core.settings.fields.formerParticipantRetentionMonths'),
        type: 'number',
        description: t(
          'club_core.settings.fields.formerParticipantRetentionMonths.description',
          FORMER_PARTICIPANT_RETENTION_MONTHS_RANGE,
        ),
        required: true,
      },
      {
        id: REFERENCE_DAY_FIELD,
        label: t('club_core.settings.fields.applicationAgeReferenceDay'),
        type: 'select',
        layout: 'half',
        options: DAYS.map((day) => ({ value: String(day), label: String(day) })),
        required: true,
      },
      {
        id: REFERENCE_MONTH_FIELD,
        label: t('club_core.settings.fields.applicationAgeReferenceMonth'),
        type: 'select',
        layout: 'half',
        options: MONTHS.map((month) => ({
          value: String(month),
          label: new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(
            new Date(Date.UTC(2001, month - 1, 1)),
          ),
        })),
        description: t('club_core.settings.fields.applicationAgeReferenceDay.description'),
        required: true,
      },
      {
        id: 'applicationAnswerDays',
        label: t('club_core.settings.fields.applicationAnswerDays'),
        type: 'number',
        description: t('club_core.settings.fields.applicationAnswerDays.description', APPLICATION_ANSWER_DAYS_RANGE),
        required: true,
      },
      ...ACTIVITY_TYPES.map<CrudField>((type) => ({
        id: kindField(type),
        label: t(`club_core.settings.activityType.${type}`),
        type: 'select',
        options: kindOptions,
        required: true,
      })),
      {
        id: 'onlineFeeMode',
        label: t('club_core.settings.fields.onlineFeeMode'),
        type: 'select',
        options: enumOptions(ONLINE_FEE_MODES, 'club_core.settings.onlineFeeMode', t),
        required: true,
      },
      {
        id: 'onlineFeePercent',
        label: t('club_core.settings.fields.onlineFeePercent'),
        type: 'number',
        description: t('club_core.settings.fields.onlineFeePercent.description'),
      },
      {
        id: 'onlineFeeFixed',
        label: t('club_core.settings.fields.onlineFeeFixed'),
        type: 'number',
        description: t('club_core.settings.fields.onlineFeeFixed.description'),
      },
      {
        id: 'orderSalesDocument',
        label: t('club_core.settings.fields.orderSalesDocument'),
        type: 'select',
        options: enumOptions(AVAILABLE_ORDER_SALES_DOCUMENTS, 'club_core.settings.orderSalesDocument', t),
        description: t('club_core.settings.fields.orderSalesDocument.description'),
        required: true,
      },
      {
        id: 'bankAccount',
        label: t('club_core.settings.fields.bankAccount'),
        type: 'text',
        maxLength: 64,
        description: t('club_core.settings.fields.bankAccount.description'),
      },
      {
        id: 'coachSettlementModel',
        label: t('club_core.settings.fields.coachSettlementModel'),
        type: 'select',
        options: enumOptions(COACH_SETTLEMENT_MODELS, 'club_core.settings.coachSettlementModel', t),
        required: true,
      },
      {
        id: 'showCalledUpChildren',
        label: t('club_core.settings.fields.showCalledUpChildren'),
        type: 'select',
        options: enumOptions(CALLED_UP_CHILDREN_VISIBILITY, 'club_core.settings.showCalledUpChildren', t),
        required: true,
      },
      {
        id: 'outlineLibraryMaxVisibility',
        label: t('club_core.settings.fields.outlineLibraryMaxVisibility'),
        type: 'select',
        description: t('club_core.settings.fields.outlineLibraryMaxVisibility.description'),
        options: enumOptions(OUTLINE_LIBRARY_LEVELS, 'club_core.settings.outlineLibraryMaxVisibility', t),
        required: true,
      },
      {
        id: 'trainingPlanAuthor',
        label: t('club_core.settings.fields.trainingPlanAuthor'),
        type: 'select',
        description: t('club_core.settings.fields.trainingPlanAuthor.description'),
        options: enumOptions(TRAINING_PLAN_AUTHORS, 'club_core.settings.trainingPlanAuthor', t),
        required: true,
      },
      {
        id: 'coachMayCancel',
        label: t('club_core.settings.fields.coachMayCancel'),
        type: 'checkbox',
        description: t('club_core.settings.fields.coachMayCancel.description'),
      },
      {
        id: 'coverConfirmation',
        label: t('club_core.settings.fields.coverConfirmation'),
        type: 'select',
        description: t('club_core.settings.fields.coverConfirmation.description'),
        options: enumOptions(COVER_CONFIRMATIONS, 'club_core.settings.coverConfirmation', t),
        required: true,
      },
      {
        id: 'clubVocabulary',
        label: t('club_core.settings.fields.clubVocabulary'),
        type: 'select',
        description: t('club_core.settings.fields.clubVocabulary.description'),
        options: [
          { value: AUTO_VOCABULARY, label: t('club_core.vocabulary.auto') },
          ...VOCABULARY_IDS.map((vocabulary) => ({
            value: vocabulary,
            label: t(`club_core.vocabulary.${vocabulary}`),
          })),
        ],
        required: true,
      },
      {
        id: 'liftsEnabled',
        label: t('club_core.settings.fields.liftsEnabled'),
        type: 'checkbox',
        description: t('club_core.settings.fields.liftsEnabled.description'),
      },
      {
        id: 'pzpnCertificationLevel',
        label: t('club_core.settings.fields.pzpnCertificationLevel'),
        type: 'select',
        options: [NO_PZPN_LEVEL, ...PZPN_CERTIFICATION_LEVELS].map((level) => ({
          value: level,
          label: t(`club_core.settings.pzpnLevel.${level}`),
        })),
        description: t('club_core.settings.fields.pzpnCertificationLevel.description'),
        required: true,
      },
      ...sections.map<CrudField>((section) => ({
        id: schoolSectionField(section.id),
        label: t('club_core.settings.fields.pzpnSchoolSection', { name: section.name }),
        type: 'checkbox',
      })),
      ...CONSENT_TEXT_KEYS.map<CrudField>((key) => {
        const changedAt = consentTexts?.[key]?.changedAt
        const date = changedAt
          ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(changedAt))
          : null
        return {
          id: consentTextField(key),
          label: t(`club_core.settings.consentTexts.${key}`),
          type: 'textarea',
          rows: 3,
          maxLength: CONSENT_TEXT_MAX_LENGTH,
          showCount: true,
          placeholder: t(`club_core.settings.consentTexts.${key}.builtIn`),
          description: date
            ? t('club_core.settings.consentTexts.lastChanged', { date })
            : t('club_core.settings.consentTexts.builtInInUse'),
        }
      }),
      {
        id: 'applicationInformation',
        label: t('club_core.settings.fields.applicationInformation'),
        type: 'textarea',
        rows: 6,
        maxLength: APPLICATION_INFORMATION_MAX_LENGTH,
        showCount: true,
        description: t('club_core.settings.fields.applicationInformation.description'),
      },
    ]
  }, [t, currentTimeZone, consentTexts, locale, sections])

  const groups = React.useMemo<CrudFormGroup[]>(
    () => [
      {
        id: 'club',
        title: t('club_core.settings.groups.club'),
        column: 1,
        fields: [
          'clubName',
          'shortName',
          'organiserLegalForm',
          'accentColor',
          'defaultLocale',
          'clubVocabulary',
          'timezone',
          'currency',
          'ownAccountMinAge',
          'invitationReminderDays',
        ],
      },
      {
        id: 'declarations',
        title: t('club_core.settings.groups.declarations'),
        description: t('club_core.settings.groups.declarations.description'),
        column: 2,
        fields: ACTIVITY_TYPES.map(kindField),
      },
      {
        id: 'payments',
        title: t('club_core.settings.groups.payments'),
        column: 1,
        fields: ['onlineFeeMode', 'onlineFeePercent', 'onlineFeeFixed', 'orderSalesDocument', 'bankAccount'],
      },
      {
        id: 'staff',
        title: t('club_core.settings.groups.staff'),
        column: 2,
        fields: [
          'coachSettlementModel',
          'showCalledUpChildren',
          'coachMayCancel',
          'coverConfirmation',
          'outlineLibraryMaxVisibility',
          'trainingPlanAuthor',
        ],
      },
      {
        id: 'lifts',
        title: t('club_core.settings.groups.lifts'),
        column: 2,
        fields: ['liftsEnabled'],
      },
      {
        id: 'pzpn',
        title: t('club_core.settings.groups.pzpn'),
        description: t('club_core.settings.groups.pzpn.description'),
        column: 2,
        fields: ['pzpnCertificationLevel', ...sections.map((section) => schoolSectionField(section.id))],
      },
      {
        id: 'retention',
        title: t('club_core.settings.groups.retention'),
        description: t('club_core.settings.groups.retention.description'),
        column: 2,
        fields: ['formerParticipantRetentionMonths'],
      },
      {
        id: 'consentTexts',
        title: t('club_core.settings.groups.consentTexts'),
        description: t('club_core.settings.groups.consentTexts.description'),
        column: 1,
        fields: [...CONSENT_TEXT_KEYS.map(consentTextField), 'applicationInformation'],
      },
      {
        id: 'applications',
        title: t('club_core.settings.groups.applications'),
        description: t('club_core.settings.groups.applications.description'),
        column: 2,
        fields: [REFERENCE_DAY_FIELD, REFERENCE_MONTH_FIELD, 'applicationAnswerDays'],
      },
    ],
    [t, sections],
  )

  if (error) return <ErrorMessage label={errorMessage(error, t('club_core.settings.errors.load'))} />
  if (sectionList.error) {
    return <ErrorMessage label={errorMessage(sectionList.error, t('club_core.settings.errors.load'))} />
  }
  if (!settings || !sectionList.data) return <LoadingMessage label={t('club_core.settings.loading')} />

  return (
    <div className="flex flex-col gap-6">
      <CrudForm<FormValues>
        key={`${settings.updatedAt ?? 'defaults'}:${String(sections.length)}`}
        title={t('club_core.settings.title')}
        titleHeadingLevel={1}
        fields={fields}
        groups={groups}
        initialValues={toFormValues(settings, sections)}
        submitLabel={t('club_core.settings.save')}
        onSubmit={async (values) => {
          if (settings.liftsEnabled && values.liftsEnabled !== true) {
            const impact = await readLiftsImpact()
            const confirmed = await confirm({
              title: t('club_core.settings.liftsOff.title'),
              text: impact
                ? t('club_core.settings.liftsOff.text', {
                    open: impact.openOffers + impact.openRequests,
                    agreed: impact.agreedFutureLifts,
                    families: impact.families,
                  })
                : t('club_core.settings.liftsOff.textUnknown'),
              confirmText: t('club_core.settings.liftsOff.confirm'),
              cancelText: t('club_core.settings.liftsOff.cancel'),
              variant: 'destructive',
            })
            if (!confirmed) return
          }
          try {
            await apiCallOrThrow(
              SETTINGS_API,
              {
                method: 'PUT',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(toPayload(values, t, sections)),
              },
              { errorMessage: t('club_core.settings.errors.save') },
            )
          } catch (error: unknown) {
            throw remapConsentTextErrors(error, t('club_core.settings.errors.save'))
          }
          flash(t('club_core.settings.flash.saved'), 'success')
          // The club-wide words may have changed (#1740): the page and the next screens read them again.
          reloadVocabulary()
          await queryClient.invalidateQueries({ queryKey: ['club_core-settings'] })
        }}
      />
      {ConfirmDialogElement}
      <LogoPanel
        title={t('club_core.logo.club.title')}
        description={t('club_core.logo.club.description')}
        imageUrl={settings.logoUrl}
        initial={nameInitial(settings.shortName)}
        source={settings.logoAttachmentId ? 'club' : 'initial'}
        removable={Boolean(settings.logoAttachmentId)}
        updatedAt={settings.updatedAt}
        endpoint="/api/club_core/logo"
        canEdit
        testId="club-logo"
        onChanged={async () => {
          await queryClient.invalidateQueries({ queryKey: ['club_core-settings'] })
        }}
      />
    </div>
  )
}

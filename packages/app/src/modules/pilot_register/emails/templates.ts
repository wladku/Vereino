// The e-mail templates of `pilot_register` (pilot register spec *Events, Jobs, Notifications* → notification
// `pilot_register.pilot_ending` and the operator e-mail, REQ-PR08, DD-PR08; #995). Both transactional (`optOut:
// 'never'`), sent by the daily job in the club's scope:
// - `pilot_register.pilot_ending` to the club administrators (with its in-app twin): when the free pilot ends, what to
//   decide and whom to contact; in the club's language.
// - `pilot_register.operator_pilot_ending` to `VEREINO_OPERATOR_EMAIL` (a bare address, e-mail only): the club, the end
//   date and the latest count and tier ("—" until the monthly snapshot of phase 2 exists). No person's name.
// Phase 4 (#1027), only while the lapse switch is on:
// - `pilot_register.pilot_lapse` to the club administrators (with its in-app twin): the grace start, the read-only
//   start, and 30 and 7 days before the deletion date; in the club's language.
// - `pilot_register.operator_pilot_lapse` to `VEREINO_OPERATOR_EMAIL`: the same steps with the club, its dates and the
//   `delete-club` dry run to start from. No person's name.
// On the dispatch worker's import graph: no `.tsx`.
import * as React from 'react'
import { z } from 'zod'
import type { TranslateWithFallbackFn } from '@open-mercato/shared/lib/i18n/translate'
import { calendarDateSchema, defineEmailTemplate, type EmailRenderContext } from '@/modules/foundation'
import { LAPSE_NOTICES, type LapseNotice } from '../lib/lapse'
import { REMINDER_DAYS } from '../lib/reminders'

const h = React.createElement

export const PILOT_ENDING_TEMPLATE = 'pilot_register.pilot_ending'
export const OPERATOR_PILOT_ENDING_TEMPLATE = 'pilot_register.operator_pilot_ending'
export const PILOT_LAPSE_TEMPLATE = 'pilot_register.pilot_lapse'
export const OPERATOR_PILOT_LAPSE_TEMPLATE = 'pilot_register.operator_pilot_lapse'

/** Where the administrator reads the dates (the club settings' "Pilot" section). */
export const CLUB_SETTINGS_PATH = '/backend/club/settings'

const daysSchema = z.union([z.literal(REMINDER_DAYS[0]), z.literal(REMINDER_DAYS[1])])

export const pilotEndingParams = z
  .object({
    endDate: calendarDateSchema,
    days: daysSchema,
    firstPaidMonth: calendarDateSchema.nullable(),
    contactEmail: z.email().nullable(),
  })
  .strict()
export type PilotEndingParams = z.output<typeof pilotEndingParams>

export const operatorPilotEndingParams = z
  .object({
    clubName: z.string().min(1).max(200),
    clubSlug: z.string().max(100).nullable(),
    endDate: calendarDateSchema,
    days: daysSchema,
    latestCount: z.number().int().min(0).nullable(),
    latestTier: z.string().max(40).nullable(),
  })
  .strict()
export type OperatorPilotEndingParams = z.output<typeof operatorPilotEndingParams>

/** A calendar date in the recipient's language (`14 kwietnia 2027`, `April 14, 2027`). */
export function formatCalendarDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))
}

/** A first paid month in the recipient's language (`maj 2027`, `May 2027`). */
export function formatMonth(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  )
}

function clubLines(t: TranslateWithFallbackFn, params: PilotEndingParams, ctx: EmailRenderContext): string[] {
  const date = formatCalendarDate(params.endDate, ctx.locale)
  return [
    t('pilot_register.email.pilotEnding.lead', 'The free pilot of {club} ends on {date}.', {
      club: ctx.clubName,
      date,
    }),
    t(
      'pilot_register.email.pilotEnding.decide',
      'To keep using Vereino after that, tell us by then that the club continues; the monthly fee starts in {month}.',
      { month: params.firstPaidMonth ? formatMonth(params.firstPaidMonth, ctx.locale) : '—' },
    ),
    params.contactEmail
      ? t('pilot_register.email.pilotEnding.contact', 'Contact: {email}', { email: params.contactEmail })
      : t('pilot_register.email.pilotEnding.noContact', 'Reply to the person who set up Vereino for your club.'),
    t('pilot_register.email.pilotEnding.nothingChanges', 'Nothing in your club changes or is deleted on that day.'),
  ]
}

export const pilotEnding = defineEmailTemplate<PilotEndingParams>({
  id: PILOT_ENDING_TEMPLATE,
  notificationType: PILOT_ENDING_TEMPLATE,
  optOut: 'never',
  params: pilotEndingParams,
  subject: (t, params, ctx) =>
    t(`pilot_register.email.pilotEnding.subject${String(params.days)}`, 'Your Vereino pilot ends on {date}', {
      date: formatCalendarDate(params.endDate, ctx.locale),
    }),
  preheader: (t, params, ctx) => clubLines(t, params, ctx)[0],
  body: (t, params, ctx) =>
    h(
      'div',
      null,
      ...clubLines(t, params, ctx).map((line, index) =>
        h('p', { key: `l${String(index)}`, style: { margin: '0 0 12px' } }, line),
      ),
    ),
  text: (t, params, ctx) => clubLines(t, params, ctx).join('\n\n'),
  actionLabel: (t) => t('pilot_register.email.pilotEnding.action', 'Open the club settings'),
  link: () => CLUB_SETTINGS_PATH,
  inAppLink: () => CLUB_SETTINGS_PATH,
})

function operatorLines(
  t: TranslateWithFallbackFn,
  params: OperatorPilotEndingParams,
  ctx: EmailRenderContext,
): string[] {
  const club = params.clubSlug ? `${params.clubName} (${params.clubSlug})` : params.clubName
  return [
    t('pilot_register.email.operatorPilotEnding.lead', 'The pilot of {club} ends on {date} ({days} days left).', {
      club,
      date: formatCalendarDate(params.endDate, ctx.locale),
      days: params.days,
    }),
    t('pilot_register.email.operatorPilotEnding.count', 'Latest count: {count} · tier: {tier}', {
      count: params.latestCount === null ? '—' : params.latestCount,
      tier: params.latestTier ?? '—',
    }),
    t(
      'pilot_register.email.operatorPilotEnding.next',
      'Record the decision in the pilot register: mark as paid, extend or mark as ended.',
    ),
  ]
}

export const operatorPilotEnding = defineEmailTemplate<OperatorPilotEndingParams>({
  id: OPERATOR_PILOT_ENDING_TEMPLATE,
  notificationType: OPERATOR_PILOT_ENDING_TEMPLATE,
  optOut: 'never',
  params: operatorPilotEndingParams,
  subject: (t, params, ctx) =>
    t('pilot_register.email.operatorPilotEnding.subject', 'Pilot ends: {club} on {date}', {
      club: params.clubName,
      date: formatCalendarDate(params.endDate, ctx.locale),
    }),
  preheader: (t, params, ctx) => operatorLines(t, params, ctx)[0],
  body: (t, params, ctx) =>
    h(
      'div',
      null,
      ...operatorLines(t, params, ctx).map((line, index) =>
        h('p', { key: `l${String(index)}`, style: { margin: '0 0 12px' } }, line),
      ),
    ),
  text: (t, params, ctx) => operatorLines(t, params, ctx).join('\n\n'),
  actionLabel: (t) => t('pilot_register.email.operatorPilotEnding.action', 'Open the pilot register'),
  link: () => '/backend/operator/pilots',
})

// ---------------------------------------------------------------------------------------------------------------------
// Phase 4: the lapse notices (#1027)

const noticeSchema = z.enum(LAPSE_NOTICES)

export const pilotLapseParams = z
  .object({
    notice: noticeSchema,
    endDate: calendarDateSchema,
    readOnlyFrom: calendarDateSchema,
    deletionDate: calendarDateSchema,
    contactEmail: z.email().nullable(),
  })
  .strict()
export type PilotLapseParams = z.output<typeof pilotLapseParams>

export const operatorPilotLapseParams = z
  .object({
    notice: noticeSchema,
    clubName: z.string().min(1).max(200),
    clubSlug: z.string().max(100).nullable(),
    endDate: calendarDateSchema,
    readOnlyFrom: calendarDateSchema,
    deletionDate: calendarDateSchema,
  })
  .strict()
export type OperatorPilotLapseParams = z.output<typeof operatorPilotLapseParams>

const LAPSE_LEADS: Record<LapseNotice, string> = {
  grace:
    'The free pilot of {club} ended on {end} without a decision. From {readOnlyFrom} the club becomes read-only: its administrators can still read and export its data, coaches and parents lose access.',
  read_only:
    'From today {club} is read-only: its administrators can read and export the club’s data until {deletion}; coaches and parents no longer have access.',
  del30: 'The data of {club} may be deleted from {deletion}, in 30 days. Export it from the club settings before then.',
  del7: 'The data of {club} may be deleted from {deletion}, in 7 days. Export it from the club settings before then.',
}

function lapseLines(t: TranslateWithFallbackFn, params: PilotLapseParams, ctx: EmailRenderContext): string[] {
  const dates = {
    club: ctx.clubName,
    end: formatCalendarDate(params.endDate, ctx.locale),
    readOnlyFrom: formatCalendarDate(params.readOnlyFrom, ctx.locale),
    deletion: formatCalendarDate(params.deletionDate, ctx.locale),
  }
  return [
    t(`pilot_register.email.pilotLapse.lead.${params.notice}`, LAPSE_LEADS[params.notice], dates),
    t(
      'pilot_register.email.pilotLapse.restore',
      'To keep using Vereino, tell us that the club continues: full access comes back at once.',
    ),
    params.contactEmail
      ? t('pilot_register.email.pilotEnding.contact', 'Contact: {email}', { email: params.contactEmail })
      : t('pilot_register.email.pilotEnding.noContact', 'Reply to the person who set up Vereino for your club.'),
    t(
      'pilot_register.email.pilotLapse.noAutomaticDeletion',
      'Nothing is deleted automatically: the data is removed only by hand, after the date above.',
    ),
  ]
}

export const pilotLapse = defineEmailTemplate<PilotLapseParams>({
  id: PILOT_LAPSE_TEMPLATE,
  notificationType: PILOT_LAPSE_TEMPLATE,
  optOut: 'never',
  params: pilotLapseParams,
  subject: (t, params, ctx) =>
    t(`pilot_register.email.pilotLapse.subject.${params.notice}`, 'Your Vereino pilot has ended: {club}', {
      club: ctx.clubName,
      readOnlyFrom: formatCalendarDate(params.readOnlyFrom, ctx.locale),
      deletion: formatCalendarDate(params.deletionDate, ctx.locale),
    }),
  preheader: (t, params, ctx) => lapseLines(t, params, ctx)[0],
  body: (t, params, ctx) =>
    h(
      'div',
      null,
      ...lapseLines(t, params, ctx).map((line, index) =>
        h('p', { key: `l${String(index)}`, style: { margin: '0 0 12px' } }, line),
      ),
    ),
  text: (t, params, ctx) => lapseLines(t, params, ctx).join('\n\n'),
  actionLabel: (t) => t('pilot_register.email.pilotEnding.action', 'Open the club settings'),
  link: () => CLUB_SETTINGS_PATH,
  inAppLink: () => CLUB_SETTINGS_PATH,
})

function operatorLapseLines(
  t: TranslateWithFallbackFn,
  params: OperatorPilotLapseParams,
  ctx: EmailRenderContext,
): string[] {
  const club = params.clubSlug ? `${params.clubName} (${params.clubSlug})` : params.clubName
  return [
    t(`pilot_register.email.operatorPilotLapse.lead.${params.notice}`, 'Lapse of {club}: {step}', {
      club,
      step: params.notice,
    }),
    t(
      'pilot_register.email.operatorPilotLapse.dates',
      'Pilot ended {end} · read-only from {readOnlyFrom} · due for deletion from {deletion}',
      {
        end: formatCalendarDate(params.endDate, ctx.locale),
        readOnlyFrom: formatCalendarDate(params.readOnlyFrom, ctx.locale),
        deletion: formatCalendarDate(params.deletionDate, ctx.locale),
      },
    ),
    t(
      'pilot_register.email.operatorPilotLapse.next',
      'Nothing is deleted automatically. Mark as paid or extend to restore access; after the deletion date run `yarn mercato club_core delete-club --slug {slug} --dry-run` first.',
      { slug: params.clubSlug ?? '—' },
    ),
  ]
}

export const operatorPilotLapse = defineEmailTemplate<OperatorPilotLapseParams>({
  id: OPERATOR_PILOT_LAPSE_TEMPLATE,
  notificationType: OPERATOR_PILOT_LAPSE_TEMPLATE,
  optOut: 'never',
  params: operatorPilotLapseParams,
  subject: (t, params) =>
    t(`pilot_register.email.operatorPilotLapse.subject.${params.notice}`, 'Pilot lapse: {club}', {
      club: params.clubName,
    }),
  preheader: (t, params, ctx) => operatorLapseLines(t, params, ctx)[0],
  body: (t, params, ctx) =>
    h(
      'div',
      null,
      ...operatorLapseLines(t, params, ctx).map((line, index) =>
        h('p', { key: `l${String(index)}`, style: { margin: '0 0 12px' } }, line),
      ),
    ),
  text: (t, params, ctx) => operatorLapseLines(t, params, ctx).join('\n\n'),
  actionLabel: (t) => t('pilot_register.email.operatorPilotEnding.action', 'Open the pilot register'),
  link: () => '/backend/operator/pilots',
})

// The e-mail templates of `pilot_register` (pilot register spec *Events, Jobs, Notifications* → notification
// `pilot_register.pilot_ending` and the operator e-mail, REQ-PR08, DD-PR08; #995). Both transactional (`optOut:
// 'never'`), sent by the daily job in the club's scope:
// - `pilot_register.pilot_ending` to the club administrators (with its in-app twin): when the free pilot ends, what to
//   decide and whom to contact; in the club's language.
// - `pilot_register.operator_pilot_ending` to `VEREINO_OPERATOR_EMAIL` (a bare address, e-mail only): the club, the end
//   date and the latest count and tier ("—" until the monthly snapshot of phase 2 exists). No person's name.
// On the dispatch worker's import graph: no `.tsx`.
import * as React from 'react'
import { z } from 'zod'
import type { TranslateWithFallbackFn } from '@open-mercato/shared/lib/i18n/translate'
import { calendarDateSchema, defineEmailTemplate, type EmailRenderContext } from '@/modules/foundation'
import { REMINDER_DAYS } from '../lib/reminders'

const h = React.createElement

export const PILOT_ENDING_TEMPLATE = 'pilot_register.pilot_ending'
export const OPERATOR_PILOT_ENDING_TEMPLATE = 'pilot_register.operator_pilot_ending'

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

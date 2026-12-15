// The operator's e-mail templates of `pilot_register` (pilot register spec *Events, Jobs, Notifications*, REQ-PR08,
// DD-PR08; #995, #1027). Both transactional (`optOut: 'never'`), sent by the daily job in the club's scope to
// `VEREINO_OPERATOR_EMAIL` (a bare address, e-mail only), with no person's name:
// - `pilot_register.operator_pilot_ending`: the club, the end date and the latest count and tier;
// - `pilot_register.operator_pilot_lapse` (only while the lapse switch is on): the lapse steps with the club, its dates
//   and the `delete-club` dry run to start from.
// The club administrators' e-mails moved to `club_core` with the club access state (#1529).
// On the dispatch worker's import graph: no `.tsx`.
import * as React from 'react'
import { z } from 'zod'
import type { TranslateWithFallbackFn } from '@open-mercato/shared/lib/i18n/translate'
import { calendarDateSchema, defineEmailTemplate, type EmailRenderContext } from '@/modules/foundation'
import { LAPSE_NOTICES } from '../lib/lapse'
import { REMINDER_DAYS } from '../lib/reminders'

const h = React.createElement

export const OPERATOR_PILOT_ENDING_TEMPLATE = 'pilot_register.operator_pilot_ending'
export const OPERATOR_PILOT_LAPSE_TEMPLATE = 'pilot_register.operator_pilot_lapse'

const daysSchema = z.union([z.literal(REMINDER_DAYS[0]), z.literal(REMINDER_DAYS[1])])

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

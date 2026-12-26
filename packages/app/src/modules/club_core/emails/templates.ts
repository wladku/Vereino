// The e-mail templates of the club access state (club access state spec *Events, Jobs, Notifications*, REQ-AS03,
// DD-AS04, DD-AS08; #1529), both transactional (`optOut: 'never'`), sent to the club administrators in the club's
// language by `club_core.access_state.set`, each with its in-app twin (`notifications.ts`):
// - `club_core.access_ending`: the term ends on a date, what to decide and whom to contact (`end − 30`, `end − 7`);
// - `club_core.access_restricted`: the grace start, the read-only start, 30 and 7 days before the deletion date, of a
//   club whose pilot ended;
// - `club_core.access_payment_overdue`: the same four notices of a club restricted for an overdue payment (#1953): no
//   term end, no amounts, its own in-app type so the title names the cause.
// Texts and parameters are the pilot register's club e-mails unchanged (REQ-PR08, REQ-PR12). The old ids
// `pilot_register.pilot_ending` and `pilot_register.pilot_lapse` stay registered with the same rendering, so a dispatch
// enqueued before the switch-over is still sent and a stored in-app notice still renders (DD-AS08).
// On the dispatch worker's import graph: no `.tsx`.
import * as React from 'react'
import { z } from 'zod'
import type { TranslateWithFallbackFn } from '@open-mercato/shared/lib/i18n/translate'
import {
  calendarDateSchema,
  defineEmailTemplate,
  type EmailRenderContext,
  type EmailTemplate,
} from '@/modules/foundation'
import { RESTRICTION_NOTICES, type RestrictionNotice } from '../lib/access-notices'

const h = React.createElement

export const ACCESS_ENDING_TEMPLATE = 'club_core.access_ending'
export const ACCESS_RESTRICTED_TEMPLATE = 'club_core.access_restricted'
export const ACCESS_PAYMENT_OVERDUE_TEMPLATE = 'club_core.access_payment_overdue'
/** The old ids of the same e-mails (stored notifications and dispatches enqueued before #1529). */
export const LEGACY_ACCESS_ENDING_TEMPLATE = 'pilot_register.pilot_ending'
export const LEGACY_ACCESS_RESTRICTED_TEMPLATE = 'pilot_register.pilot_lapse'

/** Where the administrator reads the dates (the club settings' access section). */
export const CLUB_SETTINGS_PATH = '/backend/club/settings'

export const accessEndingParams = z
  .object({
    endDate: calendarDateSchema,
    days: z.union([z.literal(30), z.literal(7)]),
    firstPaidMonth: calendarDateSchema.nullable(),
    contactEmail: z.email().nullable(),
  })
  .strict()
export type AccessEndingParams = z.output<typeof accessEndingParams>

export const accessRestrictedParams = z
  .object({
    notice: z.enum(RESTRICTION_NOTICES),
    /** The term end of a pilot that ended; null for an overdue payment, whose texts name no term end. */
    endDate: calendarDateSchema.nullable(),
    readOnlyFrom: calendarDateSchema,
    deletionDate: calendarDateSchema,
    contactEmail: z.email().nullable(),
  })
  .strict()
export type AccessRestrictedParams = z.output<typeof accessRestrictedParams>

/** A calendar date in the recipient's language (`14 kwietnia 2027`, `April 14, 2027`). */
export function formatCalendarDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))
}

/** A month in the recipient's language (`maj 2027`, `May 2027`). */
export function formatMonth(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  )
}

function contactLine(t: TranslateWithFallbackFn, contactEmail: string | null): string {
  return contactEmail
    ? t('club_core.access.email.ending.contact', 'Contact: {email}', { email: contactEmail })
    : t('club_core.access.email.ending.noContact', 'Reply to the person who set up Vereino for your club.')
}

function paragraphs(lines: string[]) {
  return h(
    'div',
    null,
    ...lines.map((line, index) => h('p', { key: `l${String(index)}`, style: { margin: '0 0 12px' } }, line)),
  )
}

function endingLines(t: TranslateWithFallbackFn, params: AccessEndingParams, ctx: EmailRenderContext): string[] {
  const date = formatCalendarDate(params.endDate, ctx.locale)
  return [
    t('club_core.access.email.ending.lead', 'The free pilot of {club} ends on {date}.', { club: ctx.clubName, date }),
    t(
      'club_core.access.email.ending.decide',
      'To keep using Vereino after that, tell us by then that the club continues; the monthly fee starts in {month}.',
      { month: params.firstPaidMonth ? formatMonth(params.firstPaidMonth, ctx.locale) : '—' },
    ),
    contactLine(t, params.contactEmail),
    t('club_core.access.email.ending.nothingChanges', 'Nothing in your club changes or is deleted on that day.'),
  ]
}

function endingTemplate(id: string): EmailTemplate<AccessEndingParams> {
  return defineEmailTemplate<AccessEndingParams>({
    id,
    notificationType: id,
    optOut: 'never',
    params: accessEndingParams,
    subject: (t, params, ctx) =>
      t(`club_core.access.email.ending.subject${String(params.days)}`, 'Your Vereino pilot ends on {date}', {
        date: formatCalendarDate(params.endDate, ctx.locale),
      }),
    preheader: (t, params, ctx) => endingLines(t, params, ctx)[0],
    body: (t, params, ctx) => paragraphs(endingLines(t, params, ctx)),
    text: (t, params, ctx) => endingLines(t, params, ctx).join('\n\n'),
    actionLabel: (t) => t('club_core.access.email.ending.action', 'Open the club settings'),
    link: () => CLUB_SETTINGS_PATH,
    inAppLink: () => CLUB_SETTINGS_PATH,
  })
}

type RestrictedTexts = {
  /** The i18n key prefix of the texts. */
  prefix: string
  leads: Record<RestrictionNotice, string>
  subjects: Record<RestrictionNotice, string>
  restore: string
}

const PILOT_ENDED_LEADS: Record<RestrictionNotice, string> = {
  grace:
    'The free pilot of {club} ended on {end} without a decision. From {readOnlyFrom} the club becomes read-only: its administrators can still read and export its data, coaches and parents lose access.',
  read_only:
    'From today {club} is read-only: its administrators can read and export the club’s data until {deletion}; coaches and parents no longer have access.',
  del30: 'The data of {club} may be deleted from {deletion}, in 30 days. Export it from the club settings before then.',
  del7: 'The data of {club} may be deleted from {deletion}, in 7 days. Export it from the club settings before then.',
}

const PILOT_ENDED_TEXTS: RestrictedTexts = {
  prefix: 'club_core.access.email.restricted',
  leads: PILOT_ENDED_LEADS,
  subjects: {
    grace: 'Your Vereino pilot has ended: {club} becomes read-only on {readOnlyFrom}',
    read_only: '{club} is read-only in Vereino from today',
    del30: '{club}: data may be deleted from {deletion} (30 days)',
    del7: '{club}: data may be deleted from {deletion} (7 days)',
  },
  restore: 'To keep using Vereino, tell us that the club continues: full access comes back at once.',
}

const PAYMENT_OVERDUE_TEXTS: RestrictedTexts = {
  prefix: 'club_core.access.email.paymentOverdue',
  leads: {
    grace:
      'A payment for {club} in Vereino is overdue. From {readOnlyFrom} the club becomes read-only: its administrators can still read and export its data, coaches and parents lose access.',
    read_only:
      'Because of an overdue payment, {club} is read-only from today: its administrators can read and export the club’s data until {deletion}; coaches and parents no longer have access.',
    del30: PILOT_ENDED_LEADS.del30,
    del7: PILOT_ENDED_LEADS.del7,
  },
  subjects: {
    grace: 'Overdue payment: {club} becomes read-only on {readOnlyFrom}',
    read_only: '{club} is read-only in Vereino from today (overdue payment)',
    del30: '{club}: data may be deleted from {deletion} (30 days)',
    del7: '{club}: data may be deleted from {deletion} (7 days)',
  },
  restore: 'Full access comes back as soon as the overdue payment is recorded.',
}

function restrictedLines(
  t: TranslateWithFallbackFn,
  texts: RestrictedTexts,
  params: AccessRestrictedParams,
  ctx: EmailRenderContext,
): string[] {
  const dates = {
    club: ctx.clubName,
    end: params.endDate ? formatCalendarDate(params.endDate, ctx.locale) : '—',
    readOnlyFrom: formatCalendarDate(params.readOnlyFrom, ctx.locale),
    deletion: formatCalendarDate(params.deletionDate, ctx.locale),
  }
  return [
    t(`${texts.prefix}.lead.${params.notice}`, texts.leads[params.notice], dates),
    t(`${texts.prefix}.restore`, texts.restore),
    contactLine(t, params.contactEmail),
    t(
      'club_core.access.email.restricted.noAutomaticDeletion',
      'Nothing is deleted automatically: the data is removed only by hand, after the date above.',
    ),
  ]
}

function restrictedTemplate(id: string, texts: RestrictedTexts): EmailTemplate<AccessRestrictedParams> {
  return defineEmailTemplate<AccessRestrictedParams>({
    id,
    notificationType: id,
    optOut: 'never',
    params: accessRestrictedParams,
    subject: (t, params, ctx) =>
      t(`${texts.prefix}.subject.${params.notice}`, texts.subjects[params.notice], {
        club: ctx.clubName,
        readOnlyFrom: formatCalendarDate(params.readOnlyFrom, ctx.locale),
        deletion: formatCalendarDate(params.deletionDate, ctx.locale),
      }),
    preheader: (t, params, ctx) => restrictedLines(t, texts, params, ctx)[0],
    body: (t, params, ctx) => paragraphs(restrictedLines(t, texts, params, ctx)),
    text: (t, params, ctx) => restrictedLines(t, texts, params, ctx).join('\n\n'),
    actionLabel: (t) => t('club_core.access.email.ending.action', 'Open the club settings'),
    link: () => CLUB_SETTINGS_PATH,
    inAppLink: () => CLUB_SETTINGS_PATH,
  })
}

export const accessEnding = endingTemplate(ACCESS_ENDING_TEMPLATE)
export const accessRestricted = restrictedTemplate(ACCESS_RESTRICTED_TEMPLATE, PILOT_ENDED_TEXTS)
export const accessPaymentOverdue = restrictedTemplate(ACCESS_PAYMENT_OVERDUE_TEMPLATE, PAYMENT_OVERDUE_TEXTS)
export const legacyAccessEnding = endingTemplate(LEGACY_ACCESS_ENDING_TEMPLATE)
export const legacyAccessRestricted = restrictedTemplate(LEGACY_ACCESS_RESTRICTED_TEMPLATE, PILOT_ENDED_TEXTS)

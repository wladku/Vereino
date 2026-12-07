// The e-mail templates of `facilities` (foundation III P-31; facilities spec DD-44, the *Events, Jobs* rows of the
// request e-mails, J-007; #125): the confirmation link of an online request and the requester's decision e-mails —
// approved (amount, account, deadlines), rejected (reason), expired, superseded by a club booking. All go to the bare
// address the guest typed (no person record), in the form's language, with `optOut: 'never'` (answers to the guest's
// own request). The raw token reaches the verification template only through the delivery's secret
// (`ctx.secrets.token`, DD-44) and becomes the button's link; it is never a param. The params are encrypted at rest in
// the dispatch outbox. The renter's e-mails (facilities parity spec REQ-R17; #286) — the summary of a staff entry, the
// "moved" and the "cancelled" e-mail — and the approval carry the cancellation link the same way (the delivery's
// secret). On the dispatch worker's import graph, so it imports no `.tsx` and nothing of `@vereino/ui`
// (lesson `worker-runtime-imports-and-notification-strategies`).
import * as React from 'react'
import { z } from 'zod'
import type { TranslateWithFallbackFn } from '@open-mercato/shared/lib/i18n/translate'
import { formatBankAccount } from '@vereino/core'
import { defineEmailTemplate, type EmailRenderContext } from '@/modules/foundation'
import { rentalCancelPath, type CancelledOutcome } from '../lib/rental-links'
import { formatAmount, formatInstant, formatSlot } from '../lib/requests'
import { RENTALS_TO_MOVE_HREF, RESCHEDULE_ENTRY_LIMIT, rescheduleStaffHref } from '../lib/reschedule-notice'

const h = React.createElement

/** The notification type every request e-mail declares; a bare address gets no in-app delivery. */
export const REQUEST_UPDATE_NOTIFICATION = 'facilities.rental_request_update'

const slotParams = {
  rentalId: z.uuid(),
  placeName: z.string().min(1).max(200),
  startsAt: z.iso.datetime({ offset: true }),
  endsAt: z.iso.datetime({ offset: true }),
  timeZone: z.string().min(1).max(64),
}

type SlotParams = { placeName: string; startsAt: string; endsAt: string; timeZone: string }

function slotOf(params: SlotParams, ctx: EmailRenderContext): string {
  return formatSlot(new Date(params.startsAt), new Date(params.endsAt), params.timeZone, ctx.locale)
}

/** The path of the confirmation page P-05 (the token in the path of the page, posted in the body of the API call). */
export function requestVerifyPath(clubSlug: string, token: string): string {
  return `/p/${encodeURIComponent(clubSlug)}/requests/verify/${encodeURIComponent(token)}`
}

/** The club's public facilities (P-03), the decision e-mails' button; none while the club has no public slug. */
function placesPath(params: { clubSlug: string | null }): string | null {
  return params.clubSlug ? `/p/${encodeURIComponent(params.clubSlug)}/places` : null
}

function paragraphs(lead: string, lines: ReadonlyArray<string | null>) {
  return h(
    'div',
    null,
    h('p', { style: { margin: '0 0 12px', fontWeight: 600 } }, lead),
    ...lines
      .filter((line): line is string => line !== null)
      .map((line, index) => h('p', { key: String(index), style: { margin: '0 0 8px' } }, line)),
  )
}

function plainText(lead: string, lines: ReadonlyArray<string | null>): string {
  return [lead, '', ...lines.filter((line): line is string => line !== null)].join('\n')
}

// --- The confirmation link (P-04 → P-05) ---

const verificationParams = z
  .object({
    ...slotParams,
    clubSlug: z.string().min(1).max(120),
    amount: z.number().int().nullable(),
    currency: z.string().length(3),
  })
  .strict()

export type RequestVerificationParams = z.output<typeof verificationParams>

function verificationCopy(t: TranslateWithFallbackFn, params: RequestVerificationParams, ctx: EmailRenderContext) {
  const values = { place: params.placeName, slot: slotOf(params, ctx) }
  return {
    subject: t('facilities.email.requestVerification.subject', 'Confirm your booking request: {place}', values),
    lead: t(
      'facilities.email.requestVerification.lead',
      'Confirm your request for {place}, {slot}, within 1 hour using the button below.',
      values,
    ),
    lines: [
      params.amount === null
        ? null
        : t('facilities.email.requestVerification.amount', 'Indicative amount: {amount}', {
            amount: formatAmount(params.amount, params.currency, ctx.locale),
          }),
      t(
        'facilities.email.requestVerification.approval',
        "The request is valid only after the administrator's approval. Without confirmation it is deleted after 1 hour.",
      ),
    ],
  }
}

/** `facilities.request_verification`: the 1-hour link to `/p/<club>/requests/verify/<token>` (DD-44). */
export const requestVerificationTemplate = defineEmailTemplate<RequestVerificationParams>({
  id: 'facilities.request_verification',
  notificationType: REQUEST_UPDATE_NOTIFICATION,
  optOut: 'never',
  params: verificationParams,
  subject: (t, params, ctx) => verificationCopy(t, params, ctx).subject,
  preheader: (t, params, ctx) => verificationCopy(t, params, ctx).lead,
  body: (t, params, ctx) => {
    const copy = verificationCopy(t, params, ctx)
    return paragraphs(copy.lead, copy.lines)
  },
  text: (t, params, ctx) => {
    const copy = verificationCopy(t, params, ctx)
    return plainText(copy.lead, copy.lines)
  },
  actionLabel: (t) => t('facilities.email.requestVerification.action', 'Confirm the request'),
  link: (params, ctx) =>
    typeof ctx.secrets.token === 'string' ? requestVerifyPath(params.clubSlug, ctx.secrets.token) : null,
})

// --- The decision e-mails (B-25, the expiry job, a club booking) ---

const decisionBase = { ...slotParams, clubSlug: z.string().min(1).max(120).nullable() }

/**
 * The terms of a booking (the approval, the renter's summary and the "moved" e-mail; #125, #286): the amount, the
 * payee's account, the deadlines, the club's rules and the cancellation link — or the club's phone when there is no
 * link. `rulesUrl` and `clubPhone` are optional so the approval e-mails queued before #286 still render.
 */
const bookingTerms = {
  amount: z.number().int(),
  currency: z.string().length(3),
  payeeName: z.string().max(200).nullable(),
  bankAccount: z.string().max(64).nullable(),
  paymentDeadline: z.iso.datetime({ offset: true }).nullable(),
  cancellationDeadline: z.iso.datetime({ offset: true }).nullable(),
  rulesUrl: z.string().max(2000).nullable().optional(),
  clubPhone: z.string().max(64).nullable().optional(),
}

type BookingTermsParams = SlotParams & {
  clubSlug: string | null
  amount: number
  currency: string
  payeeName: string | null
  bankAccount: string | null
  paymentDeadline: string | null
  cancellationDeadline: string | null
  rulesUrl?: string | null
  clubPhone?: string | null
}

/** The renter's cancellation page (J-R06): only with the delivery's secret token and the club's public slug. */
function cancelLink(params: { clubSlug: string | null }, ctx: EmailRenderContext): string | null {
  return typeof ctx.secrets.token === 'string' && params.clubSlug
    ? rentalCancelPath(params.clubSlug, ctx.secrets.token)
    : null
}

function termLines(
  t: TranslateWithFallbackFn,
  params: BookingTermsParams,
  ctx: EmailRenderContext,
): Array<string | null> {
  const at = (iso: string) => formatInstant(new Date(iso), params.timeZone, ctx.locale)
  const deadline = params.cancellationDeadline ? at(params.cancellationDeadline) : null
  return [
    t('facilities.email.requestApproved.amount', 'Amount to pay: {amount}', {
      amount: formatAmount(params.amount, params.currency, ctx.locale),
    }),
    params.bankAccount
      ? t('facilities.email.requestApproved.account', 'Transfer to: {payee}, account {account}', {
          payee: params.payeeName ?? ctx.clubName,
          account: formatBankAccount(params.bankAccount),
        })
      : t('facilities.email.requestApproved.noAccount', 'The club will send you the account number for the transfer.'),
    params.paymentDeadline
      ? t('facilities.email.requestApproved.paymentDeadline', 'Pay by: {date}', { date: at(params.paymentDeadline) })
      : null,
    deadline
      ? t('facilities.email.requestApproved.cancellationDeadline', 'Free cancellation until: {date}', {
          date: deadline,
        })
      : null,
    params.rulesUrl
      ? t('facilities.email.rental.rules', 'The rules of the facility: {url}', { url: params.rulesUrl })
      : null,
    cancelLink(params, ctx)
      ? t(
          'facilities.email.rental.cancelLink',
          'To cancel, use the button below. A cancellation after the free cancellation deadline forfeits the payment.',
        )
      : params.clubPhone
        ? t('facilities.email.rental.cancelPhone', 'To cancel, call the club: {phone}', { phone: params.clubPhone })
        : t('facilities.email.rental.cancelContact', 'To cancel, contact the club.'),
  ]
}

const approvedParams = z.object({ ...decisionBase, ...bookingTerms }).strict()

export type RequestApprovedParams = z.output<typeof approvedParams>

function approvedCopy(t: TranslateWithFallbackFn, params: RequestApprovedParams, ctx: EmailRenderContext) {
  const values = { place: params.placeName, slot: slotOf(params, ctx) }
  return {
    subject: t('facilities.email.requestApproved.subject', 'Booking approved: {place}, {slot}', values),
    lead: t('facilities.email.requestApproved.lead', 'Your booking of {place}, {slot}, has been approved.', values),
    lines: termLines(t, params, ctx),
  }
}

const cancelActionLabel = (t: TranslateWithFallbackFn, params: { clubSlug: string | null }, ctx: EmailRenderContext) =>
  cancelLink(params, ctx)
    ? t('facilities.email.rental.cancelAction', 'Cancel the booking')
    : t('facilities.email.request.action', 'Open the calendar')

/**
 * `facilities.request_approved`: the amount, the owner's account and the deadlines (J-007 step 4); since #286 the
 * button is the renter's cancellation link (the delivery's secret), else the club's calendar.
 */
export const requestApprovedTemplate = defineEmailTemplate<RequestApprovedParams>({
  id: 'facilities.request_approved',
  notificationType: REQUEST_UPDATE_NOTIFICATION,
  optOut: 'never',
  params: approvedParams,
  subject: (t, params, ctx) => approvedCopy(t, params, ctx).subject,
  preheader: (t, params, ctx) => approvedCopy(t, params, ctx).lead,
  body: (t, params, ctx) => {
    const copy = approvedCopy(t, params, ctx)
    return paragraphs(copy.lead, copy.lines)
  },
  text: (t, params, ctx) => {
    const copy = approvedCopy(t, params, ctx)
    return plainText(copy.lead, copy.lines)
  },
  actionLabel: cancelActionLabel,
  link: (params, ctx) => cancelLink(params, ctx) ?? placesPath(params),
})

const rejectedParams = z.object({ ...decisionBase, reason: z.string().min(1).max(500) }).strict()

export type RequestRejectedParams = z.output<typeof rejectedParams>

function rejectedCopy(t: TranslateWithFallbackFn, params: RequestRejectedParams, ctx: EmailRenderContext) {
  const values = { place: params.placeName, slot: slotOf(params, ctx) }
  return {
    subject: t('facilities.email.requestRejected.subject', 'Booking request declined: {place}, {slot}', values),
    lead: t(
      'facilities.email.requestRejected.lead',
      'Your request for {place}, {slot}, has been declined. The slot is free again.',
      values,
    ),
    lines: [t('facilities.email.requestRejected.reason', 'Reason: {reason}', { reason: params.reason })],
  }
}

/** `facilities.request_rejected`: the administrator's reason. */
export const requestRejectedTemplate = defineEmailTemplate<RequestRejectedParams>({
  id: 'facilities.request_rejected',
  notificationType: REQUEST_UPDATE_NOTIFICATION,
  optOut: 'never',
  params: rejectedParams,
  subject: (t, params, ctx) => rejectedCopy(t, params, ctx).subject,
  preheader: (t, params, ctx) => rejectedCopy(t, params, ctx).lead,
  body: (t, params, ctx) => {
    const copy = rejectedCopy(t, params, ctx)
    return paragraphs(copy.lead, copy.lines)
  },
  text: (t, params, ctx) => {
    const copy = rejectedCopy(t, params, ctx)
    return plainText(copy.lead, copy.lines)
  },
  actionLabel: (t) => t('facilities.email.request.action', 'Open the calendar'),
  link: (params) => placesPath(params),
})

const closedParams = z.object(decisionBase).strict()

export type RequestClosedParams = z.output<typeof closedParams>

/** `facilities.request_expired`: no decision within 48 hours. */
export const requestExpiredTemplate = defineEmailTemplate<RequestClosedParams>({
  id: 'facilities.request_expired',
  notificationType: REQUEST_UPDATE_NOTIFICATION,
  optOut: 'never',
  params: closedParams,
  subject: (t, params, ctx) =>
    t('facilities.email.requestExpired.subject', 'Booking request expired: {place}, {slot}', {
      place: params.placeName,
      slot: slotOf(params, ctx),
    }),
  body: (t, params, ctx) => paragraphs(expiredLead(t, params, ctx), []),
  text: (t, params, ctx) => plainText(expiredLead(t, params, ctx), []),
  actionLabel: (t) => t('facilities.email.request.action', 'Open the calendar'),
  link: (params) => placesPath(params),
})

function expiredLead(t: TranslateWithFallbackFn, params: RequestClosedParams, ctx: EmailRenderContext): string {
  return t(
    'facilities.email.requestExpired.lead',
    'The club did not decide on your request for {place}, {slot}, within 48 hours, so it has expired. You can send a new request.',
    { place: params.placeName, slot: slotOf(params, ctx) },
  )
}

/** `facilities.request_superseded`: the club took the slot for its own booking. */
export const requestSupersededTemplate = defineEmailTemplate<RequestClosedParams>({
  id: 'facilities.request_superseded',
  notificationType: REQUEST_UPDATE_NOTIFICATION,
  optOut: 'never',
  params: closedParams,
  subject: (t, params, ctx) =>
    t('facilities.email.requestSuperseded.subject', 'Booking request cancelled: {place}, {slot}', {
      place: params.placeName,
      slot: slotOf(params, ctx),
    }),
  body: (t, params, ctx) => paragraphs(supersededLead(t, params, ctx), []),
  text: (t, params, ctx) => plainText(supersededLead(t, params, ctx), []),
  actionLabel: (t) => t('facilities.email.request.action', 'Open the calendar'),
  link: (params) => placesPath(params),
})

function supersededLead(t: TranslateWithFallbackFn, params: RequestClosedParams, ctx: EmailRenderContext): string {
  return t(
    'facilities.email.requestSuperseded.lead',
    'The club needs {place} for its own activity at {slot}, so your request cannot be accepted. Please choose another slot.',
    { place: params.placeName, slot: slotOf(params, ctx) },
  )
}

// --- The renter's e-mails (facilities parity spec REQ-R17, J-R06; #286) ---
// To the rental's contact address, in the club's language (a staff entry has no form language), with the same
// in-app type as the request e-mails (a bare address never has an in-app delivery). The summary and the "moved"
// e-mail carry the cancellation link through the delivery's secret only (DD-44).

const rentalTermsParams = z.object({ ...decisionBase, ...bookingTerms }).strict()

export type RentalTermsParams = z.output<typeof rentalTermsParams>

function summaryCopy(t: TranslateWithFallbackFn, params: RentalTermsParams, ctx: EmailRenderContext) {
  const values = { place: params.placeName, slot: slotOf(params, ctx) }
  return {
    subject: t('facilities.email.rentalSummary.subject', 'Your booking: {place}, {slot}', values),
    lead: t('facilities.email.rentalSummary.lead', 'The club has booked {place} for you, {slot}.', values),
    lines: termLines(t, params, ctx),
  }
}

/** `facilities.rental_summary`: the summary of a rental staff entered (J-005), once per rental. */
export const rentalSummaryTemplate = defineEmailTemplate<RentalTermsParams>({
  id: 'facilities.rental_summary',
  notificationType: REQUEST_UPDATE_NOTIFICATION,
  optOut: 'never',
  params: rentalTermsParams,
  subject: (t, params, ctx) => summaryCopy(t, params, ctx).subject,
  preheader: (t, params, ctx) => summaryCopy(t, params, ctx).lead,
  body: (t, params, ctx) => {
    const copy = summaryCopy(t, params, ctx)
    return paragraphs(copy.lead, copy.lines)
  },
  text: (t, params, ctx) => {
    const copy = summaryCopy(t, params, ctx)
    return plainText(copy.lead, copy.lines)
  },
  actionLabel: cancelActionLabel,
  link: (params, ctx) => cancelLink(params, ctx) ?? placesPath(params),
})

function movedCopy(t: TranslateWithFallbackFn, params: RentalTermsParams, ctx: EmailRenderContext) {
  const values = { place: params.placeName, slot: slotOf(params, ctx) }
  return {
    subject: t('facilities.email.rentalMoved.subject', 'Booking moved: {place}, {slot}', values),
    lead: t('facilities.email.rentalMoved.lead', 'Your booking has been moved to {place}, {slot}.', values),
    lines: [
      t(
        'facilities.email.rentalMoved.newLink',
        'Earlier links to this booking no longer work; use the one in this message.',
      ),
      ...termLines(t, params, ctx),
    ],
  }
}

/** `facilities.rental_moved`: the new slot with a re-issued cancellation link, once per move. */
export const rentalMovedTemplate = defineEmailTemplate<RentalTermsParams>({
  id: 'facilities.rental_moved',
  notificationType: REQUEST_UPDATE_NOTIFICATION,
  optOut: 'never',
  params: rentalTermsParams,
  subject: (t, params, ctx) => movedCopy(t, params, ctx).subject,
  preheader: (t, params, ctx) => movedCopy(t, params, ctx).lead,
  body: (t, params, ctx) => {
    const copy = movedCopy(t, params, ctx)
    return paragraphs(copy.lead, copy.lines)
  },
  text: (t, params, ctx) => {
    const copy = movedCopy(t, params, ctx)
    return plainText(copy.lead, copy.lines)
  },
  actionLabel: cancelActionLabel,
  link: (params, ctx) => cancelLink(params, ctx) ?? placesPath(params),
})

const rentalCancelledParams = z
  .object({
    ...decisionBase,
    outcome: z.enum(['free', 'late', 'unpaid']),
    amount: z.number().int(),
    currency: z.string().length(3),
  })
  .strict()

export type RentalCancelledParams = z.output<typeof rentalCancelledParams>

const CANCELLED_LEADS: Record<CancelledOutcome, [string, string]> = {
  free: [
    'facilities.email.rentalCancelled.free',
    'Your booking of {place}, {slot}, has been cancelled free of charge.',
  ],
  late: [
    'facilities.email.rentalCancelled.late',
    'Your booking of {place}, {slot}, has been cancelled after the free cancellation deadline: the payment of {amount} is forfeited.',
  ],
  unpaid: [
    'facilities.email.rentalCancelled.unpaid',
    'Your booking of {place}, {slot}, has been cancelled because it was not paid by the payment deadline.',
  ],
}

function cancelledLead(t: TranslateWithFallbackFn, params: RentalCancelledParams, ctx: EmailRenderContext): string {
  const [key, fallback] = CANCELLED_LEADS[params.outcome]
  return t(key, fallback, {
    place: params.placeName,
    slot: slotOf(params, ctx),
    amount: formatAmount(params.amount, params.currency, ctx.locale),
  })
}

/** `facilities.rental_cancelled`: the outcome — free, late (forfeited) or unpaid after the deadline — once per status. */
export const rentalCancelledTemplate = defineEmailTemplate<RentalCancelledParams>({
  id: 'facilities.rental_cancelled',
  notificationType: REQUEST_UPDATE_NOTIFICATION,
  optOut: 'never',
  params: rentalCancelledParams,
  subject: (t, params, ctx) =>
    t('facilities.email.rentalCancelled.subject', 'Booking cancelled: {place}, {slot}', {
      place: params.placeName,
      slot: slotOf(params, ctx),
    }),
  body: (t, params, ctx) => paragraphs(cancelledLead(t, params, ctx), []),
  text: (t, params, ctx) => plainText(cancelledLead(t, params, ctx), []),
  actionLabel: (t) => t('facilities.email.request.action', 'Open the calendar'),
  link: (params) => placesPath(params),
})

// --- The season series e-mails (season rentals spec REQ-SR03, REQ-SR05, DD-SR08; #1243) ---
// One e-mail per series action instead of one per date. The confirmation lists every date with its amount and its own
// cancellation link: the raw tokens reach the template only through the delivery's secret (`ctx.secrets.links`, rental
// id → token, DD-44), never as params. Without the club's public slug the dates carry no link and the club's phone
// stands in.

const seriesBase = {
  seriesId: z.uuid(),
  placeName: z.string().min(1).max(200),
  timeZone: z.string().min(1).max(64),
  clubSlug: z.string().min(1).max(120).nullable(),
  currency: z.string().length(3),
}

const seriesConfirmedParams = z
  .object({
    ...seriesBase,
    dates: z
      .array(
        z
          .object({
            rentalId: z.uuid(),
            startsAt: z.iso.datetime({ offset: true }),
            endsAt: z.iso.datetime({ offset: true }),
            amount: z.number().int(),
          })
          .strict(),
      )
      .min(1)
      .max(200),
    total: z.number().int(),
    payeeName: z.string().max(200).nullable(),
    bankAccount: z.string().max(64).nullable(),
    paymentDeadlineDays: z.number().int().min(0),
    rulesUrl: z.string().max(2000).nullable(),
    clubPhone: z.string().max(64).nullable(),
  })
  .strict()

export type RentalSeriesConfirmedParams = z.output<typeof seriesConfirmedParams>

/** The cancellation link of one date: absolute, from the delivery's secret map; null without a token or a slug. */
function dateCancelUrl(params: { clubSlug: string | null }, ctx: EmailRenderContext, rentalId: string): string | null {
  const links = ctx.secrets.links
  const token = links && typeof links === 'object' ? (links as Record<string, unknown>)[rentalId] : undefined
  return typeof token === 'string' && params.clubSlug
    ? `${ctx.appUrl}${rentalCancelPath(params.clubSlug, token)}`
    : null
}

type SeriesLine = { text: string; href: string | null }

function seriesConfirmedCopy(t: TranslateWithFallbackFn, params: RentalSeriesConfirmedParams, ctx: EmailRenderContext) {
  const amount = (value: number) => formatAmount(value, params.currency, ctx.locale)
  const withLinks = params.dates.some((date) => dateCancelUrl(params, ctx, date.rentalId) !== null)
  const dates: SeriesLine[] = params.dates.map((date) => ({
    text: t('facilities.email.rentalSeries.dateLine', '{slot}: {amount}', {
      slot: formatSlot(new Date(date.startsAt), new Date(date.endsAt), params.timeZone, ctx.locale),
      amount: amount(date.amount),
    }),
    href: dateCancelUrl(params, ctx, date.rentalId),
  }))
  return {
    subject: t('facilities.email.rentalSeries.confirmedSubject', 'Your season booking: {place}, {count} dates', {
      place: params.placeName,
      count: String(params.dates.length),
    }),
    lead: t(
      'facilities.email.rentalSeries.confirmedLead',
      'The club has booked {place} for you on {count} dates. Each date is a booking of its own with its own payment.',
      { place: params.placeName, count: String(params.dates.length) },
    ),
    dates,
    lines: [
      t('facilities.email.rentalSeries.total', 'Total for all dates: {amount}', { amount: amount(params.total) }),
      params.bankAccount
        ? t('facilities.email.requestApproved.account', 'Transfer to: {payee}, account {account}', {
            payee: params.payeeName ?? ctx.clubName,
            account: formatBankAccount(params.bankAccount),
          })
        : t(
            'facilities.email.requestApproved.noAccount',
            'The club will send you the account number for the transfer.',
          ),
      t('facilities.email.rentalSeries.paymentRule', 'Pay each date at the latest {days} days before it starts.', {
        days: String(params.paymentDeadlineDays),
      }),
      t(
        'facilities.email.rentalSeries.cancellationRule',
        'Each date can be cancelled free of charge until 24 hours before it starts; a later cancellation forfeits the payment for that date.',
      ),
      params.rulesUrl
        ? t('facilities.email.rental.rules', 'The rules of the facility: {url}', { url: params.rulesUrl })
        : null,
      withLinks
        ? t('facilities.email.rentalSeries.cancelLinks', 'To cancel one date, use the link next to it.')
        : params.clubPhone
          ? t('facilities.email.rental.cancelPhone', 'To cancel, call the club: {phone}', { phone: params.clubPhone })
          : t('facilities.email.rental.cancelContact', 'To cancel, contact the club.'),
    ],
  }
}

/** The dates as a list, each with its cancellation link when there is one. */
function seriesDateList(t: TranslateWithFallbackFn, lines: readonly SeriesLine[]) {
  return h(
    'ul',
    { style: { margin: '0 0 12px', paddingLeft: '20px' } },
    ...lines.map((line, index) =>
      h(
        'li',
        { key: String(index), style: { margin: '0 0 4px' } },
        line.text,
        line.href
          ? h(
              'span',
              null,
              ' · ',
              h('a', { href: line.href }, t('facilities.email.rentalSeries.cancelDate', 'Cancel this date')),
            )
          : null,
      ),
    ),
  )
}

function seriesText(
  t: TranslateWithFallbackFn,
  lead: string,
  dates: readonly SeriesLine[],
  lines: ReadonlyArray<string | null>,
): string {
  const label = t('facilities.email.rentalSeries.cancelDate', 'Cancel this date')
  const list = dates.map((line) => (line.href ? `- ${line.text} · ${label}: ${line.href}` : `- ${line.text}`))
  return [lead, '', ...list, '', ...lines.filter((line): line is string => line !== null)].join('\n')
}

/** `facilities.rental_series_confirmed`: one confirmation per series with every date's link (REQ-SR05). */
export const rentalSeriesConfirmedTemplate = defineEmailTemplate<RentalSeriesConfirmedParams>({
  id: 'facilities.rental_series_confirmed',
  notificationType: REQUEST_UPDATE_NOTIFICATION,
  optOut: 'never',
  params: seriesConfirmedParams,
  subject: (t, params, ctx) => seriesConfirmedCopy(t, params, ctx).subject,
  preheader: (t, params, ctx) => seriesConfirmedCopy(t, params, ctx).lead,
  body: (t, params, ctx) => {
    const copy = seriesConfirmedCopy(t, params, ctx)
    return h(
      'div',
      null,
      h('p', { style: { margin: '0 0 12px', fontWeight: 600 } }, copy.lead),
      seriesDateList(t, copy.dates),
      ...copy.lines
        .filter((line): line is string => line !== null)
        .map((line, index) => h('p', { key: `l${String(index)}`, style: { margin: '0 0 8px' } }, line)),
    )
  },
  text: (t, params, ctx) => {
    const copy = seriesConfirmedCopy(t, params, ctx)
    return seriesText(t, copy.lead, copy.dates, copy.lines)
  },
  actionLabel: (t) => t('facilities.email.request.action', 'Open the calendar'),
  link: (params) => placesPath(params),
})

const seriesCancelledParams = z
  .object({
    ...seriesBase,
    dates: z
      .array(
        z
          .object({
            rentalId: z.uuid(),
            startsAt: z.iso.datetime({ offset: true }),
            endsAt: z.iso.datetime({ offset: true }),
            amount: z.number().int(),
            outcome: z.enum(['free', 'late']),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict()

export type RentalSeriesCancelledParams = z.output<typeof seriesCancelledParams>

function seriesCancelledCopy(t: TranslateWithFallbackFn, params: RentalSeriesCancelledParams, ctx: EmailRenderContext) {
  const dates: SeriesLine[] = params.dates.map((date) => {
    const slot = formatSlot(new Date(date.startsAt), new Date(date.endsAt), params.timeZone, ctx.locale)
    return {
      text:
        date.outcome === 'free'
          ? t('facilities.email.rentalSeries.cancelledFree', '{slot}: cancelled free of charge', { slot })
          : t(
              'facilities.email.rentalSeries.cancelledLate',
              '{slot}: cancelled late, the payment of {amount} is forfeited',
              {
                slot,
                amount: formatAmount(date.amount, params.currency, ctx.locale),
              },
            ),
      href: null,
    }
  })
  const values = { place: params.placeName, count: String(params.dates.length) }
  return {
    subject: t(
      'facilities.email.rentalSeries.cancelledSubject',
      'Season booking cancelled: {place}, {count} dates',
      values,
    ),
    lead: t(
      'facilities.email.rentalSeries.cancelledLead',
      'The club has cancelled {count} dates of your season booking of {place}.',
      values,
    ),
    dates,
  }
}

/** `facilities.rental_series_cancelled`: the dates one "cancel from date" cancelled, each free or late (REQ-SR03). */
export const rentalSeriesCancelledTemplate = defineEmailTemplate<RentalSeriesCancelledParams>({
  id: 'facilities.rental_series_cancelled',
  notificationType: REQUEST_UPDATE_NOTIFICATION,
  optOut: 'never',
  params: seriesCancelledParams,
  subject: (t, params, ctx) => seriesCancelledCopy(t, params, ctx).subject,
  preheader: (t, params, ctx) => seriesCancelledCopy(t, params, ctx).lead,
  body: (t, params, ctx) => {
    const copy = seriesCancelledCopy(t, params, ctx)
    return h(
      'div',
      null,
      h('p', { style: { margin: '0 0 12px', fontWeight: 600 } }, copy.lead),
      seriesDateList(t, copy.dates),
    )
  },
  text: (t, params, ctx) => {
    const copy = seriesCancelledCopy(t, params, ctx)
    return seriesText(t, copy.lead, copy.dates, [])
  },
  actionLabel: (t) => t('facilities.email.request.action', 'Open the calendar'),
  link: (params) => placesPath(params),
})

// --- The maintenance reminder (#128) ---

/** The in-app reminder of a maintenance task (REQ-022, DD-46): its id is the dispatch template of the daily job. */
export const MAINTENANCE_DUE_TEMPLATE = 'facilities.maintenance_due'

const maintenanceDueParams = z
  .object({
    taskId: z.uuid(),
    placeName: z.string().max(200),
    kind: z.string().min(1).max(40),
    dueDate: z.string().nullable(),
    stage: z.enum(['d14', 'd1', 'usage']),
    hours: z.number().int().nullable(),
  })
  .strict()

export type MaintenanceDueParams = z.output<typeof maintenanceDueParams>

function maintenanceLead(t: TranslateWithFallbackFn, params: MaintenanceDueParams): string {
  const values = {
    place: params.placeName,
    kind: t(`facilities.maintenance.kinds.${params.kind}`, params.kind),
    date: params.dueDate ?? '',
    hours: String(params.hours ?? 0),
  }
  if (params.stage === 'usage') {
    return t(
      'facilities.email.maintenanceDue.usage',
      '{kind} at {place}: {hours} hours of use since it was last done.',
      values,
    )
  }
  return t('facilities.email.maintenanceDue.date', '{kind} at {place} is due on {date}.', values)
}

/**
 * `facilities.maintenance_due`: delivered in-app only (the recipients carry no e-mail channel); the in-app notice uses
 * the generic keys of the `facilities.maintenance_due` notification type (DD-M07), this copy serves the e-mail render.
 */
export const maintenanceDueTemplate = defineEmailTemplate<MaintenanceDueParams>({
  id: MAINTENANCE_DUE_TEMPLATE,
  notificationType: 'facilities.maintenance_due',
  optOut: 'never',
  params: maintenanceDueParams,
  subject: (t, params) => maintenanceLead(t, params),
  body: (t, params) => paragraphs(maintenanceLead(t, params), []),
  text: (t, params) => plainText(maintenanceLead(t, params), []),
  actionLabel: (t) => t('facilities.email.maintenanceDue.action', 'Open maintenance'),
  link: () => '/backend/facilities/maintenance',
})

/** The maintainers' copy of the reminder (REQ-R15, J-R07; #283): it links to their phone page. */
export const MAINTENANCE_DUE_PLANNER_TEMPLATE = 'facilities.maintenance_due_planner'

export const maintenanceDuePlannerTemplate = defineEmailTemplate<MaintenanceDueParams>({
  ...maintenanceDueTemplate,
  id: MAINTENANCE_DUE_PLANNER_TEMPLATE,
  notificationType: 'facilities.maintenance_due_planner',
  link: () => '/club/places/maintenance',
})

// --- The entry ban request (DD-R12, J-R08; #282) ---

export const BAN_REQUEST_TEMPLATE = 'facilities.entry_ban_requested'

const banRequestParams = z
  .object({
    incidentId: z.uuid(),
    placeName: z.string().max(200),
  })
  .strict()

export type BanRequestParams = z.output<typeof banRequestParams>

/** The panel's Incidents tab, where the administrator issues the ban (B-27). */
export const BAN_REQUESTS_HREF = '/backend/facilities/incidents'

function banRequestCopy(t: TranslateWithFallbackFn, params: BanRequestParams) {
  const values = { place: params.placeName }
  return {
    subject: t('facilities.email.banRequest.subject', 'Entry ban request — {place}', values),
    lead: t(
      'facilities.email.banRequest.lead',
      'An incident reported at {place} asks for an entry ban. Open the incidents to decide.',
      values,
    ),
  }
}

/**
 * `facilities.entry_ban_requested`: to the club administrators, in-app (the generic keys of the notification type of
 * the same id, DD-M07) and by e-mail. It names the place only — no renter contact, no incident description.
 */
export const banRequestTemplate = defineEmailTemplate<BanRequestParams>({
  id: BAN_REQUEST_TEMPLATE,
  notificationType: 'facilities.entry_ban_requested',
  optOut: 'never',
  params: banRequestParams,
  subject: (t, params) => banRequestCopy(t, params).subject,
  body: (t, params) => {
    const copy = banRequestCopy(t, params)
    return paragraphs(copy.subject, [copy.lead])
  },
  text: (t, params) => {
    const copy = banRequestCopy(t, params)
    return plainText(copy.subject, [copy.lead])
  },
  actionLabel: (t) => t('facilities.email.banRequest.action', 'Open incidents'),
  link: () => BAN_REQUESTS_HREF,
})

// --- The reschedule notices (REQ-R18, DD-R14, J-R05; #287) ---

/** Staff whose sessions or club bookings were flagged: in-app and e-mail, linking to the place's day on M-11. */
export const RESCHEDULE_TEMPLATE = 'facilities.reschedule_needed'
/** The administrators' copy (a rental among the entries): the same message, linking to B-24 "Do przeniesienia". */
export const RESCHEDULE_RENTALS_TEMPLATE = 'facilities.reschedule_needed_rentals'
/** The renter's e-mail to the rental's address: the club will propose a new time. */
export const RESCHEDULE_RENTER_TEMPLATE = 'facilities.reschedule_renter'

const causeKind = z.enum(['closure', 'maintenance'])

const rescheduleParams = z
  .object({
    causeKind,
    timeZone: z.string().min(1).max(64),
    entries: z
      .array(
        z
          .object({
            kind: z.enum(['session', 'booking', 'rental']),
            placeName: z.string().max(200),
            startsAt: z.iso.datetime({ offset: true }),
            endsAt: z.iso.datetime({ offset: true }),
            label: z.string().max(200).nullable(),
          })
          .strict(),
      )
      .min(1)
      .max(RESCHEDULE_ENTRY_LIMIT),
    /** Entries beyond the listed ones (a message lists at most `RESCHEDULE_ENTRY_LIMIT`). */
    more: z.number().int().min(0).optional(),
    linkPlaceId: z.uuid(),
    linkDate: z.iso.date(),
    /**
     * The sections the recipient coordinates among the sessions, at most two (the link needs only "one" or "several",
     * AC-R14); absent or empty for a coach or a booker (and in dispatches enqueued before #597).
     */
    linkSectionIds: z.array(z.uuid()).max(2).optional(),
  })
  .strict()

export type RescheduleParams = z.output<typeof rescheduleParams>

function causeOf(t: TranslateWithFallbackFn, kind: RescheduleParams['causeKind']): string {
  return kind === 'closure'
    ? t('facilities.email.reschedule.cause.closure', 'a closure')
    : t('facilities.email.reschedule.cause.maintenance', 'maintenance work')
}

function rescheduleLine(
  t: TranslateWithFallbackFn,
  entry: RescheduleParams['entries'][number],
  params: RescheduleParams,
  ctx: EmailRenderContext,
): string {
  const values = {
    place: entry.placeName,
    slot: slotOf({ ...entry, timeZone: params.timeZone }, ctx),
    label: entry.label ?? '',
  }
  if (entry.kind === 'session') {
    return entry.label
      ? t('facilities.email.reschedule.session', 'Session {label} — {place}, {slot}', values)
      : t('facilities.email.reschedule.sessionUnnamed', 'Session — {place}, {slot}', values)
  }
  if (entry.kind === 'booking')
    return t('facilities.email.reschedule.booking', 'Club booking — {place}, {slot}', values)
  return t('facilities.email.reschedule.rental', 'Rental — {place}, {slot}', values)
}

function rescheduleCopy(t: TranslateWithFallbackFn, params: RescheduleParams, ctx: EmailRenderContext) {
  const more = params.more ?? 0
  const values = { cause: causeOf(t, params.causeKind), count: String(params.entries.length + more) }
  const lines = params.entries.map((entry) => rescheduleLine(t, entry, params, ctx))
  if (more > 0)
    lines.push(t('facilities.email.reschedule.more', '… and more entries: {count}', { count: String(more) }))
  return {
    subject: t('facilities.email.reschedule.subject', 'Entries to be moved ({count}) because of {cause}', values),
    lead: t(
      'facilities.email.reschedule.lead',
      'Because of {cause}, these entries were marked to be moved. Give them a new time:',
      values,
    ),
    lines,
  }
}

/**
 * `facilities.reschedule_needed`: to the coordinators and coach of a flagged session and the booker of a flagged club
 * booking, in-app (the generic keys of the notification type, DD-M07) and by e-mail. It names the places, the times and
 * the kind of cause — no renter. The e-mail opens a coordinator's "Needs a new time" view of the section calendar, and
 * for anyone else the first entry's day on M-11 filtered "Do przeniesienia" (AC-R14).
 */
export const rescheduleTemplate = defineEmailTemplate<RescheduleParams>({
  id: RESCHEDULE_TEMPLATE,
  notificationType: 'facilities.reschedule_needed',
  optOut: 'never',
  params: rescheduleParams,
  subject: (t, params, ctx) => rescheduleCopy(t, params, ctx).subject,
  preheader: (t, params, ctx) => rescheduleCopy(t, params, ctx).lead,
  body: (t, params, ctx) => {
    const copy = rescheduleCopy(t, params, ctx)
    return paragraphs(copy.lead, copy.lines)
  },
  text: (t, params, ctx) => {
    const copy = rescheduleCopy(t, params, ctx)
    return plainText(copy.lead, copy.lines)
  },
  actionLabel: (t, params) =>
    params.linkSectionIds?.length
      ? t('facilities.email.reschedule.actionSessions', 'Open sessions that need a new time')
      : t('facilities.email.reschedule.action', 'Open the day'),
  link: (params) =>
    rescheduleStaffHref({
      placeId: params.linkPlaceId,
      date: params.linkDate,
      coordinatedSectionIds: params.linkSectionIds,
    }),
})

/** `facilities.reschedule_needed_rentals`: the administrators' copy, opening B-24 "Do przeniesienia". */
export const rescheduleRentalsTemplate = defineEmailTemplate<RescheduleParams>({
  ...rescheduleTemplate,
  id: RESCHEDULE_RENTALS_TEMPLATE,
  notificationType: 'facilities.reschedule_needed_rentals',
  actionLabel: (t) => t('facilities.email.reschedule.actionRentals', 'Open rentals to move'),
  link: () => RENTALS_TO_MOVE_HREF,
})

const rescheduleRenterParams = z.object({ ...slotParams, causeKind }).strict()

export type RescheduleRenterParams = z.output<typeof rescheduleRenterParams>

function rescheduleRenterCopy(t: TranslateWithFallbackFn, params: RescheduleRenterParams, ctx: EmailRenderContext) {
  const values = { place: params.placeName, slot: slotOf(params, ctx), cause: causeOf(t, params.causeKind) }
  return {
    subject: t('facilities.email.rescheduleRenter.subject', 'Your rental of {place} has to be moved', values),
    lead: t(
      'facilities.email.rescheduleRenter.lead',
      'Your rental of {place} at {slot} cannot take place because of {cause}. The club will contact you to propose a new time.',
      values,
    ),
  }
}

/** `facilities.reschedule_renter`: to the rental's address, in its language; no link (the club proposes the time). */
export const rescheduleRenterTemplate = defineEmailTemplate<RescheduleRenterParams>({
  id: RESCHEDULE_RENTER_TEMPLATE,
  notificationType: REQUEST_UPDATE_NOTIFICATION,
  optOut: 'never',
  params: rescheduleRenterParams,
  subject: (t, params, ctx) => rescheduleRenterCopy(t, params, ctx).subject,
  body: (t, params, ctx) => paragraphs(rescheduleRenterCopy(t, params, ctx).lead, []),
  text: (t, params, ctx) => plainText(rescheduleRenterCopy(t, params, ctx).lead, []),
})

export const requestEmailTemplates = [
  requestVerificationTemplate,
  requestApprovedTemplate,
  requestRejectedTemplate,
  requestExpiredTemplate,
  requestSupersededTemplate,
] as const

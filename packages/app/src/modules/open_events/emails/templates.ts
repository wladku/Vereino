// The e-mail templates of `open_events` (foundation III P-31; open tournaments spec *Events, Jobs, Notifications*,
// DD-OE07, REQ-OE05…REQ-OE10; #1112): the confirmation link, "received" with the status link, the waiting number, the
// acceptance with the organiser's contact, the rejection with its reason, the withdrawal, the cancelled event and a new
// status link. All go to the bare address the entrant typed (no person record), in the form's language, with
// `optOut: 'never'` (transactional answers to the entrant's own request). A child never gets mail. A raw token reaches a
// template only through the delivery's secret (`ctx.secrets.token`) and becomes the button's link; it is never a param.
// The params carry no person's name: the event, the category and, for a team, the team name. On the dispatch worker's
// import graph, so it imports no `.tsx` and nothing of `@vereino/ui`.
import * as React from 'react'
import { z } from 'zod'
import type { TranslateWithFallbackFn } from '@open-mercato/shared/lib/i18n/translate'
import { defineEmailTemplate, type EmailRenderContext } from '@/modules/foundation'
import { FEE_TIERS, formatFee } from '../lib/fees'
import { entryConfirmPath, entryStatusPath } from '../lib/paths'

const h = React.createElement

/** The notification type every entrant e-mail declares; a bare address gets no in-app delivery. */
export const ENTRANT_UPDATE_NOTIFICATION = 'open_events.entrant_update'

const base = {
  entryId: z.uuid(),
  clubSlug: z.string().min(1).max(120),
  eventName: z.string().min(1).max(300),
  categoryName: z.string().min(1).max(120),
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

type Copy = { subject: string; lead: string; lines: Array<string | null> }

type TemplateSpec<TParams> = {
  id: string
  params: z.ZodType<TParams>
  copy: (t: TranslateWithFallbackFn, params: TParams, ctx: EmailRenderContext) => Copy
  action?: { key: string; fallback: string; path: (params: TParams, token: string) => string }
}

function template<TParams>(spec: TemplateSpec<TParams>) {
  const { action } = spec
  return defineEmailTemplate<TParams>({
    id: spec.id,
    notificationType: ENTRANT_UPDATE_NOTIFICATION,
    optOut: 'never',
    params: spec.params,
    subject: (t, params, ctx) => spec.copy(t, params, ctx).subject,
    preheader: (t, params, ctx) => spec.copy(t, params, ctx).lead,
    body: (t, params, ctx) => {
      const copy = spec.copy(t, params, ctx)
      return paragraphs(copy.lead, copy.lines)
    },
    text: (t, params, ctx) => {
      const copy = spec.copy(t, params, ctx)
      return plainText(copy.lead, copy.lines)
    },
    ...(action
      ? {
          actionLabel: (t: TranslateWithFallbackFn) => t(action.key, action.fallback),
          link: (params: TParams, ctx: EmailRenderContext) =>
            typeof ctx.secrets.token === 'string' ? action.path(params, ctx.secrets.token) : null,
        }
      : {}),
  })
}

const values = (params: { eventName: string; categoryName: string }) => ({
  event: params.eventName,
  category: params.categoryName,
})

const statusAction = {
  key: 'open_events.email.received.action',
  fallback: 'See your entry',
  path: (params: { clubSlug: string }, token: string) => entryStatusPath(params.clubSlug, token),
}

// --- The confirmation link (P-OE2 → P-OE3) ---

const baseParams = z.object(base).strict()
export type EntryMailParams = z.output<typeof baseParams>

/** `open_events.confirm_email`: the one-hour link to `/p/<club>/entries/confirm/<token>` (REQ-OE05). */
export const confirmEmailTemplate = template<EntryMailParams>({
  id: 'open_events.confirm_email',
  params: baseParams,
  copy: (t, params) => ({
    subject: t('open_events.email.confirm.subject', 'Confirm your entry: {event}', values(params)),
    lead: t(
      'open_events.email.confirm.lead',
      'Confirm your entry to {event} ({category}) within 1 hour using the button below.',
      values(params),
    ),
    lines: [
      t(
        'open_events.email.confirm.unconfirmed',
        'The organiser sees the entry only after you confirm it. Without confirmation it is deleted after 24 hours.',
      ),
    ],
  }),
  action: {
    key: 'open_events.email.confirm.action',
    fallback: 'Confirm the entry',
    path: (params, token) => entryConfirmPath(params.clubSlug, token),
  },
})

// --- Received, with the status link (P-OE3 → P-OE4) ---

const receivedParams = z.object({ ...base, waitingNumber: z.number().int().min(1).nullable() }).strict()
export type ReceivedParams = z.output<typeof receivedParams>

/** `open_events.received`: the entry reached the organiser; the status link; the waiting number (DD-OE08). */
export const receivedTemplate = template<ReceivedParams>({
  id: 'open_events.received',
  params: receivedParams,
  copy: (t, params) => ({
    subject: t('open_events.email.received.subject', 'Entry received: {event}', values(params)),
    lead: t(
      'open_events.email.received.lead',
      'Your entry to {event} ({category}) has reached the organiser, who will answer.',
      values(params),
    ),
    lines: [
      params.waitingNumber === null
        ? null
        : t(
            'open_events.email.received.waiting',
            'The category is full: you are number {number} on its waiting list.',
            { number: String(params.waitingNumber) },
          ),
      t(
        'open_events.email.received.status',
        'Keep this e-mail: the button shows the state of your entry and lets you withdraw it.',
      ),
    ],
  }),
  action: statusAction,
})

// --- Waiting list (M-OE3) ---

const waitingParams = z.object({ ...base, waitingNumber: z.number().int().min(1) }).strict()
export type WaitingParams = z.output<typeof waitingParams>

/** `open_events.waiting`: the organiser put the entry on its category's waiting list. */
export const waitingTemplate = template<WaitingParams>({
  id: 'open_events.waiting',
  params: waitingParams,
  copy: (t, params) => ({
    subject: t('open_events.email.waiting.subject', 'Waiting list: {event}', values(params)),
    lead: t(
      'open_events.email.waiting.lead',
      'Your entry to {event} ({category}) is on the waiting list: you are number {number}.',
      { ...values(params), number: String(params.waitingNumber) },
    ),
    lines: [
      t(
        'open_events.email.waiting.next',
        'The organiser will contact you when a place frees up. The link from our earlier e-mail shows the state.',
      ),
    ],
  }),
})

// --- Accepted (M-OE3) ---

const acceptedParams = z
  .object({
    ...base,
    contactName: z.string().max(200).nullable(),
    contactEmail: z.string().max(254).nullable(),
    contactPhone: z.string().max(40).nullable(),
    /** The fee fixed at acceptance (BR-OE7, #1113): minor units, the category's currency and the confirmed tier. */
    fee: z
      .object({ amount: z.number().int().min(1), currency: z.string().min(1).max(3), tier: z.enum(FEE_TIERS) })
      .nullable()
      .optional(),
  })
  .strict()
export type AcceptedParams = z.output<typeof acceptedParams>

/** `open_events.accepted`: the entry is accepted; the fee with its tier and the organiser's contact. */
export const acceptedTemplate = template<AcceptedParams>({
  id: 'open_events.accepted',
  params: acceptedParams,
  copy: (t, params, ctx) => {
    const contact = [params.contactName, params.contactPhone, params.contactEmail].filter(Boolean).join(', ')
    const fee = params.fee
    return {
      subject: t('open_events.email.accepted.subject', 'Entry accepted: {event}', values(params)),
      lead: t('open_events.email.accepted.lead', 'Your entry to {event} ({category}) is accepted.', values(params)),
      lines: [
        fee
          ? t('open_events.email.accepted.fee', 'Entry fee: {amount} ({tier}). Nothing is paid online.', {
              amount: formatFee(fee.amount, fee.currency, ctx.locale),
              tier: t(`open_events.entries.tier.${fee.tier}`, fee.tier),
            })
          : null,
        contact ? t('open_events.email.accepted.contact', 'The organiser: {contact}.', { contact }) : null,
        t(
          'open_events.email.accepted.next',
          'The information about the event and how to pay the fee is on the sign-up page. The link from our earlier e-mail shows the state.',
        ),
      ],
    }
  },
  action: statusAction,
})

// --- Rejected (M-OE3) ---

const rejectedParams = z.object({ ...base, reason: z.string().min(1).max(500) }).strict()
export type RejectedParams = z.output<typeof rejectedParams>

/** `open_events.rejected`: the organiser's reason, as the entrant sees it on the status page. */
export const rejectedTemplate = template<RejectedParams>({
  id: 'open_events.rejected',
  params: rejectedParams,
  copy: (t, params) => ({
    subject: t('open_events.email.rejected.subject', 'Your entry: {event}', values(params)),
    lead: t(
      'open_events.email.rejected.lead',
      'Unfortunately the organiser cannot accept your entry to {event} ({category}).',
      values(params),
    ),
    lines: [t('open_events.email.rejected.reason', 'Reason: {reason}', { reason: params.reason })],
  }),
})

// --- Withdrawn (P-OE4, M-OE3) ---

const withdrawnParams = z.object({ ...base, byOrganiser: z.boolean() }).strict()
export type WithdrawnParams = z.output<typeof withdrawnParams>

/** `open_events.withdrawn`: the entrant withdrew, or the organiser withdrew the entry for them. */
export const withdrawnTemplate = template<WithdrawnParams>({
  id: 'open_events.withdrawn',
  params: withdrawnParams,
  copy: (t, params) => ({
    subject: t('open_events.email.withdrawn.subject', 'Entry withdrawn: {event}', values(params)),
    lead: params.byOrganiser
      ? t(
          'open_events.email.withdrawn.leadOrganiser',
          'At your request the organiser withdrew your entry to {event} ({category}).',
          values(params),
        )
      : t('open_events.email.withdrawn.lead', 'Your entry to {event} ({category}) is withdrawn.', values(params)),
    lines: [t('open_events.email.withdrawn.again', 'You can sign up again while sign-up is open.')],
  }),
})

// --- Event cancelled (REQ-OE10, J-OE07) ---

/** `open_events.event_cancelled`: the club cancelled the event; every open and accepted entrant is told. */
export const eventCancelledTemplate = template<EntryMailParams>({
  id: 'open_events.event_cancelled',
  params: baseParams,
  copy: (t, params) => ({
    subject: t('open_events.email.eventCancelled.subject', 'Event cancelled: {event}', values(params)),
    lead: t(
      'open_events.email.eventCancelled.lead',
      'The club cancelled {event}. Your entry ({category}) is closed.',
      values(params),
    ),
    lines: [
      t(
        'open_events.email.eventCancelled.next',
        'If you already paid a fee, the organiser will contact you according to the club’s rules.',
      ),
    ],
  }),
})

// --- A new status link (P-OE4 "Send me a new link", a repeated sign-up) ---

/** `open_events.new_link`: a fresh status link; the old one stops working. */
export const newLinkTemplate = template<EntryMailParams>({
  id: 'open_events.new_link',
  params: baseParams,
  copy: (t, params) => ({
    subject: t('open_events.email.newLink.subject', 'Your entry link: {event}', values(params)),
    lead: t(
      'open_events.email.newLink.lead',
      'Here is a new link to your entry to {event} ({category}).',
      values(params),
    ),
    lines: [t('open_events.email.newLink.old', 'Earlier links to this entry no longer work.')],
  }),
  action: statusAction,
})

export const OPEN_EVENTS_EMAIL_TEMPLATES = [
  confirmEmailTemplate,
  receivedTemplate,
  waitingTemplate,
  acceptedTemplate,
  rejectedTemplate,
  withdrawnTemplate,
  eventCancelledTemplate,
  newLinkTemplate,
] as const

// The e-mail templates of `lifts` (foundation III P-31; parent lifts spec *Events, Jobs, Notifications*, Q-LF11; #922):
// one per notice, each sent with its in-app twin of the same notification type, transactional (`optOut: 'never'`).
// The params name the session (activity, start, direction) and never a child, a place, a free text or a phone, so
// nothing about a child outlives the 30-day deletion in an inbox. On the dispatch worker's import graph: no `.tsx`.
import * as React from 'react'
import { z } from 'zod'
import type { TranslateWithFallbackFn } from '@open-mercato/shared/lib/i18n/translate'
import { defineEmailTemplate, type EmailRenderContext } from '@/modules/foundation'
import { noticePath, sessionLiftsPath } from '../lib/rules'

const h = React.createElement

export const LIFTS_NOTICE_KINDS = [
  'request_new',
  'request_open',
  'agreed',
  'declined',
  'proposed',
  'proposal_declined',
  'withdrawn',
  'ended',
  'returned',
  'changed',
  'confirmed',
  'session_cancelled',
  'session_moved',
  'disabled',
] as const
export type LiftsNoticeKind = (typeof LIFTS_NOTICE_KINDS)[number]

export const liftsNoticeParams = z
  .object({
    occurrenceId: z.uuid(),
    activityName: z.string().max(200).nullable(),
    startsAt: z.string(),
    timeZone: z.string().min(1).max(64),
    direction: z.enum(['to', 'from']).nullable(),
  })
  .strict()
export type LiftsNoticeParams = z.output<typeof liftsNoticeParams>

/** The template id and the in-app notification type of a notice kind. */
export function liftsTemplateId(kind: LiftsNoticeKind): string {
  return `lifts.${kind}`
}

function sessionLabel(t: TranslateWithFallbackFn, params: LiftsNoticeParams, ctx: EmailRenderContext): string {
  const when = new Intl.DateTimeFormat(ctx.locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: params.timeZone,
  }).format(new Date(params.startsAt))
  const activity = params.activityName ?? t('lifts.email.session', 'Session')
  const direction = params.direction ? t(`lifts.direction.${params.direction}`, params.direction) : null
  return direction ? `${activity}, ${when} (${direction})` : `${activity}, ${when}`
}

function liftsTemplate(kind: LiftsNoticeKind) {
  const subject = (t: TranslateWithFallbackFn, params: LiftsNoticeParams, ctx: EmailRenderContext) =>
    t(`lifts.email.${kind}.subject`, kind, { session: sessionLabel(t, params, ctx) })
  const lead = (t: TranslateWithFallbackFn) => t(`lifts.email.${kind}.lead`, kind)
  return defineEmailTemplate<LiftsNoticeParams>({
    id: liftsTemplateId(kind),
    notificationType: liftsTemplateId(kind),
    optOut: 'never',
    params: liftsNoticeParams,
    subject,
    preheader: (t) => lead(t),
    body: (t, params, ctx) =>
      h(
        'div',
        null,
        h('p', { style: { margin: '0 0 12px', fontWeight: 600 } }, subject(t, params, ctx)),
        h('p', { style: { margin: '0 0 8px' } }, lead(t)),
      ),
    text: (t, params, ctx) => [subject(t, params, ctx), '', lead(t)].join('\n'),
    actionLabel: (t) => t('lifts.email.action', 'Open the session'),
    link: (params) => sessionLiftsPath(params.occurrenceId),
    inAppLink: (params) => noticePath(kind, params.occurrenceId),
  })
}

export const LIFTS_EMAIL_TEMPLATES = LIFTS_NOTICE_KINDS.map((kind) => liftsTemplate(kind))

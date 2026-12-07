// The e-mail templates of `duties` (foundation III P-31; volunteer duty spec *Events, Jobs, Notifications*, VD-D07;
// #1126, #1128, #1129): one per notice, each sent with its in-app twin of the same notification type, transactional
// (`optOut: 'never'`). The params name the slot, the activity and the slot's start, never a child, a phone or the notes.
// On the dispatch worker's import graph: no `.tsx`.
import * as React from 'react'
import { z } from 'zod'
import type { TranslateWithFallbackFn } from '@open-mercato/shared/lib/i18n/translate'
import { defineEmailTemplate, type EmailRenderContext } from '@/modules/foundation'
import { sessionDutiesPath } from '../lib/rules'

const h = React.createElement

export const DUTIES_NOTICE_KINDS = [
  // The slot was cancelled by staff or with its session (REQ-VD02, REQ-VD07).
  'cancelled',
  // The slot's window changed: the session moved or staff edited it (REQ-VD07).
  'moved',
  // The session's place changed (REQ-VD07).
  'place_changed',
  // The coordinator released the volunteer (REQ-VD05).
  'released',
  // The club switched duties off (REQ-VD01).
  'disabled',
  // A volunteer left the club; the section's coordinators are told (REQ-VD08).
  'volunteer_left',
  // A volunteer is no longer eligible (left the slot's group or lost the guardianship of its child, no departure): the
  // daily job tells the slot's coordinators once per sign-up and leaves the sign-up as it is (#1217).
  'volunteer_ineligible',
  // Phase 3 (#1128). A volunteer asks for a replacement after the cut-off: the circle and the coordinators (REQ-VD11).
  'swap_requested',
  // Someone took the duty over: the volunteer they replaced and the coordinators (REQ-VD11).
  'swapped',
  // Reminders of a volunteer's duty: 18:00 the day before and 2 h before the start (REQ-VD12).
  'reminder_day',
  'reminder_soon',
  // The slot still has free places 24 h before its start: the section's coordinators and the coach (REQ-VD13).
  'unfilled',
  // "Poproś o pomoc": the eligible people not on the slot (REQ-VD13).
  'help_requested',
  // Phase 4 (#1129). Staff assigned the person a duty, which waits for their answer (REQ-VD14).
  'assigned',
  // The person accepted, declined, or let the assignment expire: the staff member who assigned it (REQ-VD14).
  'accepted',
  'declined',
  'expired',
] as const
export type DutiesNoticeKind = (typeof DUTIES_NOTICE_KINDS)[number]

export const dutiesNoticeParams = z
  .object({
    /** Null for a slot on a club event as a whole (the notice links to Today). */
    occurrenceId: z.uuid().nullable(),
    activityName: z.string().max(200).nullable(),
    slotName: z.string().max(60),
    startsAt: z.string(),
    timeZone: z.string().min(1).max(64),
  })
  .strict()
export type DutiesNoticeParams = z.output<typeof dutiesNoticeParams>

/** The template id and the in-app notification type of a notice kind. */
export function dutiesTemplateId(kind: DutiesNoticeKind): string {
  return `duties.${kind}`
}

function dutyLabel(t: TranslateWithFallbackFn, params: DutiesNoticeParams, ctx: EmailRenderContext): string {
  const when = new Intl.DateTimeFormat(ctx.locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: params.timeZone,
  }).format(new Date(params.startsAt))
  const activity = params.activityName ?? t('duties.email.session', 'Session')
  return `${params.slotName} — ${activity}, ${when}`
}

function dutiesTemplate(kind: DutiesNoticeKind) {
  const subject = (t: TranslateWithFallbackFn, params: DutiesNoticeParams, ctx: EmailRenderContext) =>
    t(`duties.email.${kind}.subject`, kind, { duty: dutyLabel(t, params, ctx) })
  const lead = (t: TranslateWithFallbackFn) => t(`duties.email.${kind}.lead`, kind)
  return defineEmailTemplate<DutiesNoticeParams>({
    id: dutiesTemplateId(kind),
    notificationType: dutiesTemplateId(kind),
    optOut: 'never',
    params: dutiesNoticeParams,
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
    actionLabel: (t) => t('duties.email.action', 'Open the session'),
    link: (params) => sessionDutiesPath(params.occurrenceId),
    inAppLink: (params) => sessionDutiesPath(params.occurrenceId),
  })
}

export const DUTIES_EMAIL_TEMPLATES = DUTIES_NOTICE_KINDS.map((kind) => dutiesTemplate(kind))

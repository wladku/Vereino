// The e-mail template of `activities` (foundation III P-31; club spec REQ-017, *Events, Jobs* row
// `activities:send-declaration-reminders`): the personal declaration link, sent on request from `/club/link` and as the
// evening reminder for tomorrow's sessions, or for a session with a declaration deadline on the evening before the
// deadline's day (REQ-A07), which then names the deadline; and as a coach's "Remind who has not answered" of one
// session (`fromCoach`, #2101). `optOut: 'never'` (a requested link and a reminder of a
// session the person takes part in). The raw token reaches the template only through the delivery's secret
// (`ctx.secrets.token`, DD-M04) and becomes the button's link; it is never a param. On the dispatch worker's import
// graph, so it imports no `.tsx` and nothing of `@vereino/ui` (lesson
// `worker-runtime-imports-and-notification-strategies`).
import * as React from 'react'
import { z } from 'zod'
import type { TranslateWithFallbackFn } from '@open-mercato/shared/lib/i18n/translate'
import { defineEmailTemplate } from '@/modules/foundation'
import { formatDeadline } from '../lib/confirm-by'
import { declarationLinkPath, sessionWhenLabel } from '../lib/declaration-links'
import { SZSP_LEVELS, szspViewPath } from '../lib/szsp'

const h = React.createElement

const declarationLinkParams = z
  .object({
    occurrenceId: z.uuid(),
    activityName: z.string().max(200),
    startAt: z.iso.datetime(),
    endAt: z.iso.datetime(),
    timeZone: z.string().min(1).max(64),
    reminder: z.boolean(),
    /** The declaration deadline a reminder names (REQ-A07); absent in deliveries queued before it. */
    confirmBy: z.iso.datetime().nullable().optional(),
    /** A coach's "Remind who has not answered" (#2101): the session may be days away, so the text says no "tomorrow". */
    fromCoach: z.boolean().optional(),
  })
  .strict()

export type DeclarationLinkParams = z.output<typeof declarationLinkParams>

function lines(t: TranslateWithFallbackFn, params: DeclarationLinkParams, locale: string) {
  const when = sessionWhenLabel(new Date(params.startAt), new Date(params.endAt), locale, params.timeZone)
  const values = { activity: params.activityName, date: when.date, time: when.time }
  const hint = t(
    'activities.email.declarationLink.hint',
    'Open the link to declare attendance without signing in. The link is personal — do not forward it; it works until the session ends.',
  )
  if (params.fromCoach) {
    const deadline = params.confirmBy ? formatDeadline(new Date(params.confirmBy), locale, params.timeZone) : null
    return {
      subject: t(
        'activities.email.declarationLink.coachSubject',
        'Please answer: {activity}, {date} — will you be there?',
        values,
      ),
      lead: deadline
        ? t(
            'activities.email.declarationLink.coachDeadlineLead',
            '{activity} on {date}, {time}. We are still waiting for your answer; please answer by {deadline}.',
            { ...values, deadline },
          )
        : t(
            'activities.email.declarationLink.coachLead',
            '{activity} on {date}, {time}. We are still waiting for your answer.',
            values,
          ),
      hint,
    }
  }
  if (params.reminder && params.confirmBy) {
    const deadline = formatDeadline(new Date(params.confirmBy), locale, params.timeZone)
    return {
      subject: t('activities.email.declarationLink.deadlineSubject', 'Confirm by {deadline}: {activity}, {date}', {
        ...values,
        deadline,
      }),
      lead: t(
        'activities.email.declarationLink.deadlineLead',
        '{activity} on {date}, {time}. Please answer by {deadline}; after that only the coach can change the answer.',
        { ...values, deadline },
      ),
      hint: t(
        'activities.email.declarationLink.hint',
        'Open the link to declare attendance without signing in. The link is personal — do not forward it; it works until the session ends.',
      ),
    }
  }
  return {
    subject: params.reminder
      ? t(
          'activities.email.declarationLink.reminderSubject',
          'Tomorrow: {activity}, {time} — will you be there?',
          values,
        )
      : t('activities.email.declarationLink.subject', 'Your link: {activity}, {date}', values),
    lead: params.reminder
      ? t(
          'activities.email.declarationLink.reminderLead',
          'Tomorrow, {date}, {time}: {activity}. Nobody has declared attendance yet.',
          values,
        )
      : t('activities.email.declarationLink.lead', '{activity} on {date}, {time}.', values),
    hint: t(
      'activities.email.declarationLink.hint',
      'Open the link to declare attendance without signing in. The link is personal — do not forward it; it works until the session ends.',
    ),
  }
}

/** `activities.declaration_link`: a personal link to `/club/d/<token>` (REQ-017). */
export const declarationLinkTemplate = defineEmailTemplate<DeclarationLinkParams>({
  id: 'activities.declaration_link',
  notificationType: 'activities.declaration_link',
  optOut: 'never',
  params: declarationLinkParams,
  subject: (t, params, ctx) => lines(t, params, ctx.locale).subject,
  preheader: (t, params, ctx) => lines(t, params, ctx.locale).lead,
  body: (t, params, ctx) => {
    const text = lines(t, params, ctx.locale)
    return h(
      'div',
      null,
      h('p', { style: { margin: '0 0 12px', fontWeight: 600 } }, text.lead),
      h('p', { style: { margin: '0' } }, text.hint),
    )
  },
  text: (t, params, ctx) => {
    const text = lines(t, params, ctx.locale)
    return `${text.lead}\n\n${text.hint}`
  },
  link: (_params, ctx) => (typeof ctx.secrets.token === 'string' ? declarationLinkPath(ctx.secrets.token) : null),
  actionLabel: (t) => t('activities.email.declarationLink.action', 'Declare attendance'),
})

// --- The SZSP planning digest (SZSP copy view spec REQ-SZ04, DD-SZ10; #1020) ---

const szspPlanningParams = z
  .object({
    level: z.enum(SZSP_LEVELS),
    periodFrom: z.iso.date(),
    periodTo: z.iso.date(),
    deadlineDay: z.iso.date(),
    teams: z
      .array(z.object({ groupId: z.uuid(), name: z.string().max(200), unplanned: z.number().int().min(1) }).strict())
      .min(1)
      .max(100),
  })
  .strict()

export type SzspPlanningParams = z.output<typeof szspPlanningParams>

export const SZSP_PLANNING_DUE_TEMPLATE = 'activities.szsp_planning_due'

/** `YYYY-MM-DD` as the reader's weekday and date (UTC: a calendar date has no zone). */
function longDay(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  )
}

function szspPlanningCopy(t: TranslateWithFallbackFn, params: SzspPlanningParams, locale: string) {
  const sessions = params.teams.reduce((sum, team) => sum + team.unplanned, 0)
  const values = {
    count: sessions,
    from: longDay(params.periodFrom, locale),
    to: longDay(params.periodTo, locale),
    deadline: longDay(params.deadlineDay, locale),
  }
  return {
    subject: t(
      'activities.email.szspPlanning.subject',
      'Sessions to plan in SZSP: {count} — deadline {deadline}',
      values,
    ),
    lead: t(
      'activities.email.szspPlanning.lead',
      'Sessions from {from} to {to} are not marked as planned in PZPN’s SZSP yet. SZSP takes them until the end of {deadline}.',
      values,
    ),
    lines: params.teams.map((team) =>
      t('activities.email.szspPlanning.team', '{team}: {count}', { team: team.name, count: team.unplanned }),
    ),
    hint: t(
      'activities.email.szspPlanning.hint',
      'Open the PZPN page in Vereino, copy each session into SZSP and tick it as planned. Vereino never fills in SZSP for you.',
    ),
  }
}

/** The link of the digest: the "Do SZSP" list of its first team for the period. */
function szspPlanningLink(params: SzspPlanningParams): string {
  return szspViewPath(params.teams[0].groupId, { from: params.periodFrom, to: params.periodTo })
}

/** `activities.szsp_planning_due`: one recipient's digest of a period's unplanned school sessions (REQ-SZ04). */
export const szspPlanningDueTemplate = defineEmailTemplate<SzspPlanningParams>({
  id: SZSP_PLANNING_DUE_TEMPLATE,
  notificationType: 'activities.szsp_planning_due',
  optOut: 'never',
  params: szspPlanningParams,
  subject: (t, params, ctx) => szspPlanningCopy(t, params, ctx.locale).subject,
  preheader: (t, params, ctx) => szspPlanningCopy(t, params, ctx.locale).lead,
  body: (t, params, ctx) => {
    const copy = szspPlanningCopy(t, params, ctx.locale)
    return h(
      'div',
      null,
      h('p', { style: { margin: '0 0 12px', fontWeight: 600 } }, copy.lead),
      h(
        'ul',
        { style: { margin: '0 0 12px', paddingLeft: '20px' } },
        ...copy.lines.map((line, index) => h('li', { key: String(index) }, line)),
      ),
      h('p', { style: { margin: '0' } }, copy.hint),
    )
  },
  text: (t, params, ctx) => {
    const copy = szspPlanningCopy(t, params, ctx.locale)
    return [copy.lead, '', ...copy.lines.map((line) => `- ${line}`), '', copy.hint].join('\n')
  },
  link: (params) => szspPlanningLink(params),
  inAppLink: (params) => szspPlanningLink(params),
  actionLabel: (t) => t('activities.email.szspPlanning.action', 'Open the SZSP list'),
})

// --- The SZSP attendance lock digest (SZSP copy view spec REQ-SZ09, DD-SZ10; #1022) ---

const szspLockParams = z
  .object({
    level: z.enum(SZSP_LEVELS),
    periodFrom: z.iso.date(),
    periodTo: z.iso.date(),
    /** The earliest lock among the digest's sessions. */
    firstLockAt: z.iso.datetime(),
    timeZone: z.string().min(1).max(64),
    teams: z
      .array(z.object({ groupId: z.uuid(), name: z.string().max(200), sessions: z.number().int().min(1) }).strict())
      .min(1)
      .max(100),
  })
  .strict()

export type SzspLockParams = z.output<typeof szspLockParams>

export const SZSP_LOCK_DUE_TEMPLATE = 'activities.szsp_attendance_lock_due'

function szspLockCopy(t: TranslateWithFallbackFn, params: SzspLockParams, locale: string) {
  const sessions = params.teams.reduce((sum, team) => sum + team.sessions, 0)
  const values = { count: sessions, lock: formatDeadline(new Date(params.firstLockAt), locale, params.timeZone) }
  return {
    subject: t('activities.email.szspLock.subject', 'Attendance of {count} sessions locks in SZSP within 24 h', values),
    lead: t(
      'activities.email.szspLock.lead',
      'SZSP locks the attendance of these sessions from {lock}. They are not marked as copied to SZSP yet.',
      values,
    ),
    lines: params.teams.map((team) =>
      t('activities.email.szspLock.team', '{team}: {count}', { team: team.name, count: team.sessions }),
    ),
    hint: t(
      'activities.email.szspLock.hint',
      'Open the PZPN page in Vereino, copy each session’s attendance into SZSP and tick it as copied. Vereino never fills in SZSP for you.',
    ),
  }
}

/** The link of the digest: the "Do SZSP" list of its first team over the days of its sessions. */
function szspLockLink(params: SzspLockParams): string {
  return szspViewPath(params.teams[0].groupId, { from: params.periodFrom, to: params.periodTo })
}

/** `activities.szsp_attendance_lock_due`: one recipient's digest of sessions whose SZSP attendance locks soon. */
export const szspLockDueTemplate = defineEmailTemplate<SzspLockParams>({
  id: SZSP_LOCK_DUE_TEMPLATE,
  notificationType: SZSP_LOCK_DUE_TEMPLATE,
  optOut: 'never',
  params: szspLockParams,
  subject: (t, params, ctx) => szspLockCopy(t, params, ctx.locale).subject,
  preheader: (t, params, ctx) => szspLockCopy(t, params, ctx.locale).lead,
  body: (t, params, ctx) => {
    const copy = szspLockCopy(t, params, ctx.locale)
    return h(
      'div',
      null,
      h('p', { style: { margin: '0 0 12px', fontWeight: 600 } }, copy.lead),
      h(
        'ul',
        { style: { margin: '0 0 12px', paddingLeft: '20px' } },
        ...copy.lines.map((line, index) => h('li', { key: String(index) }, line)),
      ),
      h('p', { style: { margin: '0' } }, copy.hint),
    )
  },
  text: (t, params, ctx) => {
    const copy = szspLockCopy(t, params, ctx.locale)
    return [copy.lead, '', ...copy.lines.map((line) => `- ${line}`), '', copy.hint].join('\n')
  },
  link: (params) => szspLockLink(params),
  inAppLink: (params) => szspLockLink(params),
  actionLabel: (t) => t('activities.email.szspLock.action', 'Open the SZSP list'),
})

// --- The SZSP outline digest (SZSP copy view spec REQ-SZ10, DD-SZ10; #1023) ---

const szspOutlineParams = z
  .object({
    level: z.enum(SZSP_LEVELS),
    timeZone: z.string().min(1).max(64),
    /** How the link opens the first session: as its coach, or as a coordinator (the recipient leads no group of it). */
    perspective: z.enum(['coach', 'coordinator']),
    sessions: z
      .array(
        z
          .object({
            occurrenceId: z.uuid(),
            groupId: z.uuid(),
            team: z.string().max(200),
            startAt: z.iso.datetime(),
            endAt: z.iso.datetime(),
            /** SZSP's outline deadline: 3 h before the start. */
            deadlineAt: z.iso.datetime(),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict()

export type SzspOutlineParams = z.output<typeof szspOutlineParams>

export const SZSP_OUTLINE_DUE_TEMPLATE = 'activities.szsp_outline_due'

function szspOutlineCopy(t: TranslateWithFallbackFn, params: SzspOutlineParams, locale: string) {
  const first = params.sessions[0]
  const values = {
    count: params.sessions.length,
    deadline: formatDeadline(new Date(first.deadlineAt), locale, params.timeZone),
  }
  return {
    subject: t('activities.email.szspOutline.subject', 'Sessions without an outline for SZSP: {count}', values),
    lead: t(
      'activities.email.szspOutline.lead',
      'These sessions have no outline in Vereino yet. SZSP takes an outline until 3 hours before the session — the first one by {deadline}.',
      values,
    ),
    lines: params.sessions.map((session) => {
      const when = sessionWhenLabel(new Date(session.startAt), new Date(session.endAt), locale, params.timeZone)
      return t('activities.email.szspOutline.session', '{team}: {date}, {time} — outline by {deadline}', {
        team: session.team,
        date: when.date,
        time: when.time,
        deadline: formatDeadline(new Date(session.deadlineAt), locale, params.timeZone),
      })
    }),
    hint: t(
      'activities.email.szspOutline.hint',
      'Open the session in Vereino, write or attach its outline, then add the outline in SZSP. Vereino never fills in SZSP for you.',
    ),
  }
}

/** The link of the digest: the page of its first session, where the outline can be written or attached. */
function szspOutlineLink(params: SzspOutlineParams): string {
  const query = new URLSearchParams({ as: params.perspective })
  return `/club/occurrences/${encodeURIComponent(params.sessions[0].occurrenceId)}?${query.toString()}`
}

/** `activities.szsp_outline_due`: one recipient's digest of school sessions without an outline before SZSP's deadline. */
export const szspOutlineDueTemplate = defineEmailTemplate<SzspOutlineParams>({
  id: SZSP_OUTLINE_DUE_TEMPLATE,
  notificationType: SZSP_OUTLINE_DUE_TEMPLATE,
  optOut: 'never',
  params: szspOutlineParams,
  subject: (t, params, ctx) => szspOutlineCopy(t, params, ctx.locale).subject,
  preheader: (t, params, ctx) => szspOutlineCopy(t, params, ctx.locale).lead,
  body: (t, params, ctx) => {
    const copy = szspOutlineCopy(t, params, ctx.locale)
    return h(
      'div',
      null,
      h('p', { style: { margin: '0 0 12px', fontWeight: 600 } }, copy.lead),
      h(
        'ul',
        { style: { margin: '0 0 12px', paddingLeft: '20px' } },
        ...copy.lines.map((line, index) => h('li', { key: String(index) }, line)),
      ),
      h('p', { style: { margin: '0' } }, copy.hint),
    )
  },
  text: (t, params, ctx) => {
    const copy = szspOutlineCopy(t, params, ctx.locale)
    return [copy.lead, '', ...copy.lines.map((line) => `- ${line}`), '', copy.hint].join('\n')
  },
  link: (params) => szspOutlineLink(params),
  inAppLink: (params) => szspOutlineLink(params),
  actionLabel: (t) => t('activities.email.szspOutline.action', 'Open the session'),
})

export const activitiesEmailTemplates = [
  declarationLinkTemplate,
  szspPlanningDueTemplate,
  szspLockDueTemplate,
  szspOutlineDueTemplate,
]

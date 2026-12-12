// The reads of `enrolment` (sign-up form spec P-J2, P-J4, M-J1…M-J3, B-J1, REQ-J10, REQ-J11, REQ-J17; #799):
// - the public form of a section: the club's header, the reference date, the texts and the offered groups with their
//   fit rule and a `full` flag only (Q-J04: no counts);
// - the applicant's status view, read through the status link inside the slug's club (DD-J07): only that application;
// - the coordinator's list and detail: the sections the caller decides (BR-J5), the flags (REQ-J11), the computed
//   waiting numbers (DD-J09), the overdue rule (*Answer time*). Names are encrypted without a hash, so `q` filters in
//   memory over the already scoped rows (at most `LIST_CAP`); the Closed tab is not searchable.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import type { CalendarDate, Scope } from '@vereino/core'
import type { ApplicationTarget } from '../../groups/services/application-targets'
import type { PublicClubFrame } from '../../club_core/services/public-site'
import { Application } from '../data/entities'
import type { ApplicationListQuery } from '../data/validators'
import { deciderSections } from '../lib/access'
import { ageFitOf, ageOnReference, ageReferenceDate } from '../lib/age'
import {
  applicationFlags,
  closedTabSince,
  comparableName,
  isGroupFull,
  isOverdue,
  tabOf,
  tabStates,
  waitingNumbers,
  type ApplicationFlag,
  type ApplicationTab,
} from '../lib/applications'
import type { QuestionBlock, ReviewAnswerBlock } from '../lib/questions'
import { isDecidableState } from '../lib/states'
import { TRIAL_SESSIONS_LIMIT, canProposeTrial, canWithdrawTrial, trialOver } from '../lib/trials'
import {
  applicationTargets,
  candidatePersons,
  clubDay,
  courseQuote,
  groupFees,
  publicCourseFees,
  type GroupFee,
  type PublicCourseFee,
  enrolmentSettings,
  isOfferedGroup,
  publicSite,
  sectionNames,
  sessionFacts,
  upcomingGroupSessions,
  type EnrolmentScope,
  type OccurrenceFact,
} from './directory'
import type { CourseQuote } from '../../payments/services/course-quote'
import { applicationLinks } from './links'
import { applicantLocale } from './mail'
import { formQuestionBlocks, reviewAnswerBlocks } from './questions'

/** The most rows a list reads before it filters and pages in memory. */
export const LIST_CAP = 500

// --- The public form (P-J2) ---

export type PublicFormGroup = {
  id: string
  name: string
  kind: string
  ageFrom: number | null
  ageTo: number | null
  ageCategoryLabel: string | null
  fitRule: ApplicationTarget['fitRule']
  full: boolean
  /**
   * The group's course fees while the club publishes prices (course fees spec REQ-CF05, #1490): "{price} for {N}
   * sessions, {start}–{end}"; absent without one.
   */
  courses?: PublicCourseFee[]
}

export type PublicFormView = {
  club: PublicClubFrame['club']
  section: { name: string; slug: string }
  referenceDate: CalendarDate
  today: CalendarDate
  answerDays: number
  informationText: string | null
  rulesUrl: string | null
  privacyPolicyUrl: string | null
  contactPhone: string | null
  groups: PublicFormGroup[]
  /**
   * The questions of optional modules for this section (DD-J17, #1471), after the core fields; absent when no module
   * adds any, so the form without contributors is the form as before.
   */
  questions?: QuestionBlock[]
}

export type PublicFormResult =
  { status: 'ok'; value: PublicFormView } | { status: 'closed'; club: PublicClubFrame['club'] | null }

/**
 * REQ-J03: the form while the section and at least one public, active group accept applications. `locale` is the
 * form's language (the contributed questions are labelled in it; the club's language when unsupported or absent).
 */
export async function publicForm(
  container: AwilixContainer,
  clubSlug: string,
  sectionSlug: string,
  now: Date = new Date(),
  locale: string | null = null,
): Promise<PublicFormResult> {
  const found = await publicSite(container).applicationSection(clubSlug, sectionSlug)
  if (found.status !== 'ok') return { status: 'closed', club: found.frame?.club ?? null }
  const { frame, section } = found.value
  if (!section.acceptsApplications) return { status: 'closed', club: frame.club }
  const scope: EnrolmentScope = { tenantId: frame.tenantId, organizationId: frame.organizationId }
  const settings = await enrolmentSettings(container, scope)
  const today = clubDay(settings, now)
  const referenceDate = ageReferenceDate(today, settings.referenceDay)
  const [offered, todays] = await Promise.all([
    applicationTargets(container, scope, { sectionId: section.id, date: referenceDate }),
    applicationTargets(container, scope, { sectionId: section.id, date: today }),
  ])
  const fullToday = new Map(todays.map((target) => [target.groupId, isGroupFull(target)]))
  const courses = await publicCourseFees(container, scope, frame, section)
  const groups = offered.filter(isOfferedGroup).map((target) => ({
    id: target.groupId,
    name: target.name,
    kind: target.kind,
    ageFrom: target.ageFrom,
    ageTo: target.ageTo,
    ageCategoryLabel: target.ageCategoryLabel,
    fitRule: target.fitRule,
    full: fullToday.get(target.groupId) ?? false,
    ...(courses.has(target.groupId) ? { courses: courses.get(target.groupId) } : {}),
  }))
  if (groups.length === 0) return { status: 'closed', club: frame.club }
  const questions = await formQuestionBlocks(container, container.resolve<EntityManager>('em').fork(), {
    scope,
    sectionId: section.id,
    locale: applicantLocale(locale, settings.locale),
  })
  return {
    status: 'ok',
    value: {
      club: frame.club,
      section: { name: section.name, slug: section.slug },
      referenceDate,
      today,
      answerDays: settings.answerDays,
      informationText: settings.informationText,
      rulesUrl: settings.rulesUrl,
      privacyPolicyUrl: settings.privacyPolicyUrl,
      contactPhone: settings.contactPhone,
      groups,
      ...(questions.length > 0 ? { questions } : {}),
    },
  }
}

// --- The status page (P-J4) ---

export type StatusView = {
  club: PublicClubFrame['club']
  state: string
  kind: string
  sectionName: string
  groupName: string | null
  waitingNumber: number | null
  decisionReason: string | null
  confirmedAt: string | null
  decidedAt: string | null
  closedAt: string | null
  canWithdraw: boolean
  answerDays: number
  /** The proposed trial session while the application is in `trial` (P-J4, phase 4). */
  trial: { startAt: string; endAt: string; placeLabel: string | null; timeZone: string } | null
}

export type StatusResult =
  | { status: 'ok'; value: StatusView }
  | { status: 'expired' | 'used'; club: PublicClubFrame['club'] | null }
  | { status: 'unknown' }

/** DD-J07: the application behind a status link, looked up within the slug's club only. */
export async function statusView(container: AwilixContainer, clubSlug: string, token: string): Promise<StatusResult> {
  const club = await publicSite(container).clubFrame(clubSlug)
  if (club.status !== 'ok') return { status: 'unknown' }
  const scope: EnrolmentScope = { tenantId: club.value.tenantId, organizationId: club.value.organizationId }
  const em = container.resolve<EntityManager>('em').fork()
  const inspected = await applicationLinks(container).inspect(em, token, { scope })
  if (!inspected) return { status: 'unknown' }
  if (inspected.state !== 'active') return { status: inspected.state, club: club.value.club }
  const row = (
    await findWithDecryption(
      em,
      Application,
      { id: inspected.view.link.applicationId, ...scope, deletedAt: null },
      {},
      scope,
    )
  ).at(0)
  if (!row || row.state === 'unconfirmed') return { status: 'unknown' }
  const settings = await enrolmentSettings(container, scope)
  const [names, groups, number, sessions] = await Promise.all([
    sectionNames(container, scope, [row.sectionId], em),
    row.groupId
      ? applicationTargets(container, scope, {
          sectionId: row.sectionId,
          date: row.referenceDate,
          groupIds: [row.groupId],
        })
      : Promise.resolve([]),
    waitingNumberFor(em, scope, row),
    row.state === 'trial'
      ? sessionFacts(container, scope, [row.trialOccurrenceId])
      : Promise.resolve(new Map<string, OccurrenceFact>()),
  ])
  const session: OccurrenceFact | undefined = row.trialOccurrenceId ? sessions.get(row.trialOccurrenceId) : undefined
  return {
    status: 'ok',
    value: {
      club: club.value.club,
      state: row.state,
      kind: row.kind,
      sectionName: names.get(row.sectionId) ?? '—',
      groupName: groups[0]?.name ?? null,
      waitingNumber: number,
      decisionReason: row.state === 'rejected' ? (row.decisionReason ?? null) : null,
      confirmedAt: row.confirmedAt?.toISOString() ?? null,
      decidedAt: row.decidedAt?.toISOString() ?? null,
      closedAt: row.closedAt?.toISOString() ?? null,
      canWithdraw: isDecidableState(row.state),
      answerDays: settings.answerDays,
      trial:
        session && session.status !== 'cancelled'
          ? {
              startAt: session.startAt,
              endAt: session.endAt,
              placeLabel: session.placeLabel,
              timeZone: settings.timeZone,
            }
          : null,
    },
  }
}

async function waitingNumberFor(
  em: EntityManager,
  scope: EnrolmentScope,
  row: Pick<Application, 'id' | 'groupId' | 'state'>,
): Promise<number | null> {
  if (row.state !== 'waiting' || !row.groupId) return null
  const rows = await em.find(
    Application,
    { ...scope, groupId: row.groupId, state: 'waiting', deletedAt: null },
    { fields: ['id', 'groupId', 'waitingSince'] },
  )
  return (
    waitingNumbers(
      rows.map((entry) => ({ id: entry.id, groupId: entry.groupId ?? null, waitingSince: entry.waitingSince ?? null })),
    ).get(row.id) ?? null
  )
}

// --- The coordinator's list and detail (M-J2, M-J3, B-J1) ---

export type ApplicationListItem = {
  id: string
  sectionId: string
  sectionName: string
  groupId: string | null
  groupName: string | null
  chooseForUs: boolean
  kind: string
  state: string
  tab: ApplicationTab | null
  participantName: string
  age: number | null
  referenceDate: string
  confirmedAt: string | null
  closedAt: string | null
  waitingNumber: number | null
  flags: ApplicationFlag[]
  updatedAt: string
}

export type ApplicationList = {
  items: ApplicationListItem[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

type ListContext = {
  container: AwilixContainer
  scope: EnrolmentScope
  grants: Scope
  now?: Date
  /** The reader's language (the contributed answers are labelled in it); the club's language when absent. */
  locale?: string | null
}

function participantName(row: Application): string {
  return [row.participantFirstName, row.participantLastName].filter(Boolean).join(' ')
}

/** The facts the flags and numbers need, read once for a set of rows. */
async function listFacts(ctx: ListContext, em: EntityManager, rows: readonly Application[], today: CalendarDate) {
  const sectionIds = [...new Set(rows.map((row) => row.sectionId))]
  const groupIds = [...new Set(rows.flatMap((row) => (row.groupId ? [row.groupId] : [])))]
  const trialIds = rows.flatMap((row) =>
    row.state === 'trial' && row.trialOccurrenceId ? [row.trialOccurrenceId] : [],
  )
  const [names, sessions, waiting, ...targetLists] = await Promise.all([
    sectionNames(ctx.container, ctx.scope, sectionIds, em),
    sessionFacts(ctx.container, ctx.scope, trialIds),
    groupIds.length > 0
      ? em.find(
          Application,
          { ...ctx.scope, groupId: { $in: groupIds }, state: 'waiting', deletedAt: null },
          { fields: ['id', 'groupId', 'waitingSince'] },
        )
      : Promise.resolve([]),
    ...sectionIds.map((sectionId) => applicationTargets(ctx.container, ctx.scope, { sectionId, date: today })),
  ])
  const targets = new Map(targetLists.flat().map((target) => [target.groupId, target]))
  const numbers = waitingNumbers(
    waiting.map((entry) => ({
      id: entry.id,
      groupId: entry.groupId ?? null,
      waitingSince: entry.waitingSince ?? null,
    })),
  )
  return { names, targets, numbers, sessions }
}

function listItem(
  row: Application,
  facts: Awaited<ReturnType<typeof listFacts>>,
  answerDays: number,
  now: Date,
): ApplicationListItem {
  const target = row.groupId ? facts.targets.get(row.groupId) : undefined
  // A trial whose session is over (or cancelled, or gone) waits for the coordinator's decision again (M-J2).
  const over =
    row.state === 'trial' && trialOver(row.trialOccurrenceId ? facts.sessions.get(row.trialOccurrenceId) : null, now)
  const overdue = isOverdue(
    { state: row.state, confirmedAt: row.confirmedAt ?? null, trialOver: over },
    answerDays,
    now,
  )
  return {
    id: row.id,
    sectionId: row.sectionId,
    sectionName: facts.names.get(row.sectionId) ?? '—',
    groupId: row.groupId ?? null,
    groupName: target?.name ?? null,
    chooseForUs: !row.groupId,
    kind: row.kind,
    state: row.state,
    tab: tabOf(row.state, over),
    participantName: participantName(row),
    age:
      row.participantBirthDate && !row.anonymizedAt
        ? ageOnReference(row.participantBirthDate, row.referenceDate)
        : null,
    referenceDate: row.referenceDate,
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    closedAt: row.closedAt?.toISOString() ?? null,
    waitingNumber: facts.numbers.get(row.id) ?? null,
    flags: applicationFlags({
      groupClosed: Boolean(target && !target.isActive) && isDecidableState(row.state),
      ageFit: row.ageFit,
      groupFull: Boolean(target && isGroupFull(target)) && isDecidableState(row.state),
      wantsTrial: row.wantsTrial,
      duplicates: row.duplicateCandidates?.length ?? 0,
      overdue,
    }),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function sortItems(tab: ApplicationTab, items: ApplicationListItem[]): ApplicationListItem[] {
  const time = (value: string | null) => (value ? Date.parse(value) : 0)
  if (tab === 'closed') return items.sort((a, b) => time(b.closedAt) - time(a.closedAt))
  if (tab === 'waiting') {
    return items.sort(
      (a, b) =>
        (a.groupName ?? '').localeCompare(b.groupName ?? '') ||
        (a.groupId ?? '').localeCompare(b.groupId ?? '') ||
        (a.waitingNumber ?? 0) - (b.waitingNumber ?? 0),
    )
  }
  return items.sort((a, b) => time(a.confirmedAt) - time(b.confirmedAt))
}

/** M-J2 / B-J1: the caller's applications of one tab, filtered, flagged and paged. */
export async function listApplications(ctx: ListContext, query: ApplicationListQuery): Promise<ApplicationList> {
  const now = ctx.now ?? new Date()
  const sections = deciderSections(ctx.grants)
  const empty = { items: [], total: 0, page: query.page, pageSize: query.pageSize, totalPages: 0 }
  if (sections !== 'all' && sections.length === 0) return empty
  const allowedSections =
    sections === 'all'
      ? query.sectionId
        ? [query.sectionId]
        : null
      : query.sectionId
        ? sections.filter((id) => id === query.sectionId)
        : sections
  if (allowedSections && allowedSections.length === 0) return empty
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const settings = await enrolmentSettings(ctx.container, ctx.scope)
  const today = clubDay(settings, now)
  const rows = await findWithDecryption(
    em,
    Application,
    {
      ...ctx.scope,
      deletedAt: null,
      state: { $in: tabStates(query.tab) },
      ...(allowedSections ? { sectionId: { $in: allowedSections } } : {}),
      ...(query.groupId ? { groupId: query.groupId } : {}),
      ...(query.tab === 'closed' ? { closedAt: { $gte: closedTabSince(now) } } : {}),
    },
    { orderBy: { confirmedAt: 'asc', id: 'asc' }, limit: LIST_CAP },
    ctx.scope,
  )
  const facts = await listFacts(ctx, em, rows, today)
  let items = rows.map((row) => listItem(row, facts, settings.answerDays, now)).filter((item) => item.tab === query.tab)
  if (query.overdue) items = items.filter((item) => item.flags.includes('overdue'))
  if (query.q && query.tab !== 'closed') {
    const words = comparableName(query.q).split(' ').filter(Boolean)
    items = items.filter((item) => {
      const name = comparableName(item.participantName)
      return words.every((word) => name.includes(word))
    })
  }
  items = sortItems(query.tab, items)
  const total = items.length
  const start = (query.page - 1) * query.pageSize
  return {
    items: items.slice(start, start + query.pageSize),
    total,
    page: query.page,
    pageSize: query.pageSize,
    totalPages: Math.ceil(total / query.pageSize),
  }
}

export type ApplicationDetail = ApplicationListItem & {
  participantFirstName: string | null
  participantLastName: string | null
  participantBirthDate: string | null
  guardianFirstName: string | null
  guardianLastName: string | null
  email: string | null
  phone: string | null
  note: string | null
  wantsTrial: boolean
  experience: string | null
  ageFit: string
  decisionReason: string | null
  decidedAt: string | null
  createdAt: string
  anonymized: boolean
  duplicates: {
    personId: string
    role: string
    reason: string
    /** The existing person's name and birth date (null when the person is gone), for the accept sheet (DD-J11). */
    name: string | null
    birthDate: string | null
    hasAccount: boolean
    /** The participant candidates this person guards today (#1053: the sheet's new-guardian warning). */
    wardIds: string[]
  }[]
  groups: {
    id: string
    name: string
    full: boolean
    placesLimit: number | null
    occupied: number
    ageFit: string
    /** The group's fees valid today (Q-J06); empty when the group is not public or has none. */
    fees: GroupFee[]
    /** The day of the group's next planned session (the accept sheet's default start day, M-J3); null without one. */
    nextSessionDay: string | null
  }[]
  /** The club's today: the earliest start day of an acceptance (BR-J6). */
  today: string
  /** The last day of the season the application counts for (DD-J03); null without a season. */
  seasonEndsOn: string | null
  /** The person and membership an accepted application became (phase 3). */
  acceptedMembershipId: string | null
  acceptedChildPersonId: string | null
  acceptedGuardianPersonId: string | null
  canDecide: boolean
  /** The proposed trial session and its outcome (phase 4, #801); null when none was proposed. */
  trial: TrialSessionView | null
  /** Q-J07: a trial session may be proposed now (one at a time). */
  canProposeTrial: boolean
  /** The proposed session has not started yet, so the coordinator may withdraw it. */
  canWithdrawTrial: boolean
  /**
   * The answers to the questions of optional modules (DD-J17, #1471), by module; empty without contributors or
   * answers, and for an anonymised application. The review page hands them to its spot, never renders them itself.
   */
  questionAnswers: ReviewAnswerBlock[]
}

/** A session as the trial sheet and the application show it. */
export type TrialSessionView = {
  occurrenceId: string
  activityName: string | null
  startAt: string
  endAt: string
  placeLabel: string | null
  status: string
  outcome: 'present' | 'absent' | null
  over: boolean
}

function trialSessionView(fact: OccurrenceFact, outcome: 'present' | 'absent' | null, now: Date): TrialSessionView {
  return {
    occurrenceId: fact.id,
    activityName: fact.activityName,
    startAt: fact.startAt,
    endAt: fact.endAt,
    placeLabel: fact.placeLabel,
    status: fact.status,
    outcome,
    over: trialOver(fact, now),
  }
}

/** M-J3: one application of a section the caller decides; null for any other (404, BR-J5). */
export async function applicationDetail(ctx: ListContext, id: string): Promise<ApplicationDetail | null> {
  const now = ctx.now ?? new Date()
  const sections = deciderSections(ctx.grants)
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const row = (
    await findWithDecryption(
      em,
      Application,
      { id, ...ctx.scope, deletedAt: null, state: { $ne: 'unconfirmed' } },
      {},
      ctx.scope,
    )
  ).at(0)
  if (!row || (sections !== 'all' && !sections.includes(row.sectionId))) return null
  const settings = await enrolmentSettings(ctx.container, ctx.scope)
  const today = clubDay(settings, now)
  const facts = await listFacts(ctx, em, [row], today)
  const item = listItem(row, facts, settings.answerDays, now)
  const reference = await applicationTargets(ctx.container, ctx.scope, {
    sectionId: row.sectionId,
    date: row.referenceDate,
  })
  const birthDate = row.anonymizedAt ? null : (row.participantBirthDate ?? null)
  const stored = row.duplicateCandidates ?? []
  const [fees, candidates, sessions] = await Promise.all([
    groupFees(ctx.container, ctx.scope, row.sectionId),
    // Every decider of the section sees the possible duplicates and may reuse one on accept (J-J05, #800).
    candidatePersons(ctx.container, ctx.scope, [...new Set(stored.map((entry) => entry.personId))], today),
    sessionFacts(ctx.container, ctx.scope, [row.trialOccurrenceId]),
  ])
  const session = row.trialOccurrenceId ? sessions.get(row.trialOccurrenceId) : undefined
  const active = reference.filter((target) => target.isActive)
  const nextSessions = isDecidableState(row.state)
    ? await Promise.all(
        active.map(async (target) => {
          const next = await upcomingGroupSessions(ctx.container, ctx.scope, target.groupId, now, 1)
          return [target.groupId, next.at(0)?.occurrenceDate ?? null] as const
        }),
      )
    : []
  const nextSessionDays = new Map<string, string | null>(nextSessions)
  const questionAnswers = row.anonymizedAt
    ? []
    : await reviewAnswerBlocks(ctx.container, em, {
        scope: ctx.scope,
        sectionId: row.sectionId,
        applicationId: row.id,
        locale: applicantLocale(ctx.locale, settings.locale),
      })
  const groups = active.map((target) => {
    const todays = facts.targets.get(target.groupId)
    return {
      id: target.groupId,
      name: target.name,
      full: todays ? isGroupFull(todays) : false,
      placesLimit: target.placesLimit,
      occupied: todays?.occupied ?? target.occupied,
      ageFit: birthDate ? ageFitOf(birthDate, row.referenceDate, target.fitRule) : 'unknown',
      fees: fees.get(target.groupId) ?? [],
      nextSessionDay: nextSessionDays.get(target.groupId) ?? null,
    }
  })
  return {
    ...item,
    participantFirstName: row.participantFirstName ?? null,
    participantLastName: row.participantLastName ?? null,
    participantBirthDate: birthDate,
    guardianFirstName: row.guardianFirstName ?? null,
    guardianLastName: row.guardianLastName ?? null,
    email: row.guardianEmail ?? null,
    phone: row.guardianPhone ?? null,
    note: row.note ?? null,
    wantsTrial: row.wantsTrial,
    experience: row.experience ?? null,
    ageFit: row.ageFit,
    decisionReason: row.decisionReason ?? null,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    anonymized: Boolean(row.anonymizedAt),
    duplicates: stored.map((entry) => {
      const person = candidates.get(entry.personId)
      return {
        ...entry,
        name: person?.name ?? null,
        birthDate: person?.birthDate ?? null,
        hasAccount: person?.hasAccount ?? false,
        wardIds: person?.wardIds ?? [],
      }
    }),
    groups,
    today,
    seasonEndsOn: reference[0]?.seasonEndsOn ?? null,
    acceptedMembershipId: row.acceptedMembershipId ?? null,
    acceptedChildPersonId: row.acceptedChildPersonId ?? null,
    acceptedGuardianPersonId: row.acceptedGuardianPersonId ?? null,
    canDecide: isDecidableState(row.state),
    trial: session ? trialSessionView(session, row.trialOutcome ?? null, now) : null,
    canProposeTrial:
      !row.anonymizedAt && canProposeTrial(row.state, row.state === 'trial' ? (session ?? null) : null, now),
    canWithdrawTrial: canWithdrawTrial(row.state, session ?? null, now),
    questionAnswers,
  }
}

// --- The trial-session picker (M-J3 Trial sheet, phase 4) ---

export type TrialSessionOptions = {
  groupId: string | null
  items: TrialSessionView[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

/**
 * The next planned sessions of the application's group — or of `groupId`, a live group of its section — for the trial
 * sheet; null for an application the caller does not decide (404, BR-J5), `'group_invalid'` for another group.
 */
export async function trialSessionOptions(
  ctx: ListContext,
  id: string,
  groupId?: string,
): Promise<TrialSessionOptions | 'group_invalid' | null> {
  const now = ctx.now ?? new Date()
  const sections = deciderSections(ctx.grants)
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const row = await em.findOne(
    Application,
    { id, ...ctx.scope, deletedAt: null, state: { $ne: 'unconfirmed' } },
    { fields: ['id', 'sectionId', 'groupId', 'referenceDate'] },
  )
  if (!row || (sections !== 'all' && !sections.includes(row.sectionId))) return null
  const target = groupId ?? row.groupId ?? null
  const page = (items: TrialSessionView[]) => ({
    groupId: target,
    items,
    total: items.length,
    page: 1,
    pageSize: TRIAL_SESSIONS_LIMIT,
    totalPages: items.length > 0 ? 1 : 0,
  })
  if (!target) return page([])
  const live = await applicationTargets(ctx.container, ctx.scope, {
    sectionId: row.sectionId,
    date: row.referenceDate,
    groupIds: [target],
  })
  if (!live.at(0)?.isActive) return 'group_invalid'
  const sessions = await upcomingGroupSessions(ctx.container, ctx.scope, target, now, TRIAL_SESSIONS_LIMIT)
  return page(sessions.filter((fact) => fact.groupId === target).map((fact) => trialSessionView(fact, null, now)))
}

/** The course quote of a group for the accept sheet (course fees spec J-CF03 step 3, #1490). */
export type CourseQuoteOption = { groupId: string; startOn: CalendarDate; quote: CourseQuote | null }

/**
 * The course fee an application's child accepted into `groupId` on `startOn` will be charged (`payments.courseQuote`;
 * course fees spec J-CF03 step 3, REQ-CF03, #1490): null for an application the caller does not decide (404, BR-J5),
 * `group_invalid` for a group that is no live group of its section; `quote` null when the group has no course fee.
 */
export async function courseQuoteOption(
  ctx: ListContext,
  id: string,
  groupId: string,
  startOn: CalendarDate,
): Promise<CourseQuoteOption | 'group_invalid' | null> {
  const sections = deciderSections(ctx.grants)
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const row = await em.findOne(
    Application,
    { id, ...ctx.scope, deletedAt: null, state: { $ne: 'unconfirmed' } },
    { fields: ['id', 'sectionId', 'referenceDate'] },
  )
  if (!row || (sections !== 'all' && !sections.includes(row.sectionId))) return null
  const live = await applicationTargets(ctx.container, ctx.scope, {
    sectionId: row.sectionId,
    date: row.referenceDate,
    groupIds: [groupId],
  })
  if (!live.at(0)?.isActive) return 'group_invalid'
  return { groupId, startOn, quote: await courseQuote(ctx.container, ctx.scope, { groupId, startOn }) }
}

/** REQ-J17: the club's overdue applications (the administrator's dashboard widget). */
export async function overdueCount(ctx: ListContext): Promise<number> {
  const list = await listApplications(ctx, {
    tab: 'new',
    overdue: '1',
    page: 1,
    pageSize: 1,
  })
  return list.total
}

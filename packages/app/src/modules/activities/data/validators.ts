// Request schemas of `activities`, shared by routes (OpenAPI) and commands. Public schemas never accept tenant or
// organization ids (`.strict()` rejects them). The recurrence rule is the stored text of the foundation II subset
// (`FREQ=WEEKLY;BYDAY=TU;UNTIL=20270630`, optionally with an `EXDATE:` line); the foundation's parse service answers
// 422 `recurrence_unsupported` / `recurrence_invalid`. Wall times are club-zone `HH:mm` or `HH:mm:ss`.
import { z } from 'zod'
import { isLocalTime } from '@vereino/core'
import { calendarDateSchema } from '@/modules/foundation'
import { ABSENCE_CATEGORIES, ABSENCE_NOTICE_KINDS } from '../lib/absence-notices'
import { ACTIVITY_TYPES, OCCURRENCE_STATUSES, type ActivityType } from '../lib/activities-rules'
import { RESULT_ITEMS_MAX, RESULT_PLACE_MAX, RESULT_VALUE_MAX, duplicatePersonIds } from '../lib/competition-results'
import { CLUB_EVENT_FILE_KINDS, CLUB_EVENT_PICTURE_KINDS, MAX_PICTURE_MARKS } from '../lib/club-event-files'
import {
  CLUB_EVENT_DESCRIPTION_MAX,
  CLUB_EVENT_NAME_MAX,
  CLUB_EVENT_NAME_MIN,
  CLUB_EVENT_REASON_MAX,
  CLUB_EVENT_REASON_MIN,
  CLUB_EVENT_SLUG_MAX,
  CLUB_EVENT_SLUG_MIN,
  CLUB_EVENT_SLUG_PATTERN,
  MAX_VISITING_TEAMS,
  PART_CATEGORY_MAX,
  PART_TITLE_MAX,
  PART_TITLE_MIN,
  PART_TYPES,
} from '../lib/club-events'
import { MAX_CONFIRM_BY_MINUTES } from '../lib/confirm-by'
import { MAX_GATHERING_MINUTES } from '../lib/gathering'
import { CORRECTION_REASON_MIN, SUBSTITUTION_REASON_MAX } from '../lib/substitutions'
import { VENUE_ADDRESS_MAX, VENUE_ADDRESS_MIN, VENUE_NAME_MAX, VENUE_NAME_MIN } from '../lib/venue'
import {
  ACTUAL_ATTENDANCE,
  DECLARED_VALUES,
  MAX_CONFIRM_TIMEOUT_HOURS,
  MINOR_DECLARATION_MODES,
  POLICY_SCOPES,
  TIMEOUT_DEFAULTS,
} from '../lib/policy'
import {
  FIXTURE_MAX_ROWS,
  FIXTURE_ROUND_MAX,
  FIXTURE_TEAM_MAX,
  FIXTURE_VENUE_MAX,
  MATCH_MINUTES_DEFAULT,
  MATCH_MINUTES_MAX,
  MATCH_MINUTES_MIN,
} from '../lib/fixture-import'
import { PUBLIC_NOTES_INPUT_MAX } from '../lib/public-notes'
import { RESULT_NOTE_MAX, SCORE_MAX } from '../lib/score'
import { SZSP_CODE_PATTERN, SZSP_EVENT_KINDS } from '../lib/szsp-dictionary'

const nameSchema = z.string().trim().min(1).max(200)
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional()
const localTimeSchema = z.string().refine(isLocalTime, { error: 'Expected a HH:mm wall time' })
const instantSchema = z.iso.datetime({ offset: true })
const externalTeamIds = z.array(z.uuid()).max(50)
const booleanQuery = z.enum(['true', 'false']).optional()
/** A list flag as the README writes it (`unassigned=1`) or as a boolean query (`true`). */
const flagQuery = z.enum(['1', 'true', '0', 'false']).optional()
/** The default gathering time of a series or event in minutes before the start (DD-43); null clears it. */
const gatheringMinutesSchema = z.number().int().min(1).max(MAX_GATHERING_MINUTES).nullable().optional()
/** The default declaration deadline of a series or event in minutes before the start (REQ-A07); null clears it. */
const confirmByMinutesSchema = z.number().int().min(1).max(MAX_CONFIRM_BY_MINUTES).nullable().optional()
/**
 * The organiser's public notes on a one-off event (#1576): plain text; the command trims it, stores an empty one as
 * null and answers 422 `public_notes_too_long` above 2000 characters or `public_notes_requires_one_off` on a series.
 */
const publicNotesSchema = z.string().max(PUBLIC_NOTES_INPUT_MAX).nullable().optional()

/**
 * A venue typed in instead of a club place (REQ-A08, DD-A03): a public address, plain text. The commands answer 422
 * `venue_or_place_required` for both a place and a venue or neither, `venue_requires_one_off` for a venue on a series.
 */
export const venueSchema = z
  .object({
    name: z.string().trim().min(VENUE_NAME_MIN).max(VENUE_NAME_MAX),
    address: z.string().trim().min(VENUE_ADDRESS_MIN).max(VENUE_ADDRESS_MAX),
  })
  .strict()

/**
 * An SZSP event type or subtype code of the club's dictionary (SZSP copy view spec phase 2, REQ-SZ05; #1021); null
 * clears it (inherit). The command checks it against the club's dictionary (400 `szsp_type_unknown`).
 */
const szspCodeSchema = z.string().trim().regex(SZSP_CODE_PATTERN).nullable().optional()

/** The SZSP pair of a series or a session, set together (DD-SZ05). */
const szspSelectionShape = {
  szspEventType: szspCodeSchema,
  szspEventSubtype: szspCodeSchema,
}

const listQueryBase = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  sortDir: z.enum(['asc', 'desc']).optional(),
  ids: z.string().optional(),
}

/** The fields a recurring series or a one-off activity is planned with. */
const activityShape = {
  groupId: z.uuid(),
  name: nameSchema,
  type: z.enum(ACTIVITY_TYPES),
  /** A club place or, for a one-off activity only, a typed `venue` (REQ-A08) — exactly one. */
  placeId: z.uuid().optional(),
  venue: venueSchema.optional(),
  coachPersonId: z.uuid().nullable().optional(),
  opponentExternalTeamId: z.uuid().nullable().optional(),
  invitedExternalTeamIds: externalTeamIds.optional(),
  /** The rule text; null or absent for a one-off activity on `startsOn`. */
  recurrenceRule: z.string().trim().max(2000).nullable().optional(),
  /** Exception dates added to the rule's `EXDATE` line. */
  exdates: z.array(calendarDateSchema).max(366).optional(),
  startsOn: calendarDateSchema,
  endsOn: calendarDateSchema.nullable().optional(),
  startTime: localTimeSchema,
  endTime: localTimeSchema,
  gatheringMinutesBefore: gatheringMinutesSchema,
  confirmByMinutesBefore: confirmByMinutesSchema,
  description: optionalText(4000),
  publicNotes: publicNotesSchema,
  isActive: z.boolean().optional(),
  /** An away trip (#96). */
  isAway: z.boolean().optional(),
  ...szspSelectionShape,
}

export const activityCreateSchema = z.object(activityShape).strict()

/** The group of an activity is fixed; everything else may change and re-plans the future sessions. */
export const activityUpdateSchema = z
  .object({
    id: z.uuid(),
    name: nameSchema.optional(),
    type: z.enum(ACTIVITY_TYPES).optional(),
    /** A club place replaces a typed venue and a typed venue a club place (REQ-A08); not both. */
    placeId: z.uuid().optional(),
    venue: venueSchema.optional(),
    coachPersonId: z.uuid().nullable().optional(),
    opponentExternalTeamId: z.uuid().nullable().optional(),
    invitedExternalTeamIds: externalTeamIds.optional(),
    recurrenceRule: z.string().trim().max(2000).nullable().optional(),
    exdates: z.array(calendarDateSchema).max(366).optional(),
    startsOn: calendarDateSchema.optional(),
    endsOn: calendarDateSchema.nullable().optional(),
    startTime: localTimeSchema.optional(),
    endTime: localTimeSchema.optional(),
    gatheringMinutesBefore: gatheringMinutesSchema,
    confirmByMinutesBefore: confirmByMinutesSchema,
    description: optionalText(4000),
    publicNotes: publicNotesSchema,
    isActive: z.boolean().optional(),
    isAway: z.boolean().optional(),
    ...szspSelectionShape,
  })
  .strict()

export const activityDeleteSchema = z.object({ id: z.uuid() }).strict()

/** The preview of a new series, or of an edit of `activityId` (its own movable sessions do not block it). */
export const activityPreviewSchema = z.object({ ...activityShape, activityId: z.uuid().optional() }).strict()

export const activityListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['name', 'type', 'startsOn', 'createdAt', 'updatedAt']).optional(),
  search: z.string().trim().min(1).max(200).optional(),
  sectionId: z.uuid().optional(),
  groupId: z.uuid().optional(),
  type: z.enum(ACTIVITY_TYPES).optional(),
  isActive: booleanQuery,
})

/**
 * A one-off event for one group (REQ-027): its instants may span several days (a weekend tournament). It takes place
 * at a club place or a typed `venue` (REQ-A08), exactly one; `isAway` defaults to on with a venue (Q-A25).
 */
export const eventCreateSchema = z
  .object({
    groupId: z.uuid(),
    type: z.enum(ACTIVITY_TYPES),
    name: nameSchema,
    placeId: z.uuid().optional(),
    venue: venueSchema.optional(),
    startsAt: instantSchema,
    endsAt: instantSchema,
    coachPersonId: z.uuid().nullable().optional(),
    /** The opponent of a `sparring` or a `match` (a `groups` external team). */
    opponentExternalTeamId: z.uuid().nullable().optional(),
    invitedExternalTeamIds: externalTeamIds.optional(),
    isAway: z.boolean().optional(),
    gatheringMinutesBefore: gatheringMinutesSchema,
    confirmByMinutesBefore: confirmByMinutesSchema,
    description: optionalText(4000),
    publicNotes: publicNotesSchema,
  })
  .strict()

/** Moving or re-staffing one session detaches it from its series. */
export const occurrenceUpdateSchema = z
  .object({
    id: z.uuid(),
    startAt: instantSchema.optional(),
    endAt: instantSchema.optional(),
    /** A club place, or a typed `venue` for a session of a one-off activity (REQ-A08); either replaces the other. */
    placeId: z.uuid().optional(),
    venue: venueSchema.optional(),
    coachPersonId: z.uuid().nullable().optional(),
    /** The session's own gathering instant (DD-43; 422 at or after the start); null removes it. */
    gatheringAt: instantSchema.nullable().optional(),
    /**
     * The session's own declaration deadline (REQ-A07; 422 at or after the start, over 14 days before it, or in the
     * past); null removes it. Omitted, a moved session keeps its offset.
     */
    confirmBy: instantSchema.nullable().optional(),
    ...szspSelectionShape,
  })
  .strict()

export const occurrenceCancelSchema = z
  .object({
    id: z.uuid(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict()

/** Restoring a cancelled session (REQ-A05): the administrator's reason, 3–500 characters once trimmed. */
export const occurrenceRestoreSchema = z
  .object({
    id: z.uuid(),
    reason: z.string().trim().min(3).max(500),
  })
  .strict()

/** Reopening a done session (foundation II AC-G02, #588): the administrator's reason, 3–500 characters once trimmed. */
export const occurrenceReopenSchema = occurrenceRestoreSchema

/** `POST /api/activities/occurrences/{id}/absence` (E06-S13 #95): the assigned coach's optional reason. */
export const occurrenceAbsenceSchema = z
  .object({
    id: z.uuid(),
    reason: z.string().max(SUBSTITUTION_REASON_MAX).nullable().optional(),
  })
  .strict()

/** `POST /api/activities/occurrences/{id}/coach` (E06-S13 #95): the substitute (or the own coach back) and a reason. */
export const occurrenceAssignCoachSchema = z
  .object({
    id: z.uuid(),
    coachPersonId: z.uuid(),
    reason: z.string().max(SUBSTITUTION_REASON_MAX).nullable().optional(),
  })
  .strict()

/**
 * `POST /api/activities/occurrences/{id}/coach-correction` (coach substitutions spec REQ-CS06, BR-CS6; #1582): the coach
 * who really led the closed session and the required reason (3–200 characters after trimming).
 */
export const occurrenceCorrectCoachSchema = z
  .object({
    id: z.uuid(),
    coachPersonId: z.uuid(),
    reason: z.string().trim().min(CORRECTION_REASON_MIN).max(SUBSTITUTION_REASON_MAX),
  })
  .strict()

/** `activities.occurrences.take_over` (REQ-A14): the caller takes a session without a coach; nothing else is sent. */
export const occurrenceTakeOverSchema = z.object({ id: z.uuid() }).strict()

/** `POST /api/activities/occurrences/{id}/cover-requests` (#1581, BR-CS1): the session and an optional note. */
export const coverRequestOpenSchema = z
  .object({
    id: z.uuid(),
    note: z.string().max(SUBSTITUTION_REASON_MAX).nullable().optional(),
  })
  .strict()

/** Accept, confirm and withdraw a cover request (#1581): the request and the version the client saw. */
export const coverRequestDecisionSchema = z
  .object({
    id: z.uuid(),
    updatedAt: z.string().min(1).optional(),
  })
  .strict()

/** Decline an accepted cover request (#1581): also an optional reason, kept only in the audit log (the requester and the
 * acceptor are told of the decline, not of the reason). */
export const coverRequestDeclineSchema = coverRequestDecisionSchema
  .extend({ reason: z.string().max(SUBSTITUTION_REASON_MAX).nullable().optional() })
  .strict()

/** `activities.cover_requests.settle` — the `activities:cover-requests` job (#1581, BR-CS4, BR-CS5). */
export const settleCoverRequestsSchema = z.object({ now: instantSchema.optional() }).strict()

export const occurrenceListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['startAt', 'occurrenceDate', 'createdAt', 'updatedAt']).optional(),
  status: z.enum(OCCURRENCE_STATUSES).optional(),
  /** Sessions on or after this club-zone date (by slot date). */
  from: calendarDateSchema.optional(),
  /** Sessions on or before this club-zone date (by slot date). */
  to: calendarDateSchema.optional(),
  sectionId: z.uuid().optional(),
  groupId: z.uuid().optional(),
  activityId: z.uuid().optional(),
  needsReschedule: booleanQuery,
  /** E06-S13 #95: planned sessions without a coach ("Needing a coach"). */
  unassigned: flagQuery,
  /** E06-S13 #95: planned sessions that ended 24 hours ago or more ("Unsettled"). */
  unsettled: flagQuery,
})

/** The daily generator's input: `today` only for an operator run (the job uses the club's today). */
export const generateOccurrencesSchema = z.object({ today: calendarDateSchema.optional() }).strict()

// --- Declarations, policies and calendars (#32) ---

/** `POST /api/activities/attendance/declare`: one person's declaration for one session. */
export const attendanceDeclareSchema = z
  .object({
    occurrenceId: z.uuid(),
    personId: z.uuid(),
    declared: z.enum(DECLARED_VALUES),
  })
  .strict()

/** `POST /api/activities/declaration-links` (REQ-017): the address and the session of the public page it came from. */
export const declarationLinkRequestSchema = z
  .object({
    email: z.email().max(254),
    clubSlug: z.string().min(1).max(100),
    occurrencePublicRef: z.uuid(),
  })
  .strict()

/** `POST /api/activities/declaration-links/{token}` (REQ-017): whom and what; the session comes from the link. */
export const declarationLinkDeclareSchema = z
  .object({
    personId: z.uuid(),
    declared: z.enum(DECLARED_VALUES),
  })
  .strict()

/** `activities.attendance.declare_by_link`: the route's body plus the raw token from the path. */
export const declareByLinkSchema = declarationLinkDeclareSchema.extend({ token: z.string().min(1).max(200) }).strict()

/** `activities.declaration_links.remind_unanswered` (#2101): the session whose unanswered families are reminded. */
export const remindUnansweredSchema = z.object({ id: z.uuid() }).strict()

/** `activities.declaration_links.send_reminders` (job): `now` replays another evening (operators, tests). */
export const sendRemindersSchema = z.object({ now: instantSchema.optional() }).strict()

/** `activities.declaration_links.purge_dead` (engineering standards S9.5; #525): the operator CLI's `--now`. */
export const purgeDeclarationLinksSchema = z.object({ now: instantSchema.optional() }).strict()

/** `activities.club_event_pictures.release_files` (#1052): the operator CLI's `--now`. */
export const releasePictureFilesSchema = z.object({ now: instantSchema.optional() }).strict()

/**
 * `activities.coach_summary.monthly` (coach substitutions spec REQ-CS08; #1583): the operator CLI's `--now` (a replayed
 * instant; the integration tests' clock) and a dry run that only counts.
 */
export const monthlyCoachSummarySchema = z
  .object({ now: instantSchema.optional(), dryRun: z.boolean().optional() })
  .strict()

/** `POST /api/activities/attendance/{id}/guardian-decision`. */
export const guardianDecisionSchema = z.object({ id: z.uuid(), approve: z.boolean() }).strict()

/** The most rows one check-off saves: a group's roster with room for guests (club spec *Group*). */
export const MAX_CHECK_OFF_ENTRIES = 300

/**
 * `PUT /api/activities/occurrences/{id}/attendance` (#33): the actual attendance of listed persons (`null` clears a
 * mark) and optionally closing the session; one entry per person, and something to do.
 */
export const attendanceMarkBodySchema = z
  .object({
    entries: z
      .array(z.object({ personId: z.uuid(), actual: z.enum(ACTUAL_ATTENDANCE).nullable() }).strict())
      .max(MAX_CHECK_OFF_ENTRIES),
    complete: z.boolean().optional(),
  })
  .strict()

export const attendanceMarkSchema = attendanceMarkBodySchema.extend({ id: z.uuid() }).superRefine((value, ctx) => {
  const seen = new Set<string>()
  value.entries.forEach((entry, index) => {
    if (seen.has(entry.personId)) {
      ctx.addIssue({ code: 'custom', path: ['entries', index, 'personId'], message: 'duplicate_person' })
    }
    seen.add(entry.personId)
  })
  if (value.entries.length === 0 && value.complete !== true) {
    ctx.addIssue({ code: 'custom', path: ['entries'], message: 'nothing_to_save' })
  }
})

/** The expiry job's input: `now` only for an operator or test run (the job uses the clock). */
export const expireConfirmationsSchema = z.object({ now: instantSchema.optional() }).strict()

const policyShape = {
  scope: z.enum(POLICY_SCOPES),
  groupId: z.uuid().nullable().optional(),
  activityType: z.enum(ACTIVITY_TYPES).nullable().optional(),
  minorDeclarationMode: z.enum(MINOR_DECLARATION_MODES),
  confirmTimeoutHours: z.number().int().min(1).max(MAX_CONFIRM_TIMEOUT_HOURS).optional(),
  defaultAfterTimeout: z.enum(TIMEOUT_DEFAULTS).optional(),
}

export const attendancePolicyCreateSchema = z.object(policyShape).strict()

/** The scope of a policy is fixed; the mode, the limit and the default may change. */
export const attendancePolicyUpdateSchema = z
  .object({
    id: z.uuid(),
    minorDeclarationMode: z.enum(MINOR_DECLARATION_MODES).optional(),
    confirmTimeoutHours: z.number().int().min(1).max(MAX_CONFIRM_TIMEOUT_HOURS).optional(),
    defaultAfterTimeout: z.enum(TIMEOUT_DEFAULTS).optional(),
  })
  .strict()

export const attendancePolicyDeleteSchema = z.object({ id: z.uuid() }).strict()

export const attendancePolicyListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['scope', 'createdAt', 'updatedAt']).optional(),
  scope: z.enum(POLICY_SCOPES).optional(),
  groupId: z.uuid().optional(),
})

/** `GET /api/activities/calendar`: the role the caller reads as, the club-zone range and an optional ward. */
export const CALENDAR_PERSPECTIVES = ['self', 'guardian', 'coach', 'coordinator'] as const
export type CalendarPerspective = (typeof CALENDAR_PERSPECTIVES)[number]

export const calendarQuerySchema = z.object({
  from: calendarDateSchema,
  to: calendarDateSchema,
  as: z.enum(CALENDAR_PERSPECTIVES),
  personId: z.uuid().optional(),
  sectionId: z.uuid().optional(),
})

/**
 * `GET /api/activities/reports/coach-units` (#96): `month` `YYYY-MM` (anything else → 400 `report_month_invalid`), an
 * optional section, `format=csv` for the export, and `mine=1` for the caller's own row only.
 */
export const coachUnitsQuerySchema = z.object({
  month: z.string().trim().max(20),
  sectionId: z.uuid().optional(),
  format: z.enum(['json', 'csv']).optional(),
  mine: z
    .enum(['1', 'true', '0', 'false'])
    .optional()
    .transform((value) => value === '1' || value === 'true'),
})

/** `GET /api/activities/reports/pzpn-schedule` and `pzpn-attendance` (REQ-O10, #684): a team and a period of ≤ 1 year. */
export const pzpnExportQuerySchema = z.object({
  groupId: z.uuid(),
  from: z.string().trim().max(10).describe('First day, `YYYY-MM-DD`'),
  to: z.string().trim().max(10).describe('Last day, `YYYY-MM-DD`; at most 366 days after `from`, both included'),
  format: z.enum(['csv']).optional().describe('The only format: a UTF-8 CSV file with a BOM'),
})

/** `GET /api/activities/szsp/sessions` (SZSP copy view spec REQ-SZ02; #1020): one team, at most 92 days. */
export const szspSessionsQuerySchema = z.object({
  groupId: z.uuid(),
  from: z.string().trim().max(10).describe('First day, `YYYY-MM-DD`, in the club’s time zone'),
  to: z.string().trim().max(10).describe('Last day, `YYYY-MM-DD`; at most 92 days after `from`, both included'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(100),
})

/**
 * `POST /api/activities/szsp/marks` (REQ-SZ03, DD-SZ08; #1020): tick or untick 1–100 sessions; a tick sends the
 * fingerprint the view showed for each session; `copied` (phase 3, #1022) sends the attendance's `copiedFingerprint`.
 */
export const szspMarkSchema = z
  .object({
    mark: z.enum(['planned', 'copied']),
    value: z.boolean(),
    sessions: z
      .array(z.object({ occurrenceId: z.uuid(), fingerprint: z.string().max(100).optional() }).strict())
      .min(1)
      .max(100),
  })
  .strict()

/**
 * `PUT /api/activities/szsp/attendance-override` (SZSP copy view spec REQ-SZ07, DD-SZ12; #1022): the coordinator's SZSP
 * status of one player at one session, or null to show the mapped status again; `updatedAt` is the attendance row's
 * version the view returned (`attendanceUpdatedAt`).
 */
export const szspAttendanceOverrideSchema = z
  .object({
    occurrenceId: z.uuid(),
    personId: z.uuid(),
    status: z.enum(['present', 'excused', 'absent']).nullable(),
    updatedAt: z.iso.datetime({ offset: true }),
  })
  .strict()

/** `GET /api/activities/reports/declaration-share` (E27-S01, #818): both days or neither (the last 28 days). */
export const declarationShareQuerySchema = z.object({
  from: z.string().trim().max(10).optional().describe('First day, `YYYY-MM-DD`, in the club’s time zone'),
  to: z
    .string()
    .trim()
    .max(10)
    .optional()
    .describe('Last day, `YYYY-MM-DD`; at most 366 days after `from`, both included'),
})

/**
 * `GET /api/activities/calendar/{id}`: a participant, a guardian (optionally one ward), the coach (E06-S15 #97) or the
 * section coordinator (E10-S08 #273).
 */
export const CALENDAR_ITEM_PERSPECTIVES = ['self', 'guardian', 'coach', 'coordinator'] as const
export type CalendarItemPerspective = (typeof CALENDAR_ITEM_PERSPECTIVES)[number]

export const calendarItemQuerySchema = z.object({
  as: z.enum(CALENDAR_ITEM_PERSPECTIVES),
  personId: z.uuid().optional(),
})

/** The job `activities.occurrences.warn_unassigned` (REQ-A14): `now` replays a run as of another instant. */
export const warnUnassignedSchema = z.object({ now: instantSchema.optional() }).strict()

/**
 * `activities.szsp.planning_reminders` (SZSP copy view spec REQ-SZ04; #1020): the daily job's club day (today in the
 * club zone by default; the CLI replays another day) and a dry run that only counts.
 */
export const szspPlanningRemindersSchema = z
  .object({ today: calendarDateSchema.optional(), dryRun: z.boolean().optional() })
  .strict()

/**
 * `activities.szsp.deadline_reminders` (SZSP copy view spec REQ-SZ09, DD-SZ10; #1022): the hourly job's instant (now by
 * default; the CLI and the integration tests replay another one) and a dry run that only counts.
 */
export const szspDeadlineRemindersSchema = z
  .object({ now: instantSchema.optional(), dryRun: z.boolean().optional() })
  .strict()

/**
 * `activities.occurrences.record_score` (REQ-A15): both sides' scores 0–99, or both null to clear the score, and an
 * optional note of up to 500 characters.
 */
export const occurrenceScoreBodySchema = z.object({
  scoreHome: z.number().int().min(0).max(SCORE_MAX).nullable(),
  scoreAway: z.number().int().min(0).max(SCORE_MAX).nullable(),
  note: z.string().max(RESULT_NOTE_MAX).nullable().optional(),
})

export const occurrenceScoreSchema = occurrenceScoreBodySchema
  .extend({ id: z.uuid() })
  .strict()
  .refine((value) => (value.scoreHome === null) === (value.scoreAway === null), {
    error: 'Send both scores, or neither to clear the score',
    path: ['scoreAway'],
  })

/**
 * `activities.occurrences.record_results` (any-discipline spec REQ-AD08; #1503): the session's participant results,
 * replacing the stored ones (a person left out loses their result). Each row has a place (1–999) and/or a value (trimmed,
 * up to 40 characters); a row with neither answers 422 `result_empty`. One row per person.
 */
export const competitionResultsBodySchema = z.object({
  items: z
    .array(
      z
        .object({
          personId: z.uuid(),
          place: z.number().int().min(1).max(RESULT_PLACE_MAX).nullable().optional(),
          value: z.string().trim().max(RESULT_VALUE_MAX).nullable().optional(),
        })
        .strict(),
    )
    .max(RESULT_ITEMS_MAX),
})

export const competitionResultsSchema = competitionResultsBodySchema
  .extend({ id: z.uuid() })
  .strict()
  .refine((value) => duplicatePersonIds(value.items).length === 0, {
    error: 'One row per person',
    path: ['items'],
  })

// --- Club events and their parts (club events spec REQ-T01, REQ-T02, REQ-T04, *API, Command, and Error Contracts*) ---

const clubEventSlugSchema = z
  .string()
  .trim()
  .min(CLUB_EVENT_SLUG_MIN)
  .max(CLUB_EVENT_SLUG_MAX)
  .regex(CLUB_EVENT_SLUG_PATTERN, { error: 'Expected lower-case letters, digits and single hyphens' })
const clubEventReasonSchema = z.string().trim().min(CLUB_EVENT_REASON_MIN).max(CLUB_EVENT_REASON_MAX)
const visitingTeamIdsSchema = z.array(z.uuid()).max(MAX_VISITING_TEAMS)
const partTitleSchema = z.string().trim().min(PART_TITLE_MIN).max(PART_TITLE_MAX)
const partCategorySchema = z.string().trim().max(PART_CATEGORY_MAX).nullable().optional()
const partTypeSchema = z.enum(PART_TYPES as [ActivityType, ...ActivityType[]])

/** `POST /api/activities/club-events`: without `publicSlug` the slug is proposed from the name (DD-T13). */
export const clubEventCreateSchema = z
  .object({
    name: z.string().trim().min(CLUB_EVENT_NAME_MIN).max(CLUB_EVENT_NAME_MAX),
    publicSlug: clubEventSlugSchema.optional(),
    /** Null = a whole-club event (the club administrator only). */
    sectionId: z.uuid().nullable(),
    placeId: z.uuid(),
    description: optionalText(CLUB_EVENT_DESCRIPTION_MAX),
    isPublic: z.boolean().optional(),
    gatheringMinutesBefore: gatheringMinutesSchema,
    confirmByMinutesBefore: confirmByMinutesSchema,
  })
  .strict()

/** `PUT /api/activities/club-events`: send the lock token in the platform optimistic-lock header. */
export const clubEventUpdateSchema = z
  .object({
    id: z.uuid(),
    name: z.string().trim().min(CLUB_EVENT_NAME_MIN).max(CLUB_EVENT_NAME_MAX).optional(),
    publicSlug: clubEventSlugSchema.optional(),
    sectionId: z.uuid().nullable().optional(),
    placeId: z.uuid().optional(),
    description: optionalText(CLUB_EVENT_DESCRIPTION_MAX),
    isPublic: z.boolean().optional(),
    gatheringMinutesBefore: gatheringMinutesSchema,
    confirmByMinutesBefore: confirmByMinutesSchema,
  })
  .strict()

export const clubEventCancelSchema = z.object({ id: z.uuid(), reason: clubEventReasonSchema }).strict()

export const CLUB_EVENT_VIEWS = ['upcoming', 'past', 'cancelled'] as const

export const clubEventListQuerySchema = z.object({
  ...listQueryBase,
  sortField: z.enum(['name', 'createdAt', 'updatedAt']).optional(),
  search: z.string().trim().min(1).max(200).optional(),
  sectionId: z.uuid().optional(),
  view: z.enum(CLUB_EVENT_VIEWS).optional(),
})

/**
 * `POST /api/activities/club-events/{id}/parts`: a part with a group (`groupId`) is a one-off activity of that group
 * with one session; `groupId: null` is an open part with its own times, only at an external place (DD-T04).
 */
export const clubEventPartCreateSchema = z
  .object({
    clubEventId: z.uuid(),
    title: partTitleSchema,
    categoryLabel: partCategorySchema,
    type: partTypeSchema.default('tournament'),
    groupId: z.uuid().nullable(),
    startsAt: instantSchema,
    endsAt: instantSchema,
    coachPersonId: z.uuid().nullable().optional(),
    gatheringMinutesBefore: gatheringMinutesSchema,
    confirmByMinutesBefore: confirmByMinutesSchema,
    visitingTeamIds: visitingTeamIdsSchema.optional(),
  })
  .strict()

/**
 * `PUT /api/activities/club-events/{id}/parts/{partId}`: the part's own fields; an open part also its times. The group
 * is fixed (422 `club_event_part_group_fixed`) and the coach changes through Change coach, so neither is accepted.
 */
export const clubEventPartUpdateSchema = z
  .object({
    clubEventId: z.uuid(),
    id: z.uuid(),
    title: partTitleSchema.optional(),
    categoryLabel: partCategorySchema,
    type: partTypeSchema.optional(),
    visitingTeamIds: visitingTeamIdsSchema.optional(),
    gatheringMinutesBefore: gatheringMinutesSchema,
    confirmByMinutesBefore: confirmByMinutesSchema,
    startsAt: instantSchema.optional(),
    endsAt: instantSchema.optional(),
    groupId: z.uuid().nullable().optional(),
  })
  .strict()

export const clubEventPartDeleteSchema = z.object({ clubEventId: z.uuid(), id: z.uuid() }).strict()

export const clubEventPartCancelSchema = z
  .object({ clubEventId: z.uuid(), id: z.uuid(), reason: clubEventReasonSchema })
  .strict()

/**
 * `POST /api/activities/club-events/{id}/files` (#379): the kind of an upload, and the funder's name of a logo. The
 * name's presence and length are checked by the command (422 `club_event_funder_name_invalid`), so the form's raw text
 * passes here; the bytes travel beside the input, never in it.
 */
export const clubEventFileAddSchema = z
  .object({
    clubEventId: z.uuid(),
    kind: z.enum(CLUB_EVENT_FILE_KINDS),
    funderName: z.string().max(1000).nullable().optional(),
    /** A picture's description (event photos spec REQ-I01); checked for 2–200 characters by the command. */
    description: z.string().max(1000).nullable().optional(),
  })
  .strict()

export const clubEventFileDeleteSchema = z.object({ clubEventId: z.uuid(), id: z.uuid() }).strict()

/** A picture of a club event (event photos spec, #872). */
export const clubEventPictureRefSchema = z.object({ clubEventId: z.uuid(), id: z.uuid() }).strict()

export const clubEventPictureUpdateSchema = z
  .object({
    clubEventId: z.uuid(),
    id: z.uuid(),
    description: z.string().max(1000).optional(),
    kind: z.enum(CLUB_EVENT_PICTURE_KINDS).optional(),
    position: z.number().int().min(0).max(1000).optional(),
  })
  .strict()

export const clubEventPicturePeopleSchema = z
  .object({
    clubEventId: z.uuid(),
    id: z.uuid(),
    personIds: z.array(z.uuid()).max(MAX_PICTURE_MARKS),
    confirmed: z.boolean(),
  })
  .strict()

export const clubEventPicturesPublishAllSchema = z.object({ clubEventId: z.uuid() }).strict()

const szspLabelSchema = z.string().trim().min(1).max(120)
const szspTopicSchema = z.string().trim().max(200).nullable().optional()

/**
 * `POST /api/activities/szsp/event-types` (SZSP copy view spec phase 2; owner decision on #1021): the club
 * administrator adds a type (`parentCode` null) or a subtype of a type to the club's SZSP dictionary.
 */
export const szspEventTypeCreateSchema = z
  .object({
    code: z.string().trim().min(1).max(40),
    label: szspLabelSchema,
    parentCode: z.string().trim().min(1).max(40).nullable().optional(),
    billable: z.boolean().optional(),
    kind: z.enum(SZSP_EVENT_KINDS),
    topic: szspTopicSchema,
    position: z.number().int().min(0).max(100_000).optional(),
  })
  .strict()

/**
 * `PUT /api/activities/szsp/event-types/{id}`: edits an entry; the code never changes and an entry is never deleted,
 * only deactivated (`isActive: false`). `updatedAt` is the version the client read (409 when stale).
 */
/**
 * `POST /api/activities/szsp/event-types/default-update` (#1306): the default version and the fingerprint of the club's
 * dictionary rows the preview showed; the update refuses (409) when either changed since.
 */
export const szspDefaultUpdateApplySchema = z
  .object({
    version: z.string().trim().min(1).max(80),
    fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict()

export const szspEventTypeUpdateSchema = z
  .object({
    id: z.uuid(),
    label: szspLabelSchema.optional(),
    parentCode: z.string().trim().min(1).max(40).nullable().optional(),
    billable: z.boolean().optional(),
    kind: z.enum(SZSP_EVENT_KINDS).optional(),
    topic: szspTopicSchema,
    isActive: z.boolean().optional(),
    position: z.number().int().min(0).max(100_000).optional(),
    updatedAt: z.string().optional(),
  })
  .strict()

/** `DELETE /api/activities/szsp/event-types/{id}` (REQ-SZ12, #1639): the entry and the version read. */
export const szspEventTypeDeleteSchema = z
  .object({
    id: z.uuid(),
    updatedAt: z.string().optional(),
  })
  .strict()

// --- Absence notices (absence notices spec *API, Command, and Error Contracts*; D-059; #1420) ---

/**
 * The note and the withdrawal reason are checked against `ABSENCE_NOTE_MAX` in the command (422
 * `activities_absence_notice_note_too_long`); the schema only bounds the request size.
 */
const absenceTextSchema = z.string().trim().max(2000)

/** `POST /api/activities/absence-notices`: a `session` notice names its session (the dates follow from it). */
export const absenceNoticeCreateSchema = z
  .object({
    personId: z.uuid(),
    kind: z.enum(ABSENCE_NOTICE_KINDS),
    occurrenceId: z.uuid().nullable().optional(),
    startsOn: calendarDateSchema.optional(),
    endsOn: calendarDateSchema.nullable().optional(),
    expectedReturnOn: calendarDateSchema.nullable().optional(),
    category: z.enum(ABSENCE_CATEGORIES),
    note: absenceTextSchema.nullable().optional(),
  })
  .strict()

/** `PUT /api/activities/absence-notices/{id}`: the whole notice again, with the version the client read. */
export const absenceNoticeUpdateSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(ABSENCE_NOTICE_KINDS),
    occurrenceId: z.uuid().nullable().optional(),
    startsOn: calendarDateSchema.optional(),
    endsOn: calendarDateSchema.nullable().optional(),
    expectedReturnOn: calendarDateSchema.nullable().optional(),
    category: z.enum(ABSENCE_CATEGORIES),
    note: absenceTextSchema.nullable().optional(),
    updatedAt: z.string().min(1),
  })
  .strict()

/** `POST /api/activities/absence-notices/{id}/end`: "back from" (default today, club zone). */
export const absenceNoticeEndSchema = z
  .object({ id: z.uuid(), backOn: calendarDateSchema.optional(), updatedAt: z.string().min(1) })
  .strict()

/** `POST /api/activities/absence-notices/{id}/withdraw`: an optional reason (encrypted). */
export const absenceNoticeWithdrawSchema = z
  .object({ id: z.uuid(), reason: absenceTextSchema.nullable().optional(), updatedAt: z.string().min(1) })
  .strict()

/** `GET /api/activities/absence-notices/preview`: what a notice would cover. */
export const absenceNoticePreviewQuerySchema = z
  .object({
    personId: z.uuid(),
    kind: z.enum(ABSENCE_NOTICE_KINDS),
    occurrenceId: z.uuid().optional(),
    startsOn: calendarDateSchema.optional(),
    endsOn: calendarDateSchema.optional(),
  })
  .strict()

/** `GET /api/activities/absence-notices`: one person's notices, a group's, or every notice the caller may see. */
export const absenceNoticeListQuerySchema = z
  .object({
    personId: z.uuid().optional(),
    groupId: z.uuid().optional(),
    open: z.enum(['true', 'false']).optional(),
    /** Without `personId` and `groupId`: only the caller's own and the wards' notices, also for the administrator. */
    family: z.enum(['true', 'false']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict()

/**
 * The job command re-applying the club's open notices (one person's after a membership change) to sessions that
 * appeared or moved (subscribers; no HTTP route).
 */
export const absenceNoticeApplyOpenSchema = z.object({ personId: z.uuid().optional() }).strict()

/**
 * `activities.absence_notice.daily` — the daily `activities:absence-notices-daily` job (#1421): return checks and
 * retention. `now` replays another instant (an operator; the integration tests' clock), `dryRun` only counts.
 */
export const absenceNoticesDailySchema = z
  .object({ now: instantSchema.optional(), dryRun: z.boolean().optional() })
  .strict()

/** `GET /api/activities/cover-requests` (#1581): `for=me` (default) or `for=confirm`, optionally one session. */
export const coverRequestListQuerySchema = z
  .object({
    for: z.enum(['me', 'confirm']).default('me'),
    occurrenceId: z.uuid().optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict()

/**
 * The personal calendar feed (calendar subscription feed spec *API*, #1827). Perspectives are strings here: an empty,
 * unknown list answers 422 `calendar_feed_perspectives_invalid` from the command, not a 400; `coach` without
 * `activities.coach` answers 403 `scope_denied` (phase 2, #1852).
 * `locale` is optional on create (the request's language otherwise); `updatedAt` is the feed's version.
 */
export const calendarFeedCreateSchema = z
  .object({
    perspectives: z.array(z.string().max(20)).max(10),
    showPlace: z.boolean().optional(),
    showFirstNames: z.boolean().optional(),
    locale: z.string().min(2).max(10).optional(),
  })
  .strict()

export const calendarFeedUpdateSchema = z
  .object({
    perspectives: z.array(z.string().max(20)).max(10),
    showPlace: z.boolean(),
    showFirstNames: z.boolean(),
    locale: z.string().min(2).max(10),
    updatedAt: z.string().min(1),
  })
  .strict()

export const calendarFeedVersionSchema = z.object({ updatedAt: z.string().min(1) }).strict()

// --- Fixture import (fixture import spec phase 1, #1853; *API, Command, and Error Contracts*) ---

const fixtureTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: 'Expected a HH:MM wall time' })

/** One readable fixture as the preview returned it (the commit classifies it again). */
export const fixtureRowSchema = z
  .object({
    rowNo: z.number().int().min(1).max(1_000_000),
    date: calendarDateSchema,
    time: fixtureTimeSchema,
    home: z.string().trim().min(1).max(FIXTURE_TEAM_MAX),
    away: z.string().trim().min(1).max(FIXTURE_TEAM_MAX),
    venue: z.string().trim().max(FIXTURE_VENUE_MAX).nullable().optional(),
    round: z.string().trim().max(FIXTURE_ROUND_MAX).nullable().optional(),
  })
  .strict()

const matchMinutesSchema = z.coerce.number().int().min(MATCH_MINUTES_MIN).max(MATCH_MINUTES_MAX)

/** The form fields of a preview (multipart text fields; empty ones count as not given). */
export const fixturePreviewFormSchema = z.object({
  groupId: z.uuid(),
  ourTeam: z.string().trim().min(1).max(FIXTURE_TEAM_MAX).optional(),
  homePlaceId: z.uuid().optional(),
  matchMinutes: matchMinutesSchema.default(MATCH_MINUTES_DEFAULT),
})

export const fixtureCommitSchema = z
  .object({
    groupId: z.uuid(),
    /** Required by the command: missing answers 422 `fixture_team_unknown`. */
    ourTeam: z.string().trim().min(1).max(FIXTURE_TEAM_MAX).optional(),
    homePlaceId: z.uuid().nullable().optional(),
    matchMinutes: matchMinutesSchema.default(MATCH_MINUTES_DEFAULT),
    fixtures: z.array(fixtureRowSchema).max(FIXTURE_MAX_ROWS),
    keep: z.array(z.number().int()).max(FIXTURE_MAX_ROWS),
    previewHash: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict()

/**
 * `PUT /api/activities/occurrences/{id}/squad` (match call-up spec, phase 1 #1927): the whole squad and the version of
 * the squad it replaces (`null` for a first send). An empty list or one over 60 answers 422 (`squad_empty`,
 * `squad_too_large`) from the command, not 400; the schema only bounds the body.
 */
export const squadSetBodySchema = z.object({
  personIds: z.array(z.uuid()).max(500),
  updatedAt: z.string().max(64).nullable().optional(),
})

export const squadSetSchema = squadSetBodySchema.extend({ id: z.uuid() })

export type SquadSetInput = z.infer<typeof squadSetSchema>

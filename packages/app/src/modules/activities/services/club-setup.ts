// Setting up a club's `activities` defaults (foundation II P-12, DD-G07): the daily `activities:generate-occurrences`
// schedule at 03:00 in the club's time zone, the 15-minute `activities:expire-guardian-confirmations` schedule and the
// daily `activities:send-declaration-reminders` schedule at 18:00 in the club's time zone (club spec *Events, Jobs*
// rows; REQ-017), the 15-minute `activities:warn-unassigned-sessions` schedule (parity spec REQ-A14, #272), the daily
// `activities:purge-declaration-links` schedule (engineering standards S9.5, #525), the daily
// `activities:absence-notices-daily` schedule at 08:00 in the club's time zone (absence notices spec REQ-AN10, REQ-AN12;
// #1421), the 15-minute `activities:cover-requests` schedule (coach substitutions spec BR-CS4, #1581), the daily
// `activities:monthly-coach-summary` schedule at 07:00 in the club's time zone (coach substitutions spec REQ-CS08;
// #1583), plus the default declaration policies (#32). The jobs are declared in `lib/club-jobs.ts`; `setUpClubJob` gives the club its job state and,
// until the operator moved a job type onto its sweep, its per-club schedule (many-clubs spec DD-M04, #629).
// Idempotent (an upsert on the stable id, a find-or-create of the policies); used by `setup.ts` `seedDefaults` and
// re-run when the club's time zone changes.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { setUpClubJob } from '@/modules/foundation'
import { AttendancePolicy } from '../data/entities'
import { DEFAULT_POLICIES, policyKey } from '../lib/policy'
import type { ActivitiesScope } from './directory'

export async function registerGenerateSchedule(container: AwilixContainer, scope: ActivitiesScope): Promise<boolean> {
  return setUpClubJob(container, scope, 'activities:generate-occurrences')
}

export async function registerExpireSchedule(container: AwilixContainer, scope: ActivitiesScope): Promise<boolean> {
  return setUpClubJob(container, scope, 'activities:expire-guardian-confirmations')
}

export async function registerRemindersSchedule(container: AwilixContainer, scope: ActivitiesScope): Promise<boolean> {
  return setUpClubJob(container, scope, 'activities:send-declaration-reminders')
}

export async function registerWarnUnassignedSchedule(
  container: AwilixContainer,
  scope: ActivitiesScope,
): Promise<boolean> {
  return setUpClubJob(container, scope, 'activities:warn-unassigned-sessions')
}

/** The 15-minute `activities:cover-requests` schedule (coach substitutions spec BR-CS4, BR-CS5; #1581). */
export async function registerCoverRequestsSchedule(
  container: AwilixContainer,
  scope: ActivitiesScope,
): Promise<boolean> {
  return setUpClubJob(container, scope, 'activities:cover-requests')
}

export async function registerPurgeLinksSchedule(container: AwilixContainer, scope: ActivitiesScope): Promise<boolean> {
  return setUpClubJob(container, scope, 'activities:purge-declaration-links')
}

export async function registerAbsenceNoticesDailySchedule(
  container: AwilixContainer,
  scope: ActivitiesScope,
): Promise<boolean> {
  return setUpClubJob(container, scope, 'activities:absence-notices-daily')
}

export async function registerMonthlyCoachSummarySchedule(
  container: AwilixContainer,
  scope: ActivitiesScope,
): Promise<boolean> {
  return setUpClubJob(container, scope, 'activities:monthly-coach-summary')
}

/**
 * Seeds the default declaration policies (club spec *Declaration policy* defaults, D-006; `lib/policy.ts`
 * `DEFAULT_POLICIES`) for a club that has none of them yet — one row per scope key, never overwriting a club's own
 * choice; a second run adds nothing.
 */
export async function seedDefaultPolicies(container: AwilixContainer, scope: ActivitiesScope): Promise<number> {
  const em = container.resolve<EntityManager>('em').fork()
  // A soft-deleted default stays deleted: the club removed it on purpose, and a rerun of setup must not bring it back.
  const existing = await em.find(AttendancePolicy, { ...scope })
  const present = new Set(
    existing.map((row) =>
      policyKey({ scope: row.scope, groupId: row.groupId ?? null, activityType: row.activityType ?? null }),
    ),
  )
  let created = 0
  for (const policy of DEFAULT_POLICIES) {
    if (present.has(policyKey(policy))) continue
    em.persist(
      em.create(AttendancePolicy, {
        ...scope,
        scope: policy.scope,
        groupId: policy.groupId,
        activityType: policy.activityType,
        minorDeclarationMode: policy.minorDeclarationMode,
        confirmTimeoutHours: policy.confirmTimeoutHours,
        defaultAfterTimeout: policy.defaultAfterTimeout,
      }),
    )
    created += 1
  }
  if (created > 0) await em.flush()
  return created
}

/** Which schedules were registered (false: the registration failed and was logged) and how many policies were added. */
export type ClubActivitiesSetUp = {
  schedules: {
    generateOccurrences: boolean
    expireGuardianConfirmations: boolean
    sendDeclarationReminders: boolean
    warnUnassignedSessions: boolean
    coverRequests: boolean
    purgeDeclarationLinks: boolean
    absenceNoticesDaily: boolean
    monthlyCoachSummary: boolean
  }
  policiesCreated: number
}

/**
 * Everything `seedDefaults` does for one club: the seven schedules and the default policies. Idempotent, so the
 * `activities set-up-club` command re-runs it for a club set up before a schedule existed (#192: the reminders; #1421:
 * the absence notices' daily job; #1583: the monthly coach summary).
 */
export async function setUpClubActivities(
  container: AwilixContainer,
  scope: ActivitiesScope,
): Promise<ClubActivitiesSetUp> {
  const generateOccurrences = await registerGenerateSchedule(container, scope)
  const expireGuardianConfirmations = await registerExpireSchedule(container, scope)
  const sendDeclarationReminders = await registerRemindersSchedule(container, scope)
  const warnUnassignedSessions = await registerWarnUnassignedSchedule(container, scope)
  const coverRequests = await registerCoverRequestsSchedule(container, scope)
  const purgeDeclarationLinks = await registerPurgeLinksSchedule(container, scope)
  const absenceNoticesDaily = await registerAbsenceNoticesDailySchedule(container, scope)
  const monthlyCoachSummary = await registerMonthlyCoachSummarySchedule(container, scope)
  const policiesCreated = await seedDefaultPolicies(container, scope)
  return {
    schedules: {
      generateOccurrences,
      expireGuardianConfirmations,
      sendDeclarationReminders,
      warnUnassignedSessions,
      coverRequests,
      purgeDeclarationLinks,
      absenceNoticesDaily,
      monthlyCoachSummary,
    },
    policiesCreated,
  }
}

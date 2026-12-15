// The nightly pilot club refresh (pilot club refresh spec phase 3, PF-REQ-12, PF-D07; Q-PF07 approved by the owner on
// #1608, 2026-12-14). One system-scope schedule of the platform scheduler (cron 04:00 Europe/Warsaw) targets the queue
// of `workers/pilot-refresh.ts`; staging runs the scheduler inside its worker (`QUEUE_STRATEGY=async`: the scheduler's
// BullMQ repeatable jobs, synced when the worker's container starts). The worker's start script
// (`scripts/vereino-worker.sh`) runs `club_core pilot-refresh-nightly schedule` while `VEREINO_PILOT_REFRESH_SLUGS` is
// set, which registers the schedule; a run that finds the job off (variable emptied, environment refused) removes it.
// Each run refreshes the listed clubs one after the other through `runPilotRefresh`, the same refresh as the CLI: the
// worker is a caller of the shell-only slug lookup `lookupClubForOffboarding` for this job only (Q-PF07), never from a
// request, and every further step runs in the found club's scope. It never throws into the queue: a failed club is
// logged and the next one still runs, and the next night tries again.
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { stableScheduleUuid, type SchedulerServiceLike } from '@/modules/foundation'
import {
  PILOT_REFRESH_CRON,
  PILOT_REFRESH_QUEUE,
  PILOT_REFRESH_SCHEDULE_KEY,
  PILOT_REFRESH_TIMEZONE,
  PILOT_REFRESH_WORKER,
  pilotRefreshNightly,
  type PilotRefreshNightly,
} from '../lib/pilot-seed/nightly'
import { runPilotRefresh, type PilotRefreshOutcome } from './pilot-refresh'

const logger = createLogger('club_core').child({ component: 'pilot-refresh-nightly' })

/** The `scheduled_jobs.id` of the one nightly schedule. */
export function pilotRefreshScheduleId(): string {
  return stableScheduleUuid(PILOT_REFRESH_SCHEDULE_KEY)
}

function scheduler(container: AwilixContainer): SchedulerServiceLike | null {
  return container.hasRegistration('schedulerService')
    ? container.resolve<SchedulerServiceLike>('schedulerService')
    : null
}

type NotOn = Exclude<PilotRefreshNightly, { status: 'on' }>

export type PilotRefreshScheduleSync =
  | { status: 'scheduled'; scheduleId: string; cron: string; timezone: string; slugs: string[] }
  | (NotOn & { scheduleId: string; removed: boolean })
  | { status: 'unavailable'; reason: 'scheduler_missing' }

/** Removes the nightly schedule when it exists; returns whether it did. */
async function removeSchedule(service: SchedulerServiceLike): Promise<boolean> {
  const id = pilotRefreshScheduleId()
  if (!(await service.exists(id))) return false
  await service.unregister(id)
  return true
}

/**
 * Registers (upserts) the nightly schedule when the job is on in `env`, and removes it otherwise. Run by the worker's
 * start script and by the operator (`club_core pilot-refresh-nightly schedule`).
 */
export async function syncPilotRefreshSchedule(
  container: AwilixContainer,
  env: Record<string, string | undefined>,
): Promise<PilotRefreshScheduleSync> {
  const service = scheduler(container)
  if (!service) return { status: 'unavailable', reason: 'scheduler_missing' }
  const nightly = pilotRefreshNightly(env)
  const scheduleId = pilotRefreshScheduleId()
  if (nightly.status !== 'on') return { ...nightly, scheduleId, removed: await removeSchedule(service) }
  await service.register({
    id: scheduleId,
    name: PILOT_REFRESH_WORKER,
    scopeType: 'system',
    scheduleType: 'cron',
    scheduleValue: PILOT_REFRESH_CRON,
    timezone: PILOT_REFRESH_TIMEZONE,
    targetType: 'queue',
    targetQueue: PILOT_REFRESH_QUEUE,
    sourceType: 'module',
    sourceModule: 'club_core',
    description: 'Refresh the pilot clubs listed in VEREINO_PILOT_REFRESH_SLUGS (staging only).',
  })
  return {
    status: 'scheduled',
    scheduleId,
    cron: PILOT_REFRESH_CRON,
    timezone: PILOT_REFRESH_TIMEZONE,
    slugs: nightly.slugs,
  }
}

export type PilotRefreshNightlyRun = { status: 'ran'; outcomes: PilotRefreshOutcome[] } | (NotOn & { removed: boolean })

/**
 * One nightly run: refreshes each listed club (a failure is logged and the next club still runs), or, when the job is
 * off, refused or invalid in `env`, refreshes nothing and removes the schedule so it stops firing.
 */
export async function runNightlyPilotRefresh(
  container: AwilixContainer,
  env: Record<string, string | undefined>,
  now: Date = new Date(),
): Promise<PilotRefreshNightlyRun> {
  const nightly = pilotRefreshNightly(env)
  if (nightly.status !== 'on') {
    const service = scheduler(container)
    const removed = service ? await removeSchedule(service) : false
    if (nightly.status === 'off') logger.info('Nightly pilot refresh is off; nothing refreshed', { removed })
    else logger.warn('Nightly pilot refresh not run', { ...nightly, removed })
    return { ...nightly, removed }
  }
  const outcomes: PilotRefreshOutcome[] = []
  for (const slug of nightly.slugs) {
    let outcome: PilotRefreshOutcome
    try {
      outcome = await runPilotRefresh(container, { slug, dryRun: false }, now)
    } catch (error: unknown) {
      logger.error('Nightly pilot refresh failed', { slug, err: error })
      outcome = { status: 'refused', reason: 'failed', slug }
    }
    outcomes.push(outcome)
    const line = { slug, status: outcome.status, ...('reason' in outcome ? { reason: outcome.reason } : {}) }
    if (outcome.status === 'refreshed' || outcome.status === 'unchanged') logger.info('Nightly pilot refresh', line)
    else logger.warn('Nightly pilot refresh', { ...line, ...('step' in outcome ? { step: outcome.step } : {}) })
  }
  return { status: 'ran', outcomes }
}

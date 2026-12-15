// The nightly pilot club refresh (pilot club refresh spec phase 3, PF-REQ-12, Q-PF07 approved by the owner on #1608,
// 2026-12-14): every night at 04:00 Europe/Warsaw the worker runs `seed-pilot --refresh` for the clubs listed in
// `VEREINO_PILOT_REFRESH_SLUGS`. Off while the variable is empty or unset; refused outside the staging allow-list of the
// seed (`pilotSeedEnvironment`), so a production worker never refreshes anything even if the boot check were bypassed.
// Pure: the environment is passed in.
import { pilotSeedEnvironment, type PilotSeedEnvironment } from './environment'
import { refreshSlugs, type RefreshArgsProblem } from './refresh'

/** The variable that lists the slugs (comma-separated) and switches the nightly job on. */
export const PILOT_REFRESH_SLUGS_VARIABLE = 'VEREINO_PILOT_REFRESH_SLUGS'
/** The queue and worker of the nightly job (`workers/pilot-refresh.ts`). */
export const PILOT_REFRESH_QUEUE = 'club_core-pilot-refresh'
export const PILOT_REFRESH_WORKER = 'club_core:pilot-refresh'
/** 04:00 every day in the pilot clubs' time zone: before anyone opens the app, after the day's sessions ended. */
export const PILOT_REFRESH_CRON = '0 4 * * *'
export const PILOT_REFRESH_TIMEZONE = 'Europe/Warsaw'
/** The stable key of the one system-scope schedule (hashed to its `scheduled_jobs.id`). */
export const PILOT_REFRESH_SCHEDULE_KEY = `${PILOT_REFRESH_WORKER}:system`

export type PilotRefreshNightly =
  | { status: 'off' }
  | { status: 'on'; slugs: string[] }
  | { status: 'invalid'; problems: RefreshArgsProblem[] }
  | ({ status: 'refused'; reason: 'environment_refused' } & Omit<
      Extract<PilotSeedEnvironment, { allowed: false }>,
      'allowed'
    >)

/** What the nightly job does in this environment: off, refused, invalid, or on for the listed slugs. */
export function pilotRefreshNightly(env: Record<string, string | undefined>): PilotRefreshNightly {
  const listed = (env[PILOT_REFRESH_SLUGS_VARIABLE] ?? '').trim()
  if (listed.split(',').every((entry) => entry.trim() === '')) return { status: 'off' }
  const environment = pilotSeedEnvironment(env)
  if (!environment.allowed) {
    return {
      status: 'refused',
      reason: 'environment_refused',
      variable: environment.variable,
      value: environment.value,
    }
  }
  const parsed = refreshSlugs({ slugs: listed })
  if (!parsed.ok) {
    return {
      status: 'invalid',
      problems: parsed.problems.map((problem) => ({ ...problem, option: PILOT_REFRESH_SLUGS_VARIABLE })),
    }
  }
  return { status: 'on', slugs: parsed.slugs }
}

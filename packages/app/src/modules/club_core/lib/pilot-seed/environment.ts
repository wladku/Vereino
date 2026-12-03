// Where `club_core seed-pilot` may run (pilot club seed spec PL-REQ-02, PL-D02, Q-PL01; #968, #1050): an allow-list of
// explicit positive markers, never a deny-list and never "nothing set". Allowed when a deployed-host variable says
// `staging` (trimmed, case-insensitive; Railway sets `RAILWAY_ENVIRONMENT_NAME`, the VPS Compose file requires
// `VEREINO_ENVIRONMENT`), or, with neither set, when `OM_INTEGRATION_TEST` is on: the integration runner sets it, a
// developer sets it for a local run, and the boot check refuses it on a deployed host. Every deployed-host variable that
// is set must say `staging`, whatever else is set; anything else, and a shell with no marker at all (#1050: a shell
// without the variables could point at a production database), is refused with the variable and the value it saw.
// There is no override flag. Pure: the environment is passed in.

export const PILOT_SEED_ENVIRONMENT_VARIABLES = ['VEREINO_ENVIRONMENT', 'RAILWAY_ENVIRONMENT_NAME'] as const
export type PilotSeedEnvironmentVariable = (typeof PILOT_SEED_ENVIRONMENT_VARIABLES)[number]

/** The marker of a developer machine or the integration runner; the values the boot check reads as on. */
export const PILOT_SEED_LOCAL_MARKER = 'OM_INTEGRATION_TEST'
const ON_VALUES = ['true', '1', 'yes', 'on']

export type PilotSeedEnvironment =
  | { allowed: true }
  | { allowed: false; variable: PilotSeedEnvironmentVariable | typeof PILOT_SEED_LOCAL_MARKER; value: string }

/**
 * Allowed when every deployed-host variable that is set says `staging` and at least one does, or when none is set and
 * `OM_INTEGRATION_TEST` is on. A shell without any marker is refused as `OM_INTEGRATION_TEST` with the value it saw.
 */
export function pilotSeedEnvironment(env: Record<string, string | undefined>): PilotSeedEnvironment {
  let staging = false
  for (const variable of PILOT_SEED_ENVIRONMENT_VARIABLES) {
    const value = (env[variable] ?? '').trim()
    if (value === '') continue
    if (value.toLowerCase() !== 'staging') return { allowed: false, variable, value }
    staging = true
  }
  if (staging) return { allowed: true }
  const local = (env[PILOT_SEED_LOCAL_MARKER] ?? '').trim()
  if (ON_VALUES.includes(local.toLowerCase())) return { allowed: true }
  return { allowed: false, variable: PILOT_SEED_LOCAL_MARKER, value: local }
}

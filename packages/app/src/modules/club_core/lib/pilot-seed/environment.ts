// Where `club_core seed-pilot` may run (pilot club seed spec PL-REQ-02, PL-D02, Q-PL01; #968): an allow-list, never a
// deny-list. A deployed host always sets one of its variables (Railway sets `RAILWAY_ENVIRONMENT_NAME`, the VPS Compose
// file requires `VEREINO_ENVIRONMENT`), so "neither set" is a developer machine or the integration runner. Every set
// variable must say `staging` (trimmed, case-insensitive); anything else is refused with the value it saw. There is no
// override flag. Pure: the environment is passed in.

export const PILOT_SEED_ENVIRONMENT_VARIABLES = ['VEREINO_ENVIRONMENT', 'RAILWAY_ENVIRONMENT_NAME'] as const
export type PilotSeedEnvironmentVariable = (typeof PILOT_SEED_ENVIRONMENT_VARIABLES)[number]

export type PilotSeedEnvironment =
  { allowed: true } | { allowed: false; variable: PilotSeedEnvironmentVariable; value: string }

/** Allowed when every deployed-host variable that is set says `staging`, or none is set. */
export function pilotSeedEnvironment(env: Record<string, string | undefined>): PilotSeedEnvironment {
  for (const variable of PILOT_SEED_ENVIRONMENT_VARIABLES) {
    const value = (env[variable] ?? '').trim()
    if (value !== '' && value.toLowerCase() !== 'staging') return { allowed: false, variable, value }
  }
  return { allowed: true }
}

// The request-origin check of an e-mail link Vereino builds itself (#1329). The platform's `getSecurityEmailBaseUrl`
// accepts only the exact origins of `APP_URL`, `NEXT_PUBLIC_APP_URL` and `APP_ALLOWED_ORIGINS`, so a request on a
// club's own address (`<slug>.<club domain>`, many clubs spec DD-M02) was refused with a 500. A link Vereino builds on
// the club's address (REQ-M03) is checked against the same list plus that one club origin: still exact, no wildcard,
// so another club's address or a foreign host stays refused. Pure: the environment is passed in.

type Env = Readonly<Record<string, string | undefined>>

/**
 * The environment for the platform's `assertAllowedAppOrigin` with the origin of `linkBase` added to
 * `APP_ALLOWED_ORIGINS`, or null when `APP_URL` is unset: the platform then checks nothing either (a development
 * instance), and adding one origin would make its empty allow-list refuse every other host.
 */
export function originCheckEnv(env: Env, linkBase: string | null | undefined): Env | null {
  if (!env.APP_URL?.trim()) return null
  const origin = originOf(linkBase)
  if (!origin) return env
  const allowed = [env.APP_ALLOWED_ORIGINS?.trim(), origin].filter((value) => Boolean(value)).join(',')
  return { ...env, APP_ALLOWED_ORIGINS: allowed }
}

function originOf(value: string | null | undefined): string | null {
  if (!value?.trim()) return null
  try {
    return new URL(value).origin
  } catch {
    return null
  }
}

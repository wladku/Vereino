// The club a password reset request is for (many clubs spec, *Same e-mail in two clubs*; #1384). One e-mail may hold an
// account in several clubs (D-054, E39), and the platform reset resets whichever of them the database returns first.
// The club comes from the request: the host's club on a club address, else the form's `tenantId`, else the sign-in
// page's remembered tenant (`om_login_tenant`). Each is a hint, never authorization: the reset e-mail always goes to the
// account's own address, so a wrong hint can only send that person a link for one of their own accounts. Pure.

/** The cookie (and `localStorage` key) where the platform sign-in page remembers its tenant. */
export const LOGIN_TENANT_COOKIE = 'om_login_tenant'

/** The query parameter the sign-in and reset pages read their tenant hint from (platform `auth/lib/tenantHint.ts`). */
export const TENANT_HINT_PARAM = 'tenant'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The value as a tenant id, or null when it is missing or not a UUID (a malformed hint is no hint). */
export function tenantHintValue(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return UUID.test(trimmed) ? trimmed.toLowerCase() : null
}

/** The tenant the reset is for: the host's club, else the form's `tenantId`, else the remembered tenant; or null. */
export function resetTenantHint(sources: { host?: unknown; form?: unknown; cookie?: unknown }): string | null {
  return tenantHintValue(sources.host) ?? tenantHintValue(sources.form) ?? tenantHintValue(sources.cookie)
}

/** The value of one cookie in a `Cookie` header, if any. */
export function cookieValue(header: string | null | undefined, name: string): string | undefined {
  for (const entry of (header ?? '').split(';')) {
    const [key, ...value] = entry.trim().split('=')
    if (key !== name) continue
    try {
      return decodeURIComponent(value.join('='))
    } catch {
      return undefined
    }
  }
  return undefined
}

/**
 * The accounts that get a reset e-mail: the hinted club's account when it has one; otherwise every account of the
 * e-mail, one e-mail each naming its club (owner default on #1384, Q2 (a)), so no account is ever picked arbitrarily.
 * Ordered by tenant id, so the e-mails go out in a stable order.
 */
export function resetTargets<T extends { tenantId?: string | null }>(hinted: T | null, all: readonly T[]): T[] {
  if (hinted) return [hinted]
  return [...all].sort((a, b) => (a.tenantId ?? '').localeCompare(b.tenantId ?? ''))
}

/**
 * Where `/reset` on a club's address goes (option (c) of #631: the reset stays on `APP_URL`): the same page on
 * `APP_URL`, carrying the host club's tenant as `?tenant=` so the request still reaches that club's account. Null when
 * `APP_URL` is unset.
 */
export function clubResetRedirect(input: { appUrl: string | undefined; hostTenantId: string | null }): string | null {
  const appUrl = input.appUrl?.trim().replace(/\/+$/, '')
  if (!appUrl) return null
  const tenant = tenantHintValue(input.hostTenantId)
  return tenant ? `${appUrl}/reset?${TENANT_HINT_PARAM}=${encodeURIComponent(tenant)}` : `${appUrl}/reset`
}

/** The longest raw reset token the club-framed password page looks up (the platform issues 64 hex characters). */
export const SETUP_TOKEN_MAX_LENGTH = 256

/** Whether a raw token is worth looking up: the platform's minimum of 10 characters, at most `SETUP_TOKEN_MAX_LENGTH`. */
export function setupTokenShape(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length >= 10 && raw.length <= SETUP_TOKEN_MAX_LENGTH
}

/**
 * The tenant whose invited account the password-setup page `/reset/{token}` may show its club for (#1947): on a club's
 * address that club's tenant (from the approved host lookup), and only when a `?tenant=` hint, if any, names the same
 * one; elsewhere (`APP_URL`) the hint. Null shows the platform page as it is. The tenant only narrows the token lookup:
 * the token itself must still be live and belong to an invited account of that tenant before anything of the club shows.
 */
export function passwordSetupTenant(input: {
  onClubHost: boolean
  hostTenantId: unknown
  hint: unknown
}): string | null {
  const hint = tenantHintValue(input.hint)
  if (!input.onClubHost) return hint
  const host = tenantHintValue(input.hostTenantId)
  if (!host) return null
  return hint === null || hint === host ? host : null
}

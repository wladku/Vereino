'use client'
// The club a password reset is for (#1384): the reset page opened with `?tenant=` (from a club's address, which moves
// `/reset` to `APP_URL`) remembers that tenant as the platform sign-in page does with its own `?tenant=` — the
// `om_login_tenant` cookie and `localStorage` key — so `POST /api/auth/reset` narrows the reset to that club and the
// sign-in page after the reset shows the same club. A hint only, never authorization. Renders nothing.
import { useEffect } from 'react'
import { LOGIN_TENANT_COOKIE } from '../lib/password-reset'

/** The platform sign-in page's lifetime of the remembered tenant (`auth/frontend/login.tsx`): 14 days. */
const LOGIN_TENANT_MAX_AGE = 60 * 60 * 24 * 14

export function ResetTenantHint({ tenantId }: { tenantId: string | null }) {
  useEffect(() => {
    if (!tenantId) return
    window.localStorage.setItem(LOGIN_TENANT_COOKIE, tenantId)
    document.cookie = `${LOGIN_TENANT_COOKIE}=${encodeURIComponent(tenantId)}; path=/; max-age=${String(LOGIN_TENANT_MAX_AGE)}; samesite=lax`
  }, [tenantId])
  return null
}

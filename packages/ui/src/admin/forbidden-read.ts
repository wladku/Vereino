// A read that expects a refusal (#938): a backend dashboard widget whose route also needs a club grant (`club_admin`,
// `treasurer`), which no feature check shows, so its mount cannot tell beforehand whether the caller may read it — the
// platform superadmin holds every feature but no grant. The platform `QueryProvider` raises its "Access denied" toast
// for every react-query error whose `status` is 403 (lesson `query-error-with-403-status-raises-platform-toast`), even
// when the request disabled `x-om-forbidden-redirect`. Such a query resolves the refusal to `null` instead of throwing,
// and the widget renders its no-access state for `null`. Pure: the read is passed in.

/** The request header that keeps the platform `apiFetch` from raising its own toast on a 403 the caller handles. */
export const OWN_FORBIDDEN_HEADERS: Readonly<Record<string, string>> = { 'x-om-forbidden-redirect': '0' }

/** Whether `error` is an HTTP refusal (`status` 403), as the platform API client throws it. */
export function isForbiddenError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { status?: unknown }).status === 403
}

/** Runs `read`; a 403 resolves to `null` (the caller's no-access state), any other failure is thrown as it came. */
export async function nullWhenForbidden<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read()
  } catch (error: unknown) {
    if (isForbiddenError(error)) return null
    throw error
  }
}

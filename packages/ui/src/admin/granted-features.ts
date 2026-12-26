// Which features the signed-in user holds, for hiding actions the server would refuse anyway (people life-cycle spec
// REQ-L14: the empty-picker hint offers a create path only with the creating feature). Wildcard-aware like the
// platform's own check. Authorization stays on the routes and commands. `use-granted-features.tsx` is the hook.
import { requestEffect, type EffectCallback, type Timers } from '#src/admin/request-effect'
import type { MemberFeatureCheck } from '#src/member/member-nav-features'

/** Whether `granted` (the platform feature-check answer) covers `feature`: exact, `*`, or a `module.*` wildcard. */
export function grantsFeature(granted: readonly string[], feature: string): boolean {
  return granted.some(
    (entry) => entry === '*' || entry === feature || (entry.endsWith('.*') && feature.startsWith(entry.slice(0, -1))),
  )
}

/** The parts of an `apiCall` answer to `POST /api/auth/feature-check` that `grantedFromFeatureCheck` reads. */
export type FeatureCheckAnswer = { ok: boolean; status: number; result?: { granted?: unknown } | null }

/** Thrown by `grantedFromFeatureCheck` when the check failed (5xx, no answer), so a query retries it (#2015). */
export class FeatureCheckFailedError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`feature_check_failed_${String(status)}`)
    this.status = status
    this.name = 'FeatureCheckFailedError'
  }
}

/**
 * The granted features of a feature-check answer. A refusal (a 4xx, such as a signed-out caller) grants nothing; a
 * failure (a 5xx or a status below 400 that is not ok) throws `FeatureCheckFailedError`, so a widget that reads the check
 * through react-query retries it instead of hiding itself for good on one dropped request (#2015). A network error
 * already rejects the `apiCall` itself.
 */
export function grantedFromFeatureCheck(answer: FeatureCheckAnswer): string[] {
  if (answer.ok) return Array.isArray(answer.result?.granted) ? answer.result.granted.map(String) : []
  if (answer.status >= 400 && answer.status < 500) return []
  throw new FeatureCheckFailedError(answer.status)
}

/** How often a widget's feature-check query retries a failed check before it shows its error state (#2015). */
export const FEATURE_CHECK_RETRIES = 2

export type FeatureGrants<F extends string> = { readonly [K in F]: boolean } & { readonly loaded: boolean }

/** One flag per asked feature; all false (and `loaded` false) until the check has answered. */
export function featureGrants<F extends string>(
  features: readonly F[],
  granted: readonly string[] | null,
): FeatureGrants<F> {
  const flags = Object.fromEntries(features.map((feature) => [feature, grantsFeature(granted ?? [], feature)]))
  return { ...flags, loaded: granted !== null } as FeatureGrants<F>
}

/** The effect that runs the check (`featureCheckOver`) once per feature list; a refused or failed check grants nothing. */
export function featureCheckEffect(input: {
  features: readonly string[]
  check: MemberFeatureCheck
  onGranted: (granted: readonly string[]) => void
  timers?: Timers
}): EffectCallback {
  return requestEffect({
    delayMs: 0,
    request: () => input.check(input.features),
    onSuccess: (granted) => {
      input.onGranted(granted ?? [])
    },
    onFailure: () => {
      input.onGranted([])
    },
    timers: input.timers,
  })
}

/** The effect's dependencies: the feature list by value, and the check. */
export function featureCheckDeps(features: readonly string[], check: MemberFeatureCheck): readonly unknown[] {
  return [features.join('\n'), check]
}

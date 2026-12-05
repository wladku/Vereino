// A lazy entry to the second-factor gate for other modules (guardian account spec phase 1, #1139): `account_links`
// wraps the session it issues on a club switch or link with the same gate as the password sign-in (BR-GA7). The gate
// imports `next/server`, which the foundation's public entry must not load (the CLI and the workers import it), so it
// is loaded on first use.
import type { withSecondFactor as WithSecondFactor } from './gate'

/** `withSecondFactor` of `gate.ts`: runs `handler` and applies the second-factor gate to its sign-in answer. */
export async function withSecondFactorGate(
  ...args: Parameters<typeof WithSecondFactor>
): ReturnType<typeof WithSecondFactor> {
  const { withSecondFactor } = await import('./gate')
  return withSecondFactor(...args)
}

// The optional social sign-in mapping (guardian account spec *Reuse and Ownership Map*, DD-GA03; #1140). Kept apart
// from `identity.ts` and free of imports: the foundation index re-exports it, and that index is loaded by command and
// subscriber registries outside Next.js, where `identity.ts` (with `next/server` and the platform's redirect helper)
// cannot load.

/**
 * DI token of the optional social sign-in mapping. `account_links` registers it; foundation never imports that module.
 * Without it a link of another club stays refused.
 */
export const SOCIAL_SIGN_IN_TOKEN = 'account_links.socialSignIn'

export type SocialSignInMapping = {
  /**
   * The user of club `tenantId` that belongs to the same account as `found` (the link's user, read in the link's own
   * club), with that club's scope; null when the person has no linked account there.
   */
  userInClub(
    found: { userId: string; tenantId: string; organizationId: string },
    tenantId: string,
  ): Promise<{ userId: string; tenantId: string; organizationId: string } | null>
}

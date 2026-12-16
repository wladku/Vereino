// The access refusal of a sessionless public intake (#1233, security report M-2; owner approval of the seam on #1233 and
// #1255, 2026-12-06; renamed in #1529, club access state spec REQ-AS06): the optional DI service `clubCore.publicIntake`
// of `club_core`, registered only while its access restrictions are active, answers 403 `club_unavailable` for a club
// that is restricted (read-only or due for deletion), so no new person's data reaches it. The public flows that take a
// new person's data (section applications, open event entries, facility rental requests, order links and the
// confirmation of each) call `assertClubTakesPublicData` once they have narrowed to the club the slug or token named.
// Without the service (restrictions off) nothing is refused.

/** The DI name of the optional service. */
export const PUBLIC_INTAKE_SERVICE = 'clubCore.publicIntake'

/** The club a sessionless public intake has narrowed to. */
export type PublicIntakeScope = { tenantId: string; organizationId: string }

/** The service behind `PUBLIC_INTAKE_SERVICE`. */
export type PublicIntakeGuard = {
  /** Throws 403 `club_unavailable` when the club takes no new person's data; returns otherwise. */
  assertOpen(scope: PublicIntakeScope): Promise<void>
}

/** The part of a DI container the check needs. */
export type PublicIntakeContainer = {
  hasRegistration(name: string): boolean
  resolve(name: string): unknown
}

/** Refuses the intake when the optional service is registered and refuses the club; returns otherwise. */
export async function assertClubTakesPublicData(
  container: PublicIntakeContainer,
  scope: PublicIntakeScope,
): Promise<void> {
  if (!container.hasRegistration(PUBLIC_INTAKE_SERVICE)) return
  await (container.resolve(PUBLIC_INTAKE_SERVICE) as PublicIntakeGuard).assertOpen(scope)
}

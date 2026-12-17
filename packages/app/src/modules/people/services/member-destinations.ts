// The `/club` member destinations other modules declare (#1700, D-067 PC-4; rules in `lib/member-destinations.ts`).
// A module registers a declaration from its `di.ts` with `registerMemberDestination` (checked at boot) or as a plain
// `asValue` under `people.memberDestination.<id>`; `memberDestinationsFor` lists the valid ones whose features the
// signed-in user holds in the session's scope. Feature checks go through the platform `rbacService`, never role names.
import { asValue, type AwilixContainer } from 'awilix'
import type { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'
import {
  declaredFeatures,
  memberDestinationIds,
  memberDestinationProblem,
  memberDestinationToken,
  visibleMemberDestinations,
  type MemberDestinationDeclaration,
  type MemberDestinationItem,
} from '../lib/member-destinations'

/** Registers a declaration in a module's `di.ts`; throws on an invalid one so the mistake shows at boot. */
export function registerMemberDestination(container: AwilixContainer, declaration: MemberDestinationDeclaration): void {
  const problem = memberDestinationProblem(declaration)
  if (problem) throw new Error(`[internal] member destination ${declaration.id}: ${problem}`)
  container.register({ [memberDestinationToken(declaration.id)]: asValue(declaration) })
}

/** The declared destinations the user may see in the scope, in order; empty when no module declares one. */
export async function memberDestinationsFor(
  container: AwilixContainer,
  userId: string,
  scope: { tenantId: string; organizationId: string },
): Promise<MemberDestinationItem[]> {
  const declarations = memberDestinationIds(Object.keys(container.registrations)).map((id) => ({
    id,
    value: container.resolve<unknown>(memberDestinationToken(id)),
  }))
  if (declarations.length === 0) return []
  const rbac = container.resolve<RbacService>('rbacService')
  const granted = new Set<string>()
  for (const feature of declaredFeatures(declarations)) {
    if (await rbac.userHasAllFeatures(userId, [feature], scope)) granted.add(feature)
  }
  return visibleMemberDestinations(declarations, granted)
}

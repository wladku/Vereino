// The store app's operator side (Google Play spec DD-GP04, REQ-GP03; #1191): the origins of every live club for
// `club_core list-origins`. Shell only, never from a request: the cross-tenant slug listing approved as Q-GP04 on #1119.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { listLiveClubSlugs } from '../data/queries'
import { clubOrigins } from '../lib/store-app'

/** The sorted origins of every live club on the configured club domain (empty without one). */
export async function liveClubOrigins(
  container: AwilixContainer,
  env: Readonly<Record<string, string | undefined>>,
): Promise<string[]> {
  const em = container.resolve<EntityManager>('em').fork()
  return clubOrigins(await listLiveClubSlugs(em), env)
}

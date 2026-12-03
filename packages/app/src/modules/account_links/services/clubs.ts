// What `account_links` reads about a club (guardian account spec *Reuse and Ownership Map*; #1139), through
// `club_core`'s DI services (`import type` only, read with `hasRegistration`): the club a request's host names or a
// person typed — the D-024 public-slug lookup `clubCorePublicSite.clubForHost`, new callers approved as Q-GA01 — and,
// in one club's trusted scope, its display data (name, short name, colour) and its address. Nothing else leaves.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { clubAccent, clubOrigin, type ClubAccent } from '@vereino/core'
import type { ClubCorePublicSite } from '../../club_core/services/public-site'
import type { ClubCoreSettingsService } from '../../club_core/services/settings'
import type { ClubScope } from '../data/queries'
import { slugFromHost } from '../lib/rules'

const PUBLIC_SITE = 'clubCorePublicSite'
const SETTINGS = 'clubCoreSettings'

/** The club behind a public slug (D-024), or null for a slug that names no club or without `club_core`. */
export async function clubForSlug(container: AwilixContainer, slug: string | null): Promise<ClubScope | null> {
  if (!slug || !container.hasRegistration(PUBLIC_SITE)) return null
  const club = await container.resolve<ClubCorePublicSite>(PUBLIC_SITE).clubForHost(slug)
  return club ? { tenantId: club.tenantId, organizationId: club.organizationId } : null
}

/** The club whose address a request reached (`Host` only, never a client-sent club header), or null. */
export async function clubOfRequest(container: AwilixContainer, request: Request): Promise<ClubScope | null> {
  return clubForSlug(container, slugFromHost(request.headers.get('host'), process.env))
}

export type ClubDisplay = {
  name: string
  shortName: string
  /** The club's address (`<scheme>//<slug>.<club domain>`), or null while it has no public slug. */
  origin: string | null
  accent: ClubAccent | null
}

/** A club's display data, read in its own trusted scope; `em` is the caller's when given. */
export async function clubDisplay(
  container: AwilixContainer,
  scope: ClubScope,
  em?: EntityManager,
): Promise<ClubDisplay> {
  if (!container.hasRegistration(SETTINGS)) return { name: '', shortName: '', origin: null, accent: null }
  const service = container.resolve<ClubCoreSettingsService>(SETTINGS)
  const [settings, organizationName] = await Promise.all([service.get(scope, em), service.organizationName(scope, em)])
  const name = organizationName ?? settings.values.shortName ?? ''
  return {
    name,
    shortName: settings.values.shortName ?? name,
    origin: clubOrigin(settings.publicSettings.publicSlug, process.env),
    accent: clubAccent(settings.publicSettings.accentColor),
  }
}

// The club around an invited person's password page (#1947): its name, logo and colour, for a club whose tenant and
// organization are already trusted — the page found them through the invited account's own password-setup token
// (`foundation` `invitedPasswordSetupScope`), so no slug lookup runs here. A club that publishes its page answers as its
// public header does (the logo through the public logo route); one that does not still has its name and colour, with
// the initial of the name in place of the logo, because the public logo route serves published clubs only. A scope
// without a stored club settings row answers null: the operator and the library tenants hold none (`tenantHoldsClub`),
// and every club made by `club_core create-club` has one; such a page then stays the platform's, naming no club.
import type { AwilixContainer } from 'awilix'
import { clubAccent, type ClubAccent } from '@vereino/core'
import { nameInitial } from '../lib/files'
import type { ClubCorePublicSite, PublicLogo } from './public-site'
import type { ClubCoreSettingsService, ClubSettingsScope } from './settings'

export type ClubBrand = { name: string; logo: PublicLogo; accent: ClubAccent | null }

export async function clubBrandForScope(
  container: AwilixContainer,
  scope: ClubSettingsScope,
): Promise<ClubBrand | null> {
  const frame = await container.resolve<ClubCorePublicSite>('clubCorePublicSite').clubFrameForScope(scope)
  if (frame.status === 'ok') {
    const { name, logo, accent } = frame.value.club
    return { name, logo, accent }
  }
  const settings = container.resolve<ClubCoreSettingsService>('clubCoreSettings')
  const snapshot = await settings.get(scope)
  if (snapshot.updatedAt === null) return null
  const name = snapshot.values.shortName || (await settings.organizationName(scope))
  if (!name) return null
  return {
    name,
    logo: { url: null, source: 'initial', initial: nameInitial(name) },
    accent: clubAccent(snapshot.publicSettings.accentColor),
  }
}

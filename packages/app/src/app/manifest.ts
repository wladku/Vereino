// The web app manifest of the request's address (D-045, E31-S01 #873): Next.js serves it at `/manifest.webmanifest` and
// links it from every page. A club's address carries the club's name, colour and logo while the club publishes its page;
// any other address carries Vereino's name and mark (`club_core/lib/web-app.ts`). The instance's own address starts at
// the club finder, the store app's start URL (Google Play spec DD-GP01, REQ-GP02; #1191); every other address at
// `/club`. Sessionless: browsers fetch the manifest without cookies, and it names no person.
import type { MetadataRoute } from 'next'
import { headers } from 'next/headers'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { PRODUCT_NAME } from '@/lib/metadata'
import { requestHost } from '@/modules/club_core/lib/club-host'
import { webAppStartUrl } from '@/modules/club_core/lib/store-app'
import { WEB_APP_START_URL, webAppManifest } from '@/modules/club_core/lib/web-app'
import { requestWebApp } from '@/modules/club_core/services/web-app'

export const dynamic = 'force-dynamic'

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { locale, t } = await resolveTranslations()
  const { identity } = await requestWebApp(t('app.metadata.title', PRODUCT_NAME))
  const host = requestHost((await headers()).get('host'), process.env)
  return webAppManifest(identity, locale, webAppStartUrl(host, WEB_APP_START_URL))
}

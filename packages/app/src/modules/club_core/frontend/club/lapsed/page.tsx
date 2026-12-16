// `/club/lapsed` (club access state spec REQ-AS04, #1529; moved from the pilot register, *UI* → message page, REQ-PR12,
// #1027): "Pilotaż klubu zakończył się — skontaktuj się z administratorem klubu", with the club's public contact phone
// (its own settings, read in the caller's club scope) and sign-out. Phone first: one column, large touch targets, no
// other request from the browser (every club API answers 403 to this user while the club is restricted). The links to
// the profile and the leave page keep the data-subject rights (consents, correction, departure and erasure) reachable
// in every restriction stage (#1233, security report M-1).
import { getAuthFromCookies } from '@open-mercato/shared/lib/auth/server'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { createLogger } from '@open-mercato/shared/lib/logger'
import Link from 'next/link'
import { Button } from '@open-mercato/ui/primitives/button'
import type { ClubCoreSettingsService } from '../../../services/settings'

const logger = createLogger('club_core').child({ component: 'access-restricted-page' })

type ClubContact = { name: string | null; phone: string | null }

async function clubContact(): Promise<ClubContact> {
  const auth = await getAuthFromCookies()
  if (!auth?.tenantId || !auth.orgId) return { name: null, phone: null }
  try {
    const container = await createRequestContainer()
    const settings = container.resolve<ClubCoreSettingsService>('clubCoreSettings')
    const club = { tenantId: auth.tenantId, organizationId: auth.orgId }
    const snapshot = await settings.get(club)
    return { name: await settings.organizationName(club), phone: snapshot.publicSettings.contactPhone }
  } catch (error: unknown) {
    logger.warn('Lapsed page: the club contact could not be read', { err: error })
    return { name: null, phone: null }
  }
}

export default async function ClubLapsedPage() {
  const { t } = await resolveTranslations()
  const contact = await clubContact()
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-16">
      <section
        className="border-border bg-card flex flex-col gap-4 rounded-lg border p-5"
        aria-labelledby="pilot-lapsed-title"
        data-testid="pilot-lapsed-page"
      >
        <h1 id="pilot-lapsed-title" className="text-xl font-semibold">
          {t('club_core.access.lapsedPage.title', 'The club’s pilot has ended')}
        </h1>
        {contact.name ? (
          <p className="text-muted-foreground text-sm" data-testid="pilot-lapsed-club">
            {contact.name}
          </p>
        ) : null}
        <p className="text-base">
          {t(
            'club_core.access.lapsedPage.body',
            'Access to the club in Vereino is paused. Contact the club’s administrator: they can restore it.',
          )}
        </p>
        {contact.phone ? (
          <Button asChild className="min-h-11 w-full">
            <a href={`tel:${contact.phone.replace(/\s+/g, '')}`} data-testid="pilot-lapsed-phone">
              {t('club_core.access.lapsedPage.call', 'Call the club: {phone}', { phone: contact.phone })}
            </a>
          </Button>
        ) : null}
      </section>
      <section
        className="border-border bg-card flex flex-col gap-4 rounded-lg border p-5"
        aria-labelledby="pilot-lapsed-rights-title"
        data-testid="pilot-lapsed-rights"
      >
        <h2 id="pilot-lapsed-rights-title" className="text-lg font-semibold">
          {t('club_core.access.lapsedPage.rightsTitle', 'Your data')}
        </h2>
        <p className="text-base">
          {t(
            'club_core.access.lapsedPage.rightsBody',
            'You can still see and correct your data, withdraw consents and ask to leave the club or to have your data erased.',
          )}
        </p>
        <Button asChild variant="outline" className="text-foreground min-h-11 w-full">
          <Link href="/club/profile" data-testid="pilot-lapsed-profile">
            {t('club_core.access.lapsedPage.profile', 'Your data and consents')}
          </Link>
        </Button>
        <Button asChild variant="outline" className="text-foreground min-h-11 w-full">
          <Link href="/club/profile/leave" data-testid="pilot-lapsed-leave">
            {t('club_core.access.lapsedPage.leave', 'Leave the club or erase your data')}
          </Link>
        </Button>
      </section>
      <form action="/api/auth/logout" method="POST">
        <Button type="submit" variant="outline" className="text-foreground min-h-11 w-full">
          {t('club_core.access.lapsedPage.signOut', 'Sign out')}
        </Button>
      </form>
    </main>
  )
}

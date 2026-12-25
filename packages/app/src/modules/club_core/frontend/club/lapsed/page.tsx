// `/club/lapsed` (club access state spec REQ-AS04, #1529; moved from the pilot register, *UI* → message page, REQ-PR12,
// #1027): "Pilotaż klubu zakończył się — skontaktuj się z administratorem klubu", with the club's public contact phone
// (its own settings, read in the caller's club scope) and sign-out. Phone first: one column, large touch targets, no
// other request from the browser (every club API answers 403 to this user while the club is restricted). The links to
// the profile and the leave page keep the data-subject rights (consents, correction, departure and erasure) reachable
// in every restriction stage (#1233, security report M-1). The title names the restriction's cause (#1953): the pilot
// ended, or (for an overdue payment) only that access is paused.
import { getAuthFromCookies } from '@open-mercato/shared/lib/auth/server'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { createLogger } from '@open-mercato/shared/lib/logger'
import Link from 'next/link'
import { Button } from '@open-mercato/ui/primitives/button'
import type { RestrictionCause } from '../../../lib/access-state'
import { CLUB_CORE_ACCESS_STATE, type ClubCoreAccessState } from '../../../services/access-state'
import type { ClubCoreSettingsService } from '../../../services/settings'

const logger = createLogger('club_core').child({ component: 'access-restricted-page' })

type ClubContact = { name: string | null; phone: string | null; cause: RestrictionCause | null }

const NO_CONTACT: ClubContact = { name: null, phone: null, cause: null }

async function clubContact(): Promise<ClubContact> {
  const auth = await getAuthFromCookies()
  if (!auth?.tenantId || !auth.orgId) return NO_CONTACT
  try {
    const container = await createRequestContainer()
    const settings = container.resolve<ClubCoreSettingsService>('clubCoreSettings')
    const club = { tenantId: auth.tenantId, organizationId: auth.orgId }
    const snapshot = await settings.get(club)
    // The cause only picks the title: a failed read keeps the contact and shows the default title.
    const view = await container
      .resolve<ClubCoreAccessState>(CLUB_CORE_ACCESS_STATE)
      .viewOf(club)
      .catch((error: unknown) => {
        logger.warn('Lapsed page: the restriction cause could not be read', { err: error })
        return null
      })
    return {
      name: await settings.organizationName(club),
      phone: snapshot.publicSettings.contactPhone,
      cause: view?.restrictionCause ?? null,
    }
  } catch (error: unknown) {
    logger.warn('Lapsed page: the club contact could not be read', { err: error })
    return NO_CONTACT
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
          {contact.cause === 'payment_overdue'
            ? t('club_core.access.lapsedPage.paymentOverdueTitle', 'Access to the club is paused')
            : t('club_core.access.lapsedPage.title', 'The club’s pilot has ended')}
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

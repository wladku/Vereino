// `/club/lapsed` (pilot register spec *UI* → message page, REQ-PR12; #1027): "Pilot klubu zakończył się — skontaktuj się
// z administratorem klubu", with the club's public contact phone (its own settings, read in the caller's club scope)
// and sign-out. Phone first: one column, large touch targets, no other request from the browser (every club API answers
// 403 to this user while the club is read-only).
import { getAuthFromCookies } from '@open-mercato/shared/lib/auth/server'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { Button } from '@open-mercato/ui/primitives/button'
import type { ClubCoreSettingsService } from '../../../../club_core/services/settings'

const logger = createLogger('pilot_register').child({ component: 'lapsed-page' })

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
    <main className="mx-auto flex min-h-[70vh] w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
      <section
        className="border-border bg-card flex flex-col gap-4 rounded-lg border p-5"
        aria-labelledby="pilot-lapsed-title"
        data-testid="pilot-lapsed-page"
      >
        <h1 id="pilot-lapsed-title" className="text-xl font-semibold">
          {t('pilot_register.lapsedPage.title', 'The club’s pilot has ended')}
        </h1>
        {contact.name ? (
          <p className="text-muted-foreground text-sm" data-testid="pilot-lapsed-club">
            {contact.name}
          </p>
        ) : null}
        <p className="text-base">
          {t(
            'pilot_register.lapsedPage.body',
            'Access to the club in Vereino is paused. Contact the club’s administrator: they can restore it.',
          )}
        </p>
        {contact.phone ? (
          <Button asChild className="min-h-11 w-full">
            <a href={`tel:${contact.phone.replace(/\s+/g, '')}`} data-testid="pilot-lapsed-phone">
              {t('pilot_register.lapsedPage.call', 'Call the club: {phone}', { phone: contact.phone })}
            </a>
          </Button>
        ) : null}
        <form action="/api/auth/logout" method="POST">
          <Button type="submit" variant="outline" className="text-foreground min-h-11 w-full">
            {t('pilot_register.lapsedPage.signOut', 'Sign out')}
          </Button>
        </form>
      </section>
    </main>
  )
}

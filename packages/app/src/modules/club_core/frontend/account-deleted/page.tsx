// `/account-deleted` — "The account was deleted" (Google Play spec J-GP03 step 2, DD-GP06; E40-S03 #1192): where
// "Delete account" lands after the login was deleted and the session cookies cleared. Static and sessionless: it says
// what happened and what the club keeps, and leads to the club finder on the instance's address (inside the store app
// the person can open another club from there). It looks nothing up and names no person.
import Link from 'next/link'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { DOCUMENT_LINK_CLASS } from '../../components/VereinoDocument'
import { ACCOUNT_DELETION_PATH, CLUB_FINDER_PATH } from '../../lib/store-app'

export default async function AccountDeletedPage() {
  const { t } = await resolveTranslations()
  const appUrl = process.env.APP_URL?.trim().replace(/\/+$/, '') ?? ''
  return (
    <main className="bg-background text-foreground flex min-h-svh justify-center px-4 py-10">
      <div className="flex w-full max-w-md flex-col gap-4" data-testid="account-deleted">
        <h1 className="text-2xl font-semibold" aria-live="polite">
          {t('club_core.accountDeleted.title')}
        </h1>
        <p className="text-sm leading-relaxed">{t('club_core.accountDeleted.body')}</p>
        <p className="text-muted-foreground text-sm leading-relaxed">{t('club_core.accountDeleted.kept')}</p>
        <Link
          href={`${appUrl}${CLUB_FINDER_PATH}`}
          className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-11 w-full items-center justify-center rounded-md px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
          data-testid="account-deleted-finder"
        >
          {t('club_core.accountDeleted.finder')}
        </Link>
        <Link href={`${appUrl}${ACCOUNT_DELETION_PATH}`} className={`${DOCUMENT_LINK_CLASS} text-sm`}>
          {t('club_core.accountDeleted.more')}
        </Link>
      </div>
    </main>
  )
}

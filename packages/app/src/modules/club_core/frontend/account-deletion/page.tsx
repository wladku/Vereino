// `/account-deletion` — "Deleting your account in the Vereino app" (Google Play spec REQ-GP07, J-GP04, GP-AC-08;
// #1191): the public page the store's Data safety form links. It names the app and its publisher, explains what is
// deleted and what the club keeps, leads through the club finder to the person's club ("Sign in and delete the
// account"; until phase 2 adds "Delete account" that is "Leave the club", where the club is asked to delete the account
// and data) and names the operator's address for a person who cannot sign in. Static and sessionless; the publisher's
// name and the address come from configuration only (D-055 §5).
import Link from 'next/link'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { DOCUMENT_LINK_CLASS, VereinoDocument } from '../../components/VereinoDocument'
import { ACCOUNT_DELETION_NEXT, CLUB_FINDER_PATH, VEREINO_PRIVACY_PATH, configuredText } from '../../lib/store-app'

const SIGN_IN_HREF = `${CLUB_FINDER_PATH}?next=${encodeURIComponent(ACCOUNT_DELETION_NEXT)}`

export default async function AccountDeletionPage() {
  const { t } = await resolveTranslations()
  const publisher =
    configuredText(process.env, 'VEREINO_STORE_PUBLISHER_NAME') ?? t('club_core.vereinoPrivacy.publisherFallback')
  const email = configuredText(process.env, 'VEREINO_OPERATOR_CONTACT_EMAIL')
  const list = (key: string, items: readonly string[]) => (
    <ul className="list-disc space-y-1 pl-5">
      {items.map((item) => (
        <li key={item}>{t(`club_core.accountDeletion.${key}.${item}`)}</li>
      ))}
    </ul>
  )
  return (
    <VereinoDocument
      testId="account-deletion"
      title={t('club_core.accountDeletion.title')}
      homeLabel={t('club_core.finder.home')}
      intro={<p>{t('club_core.accountDeletion.intro', { publisher })}</p>}
      sections={[
        {
          id: 'steps',
          heading: t('club_core.accountDeletion.steps.heading'),
          body: (
            <>
              <ol className="list-decimal space-y-1 pl-5">
                <li>{t('club_core.accountDeletion.steps.find')}</li>
                <li>{t('club_core.accountDeletion.steps.signIn')}</li>
                <li>{t('club_core.accountDeletion.steps.leave')}</li>
              </ol>
              <p>
                <Link
                  href={SIGN_IN_HREF}
                  className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex min-h-11 w-full items-center justify-center rounded-md px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 sm:w-auto"
                  data-testid="account-deletion-sign-in"
                >
                  {t('club_core.accountDeletion.signIn')}
                </Link>
              </p>
            </>
          ),
        },
        {
          id: 'deleted',
          heading: t('club_core.accountDeletion.deleted.heading'),
          body: list('deleted', ['login', 'sessions', 'social', 'notifications']),
        },
        {
          id: 'kept',
          heading: t('club_core.accountDeletion.kept.heading'),
          body: (
            <>
              {list('kept', ['payments', 'records'])}
              <p>{t('club_core.accountDeletion.kept.why')}</p>
            </>
          ),
        },
        {
          id: 'contact',
          heading: t('club_core.accountDeletion.contact.heading'),
          body: (
            <>
              {email ? (
                <p data-testid="account-deletion-contact">
                  {t('club_core.accountDeletion.contact.body')}{' '}
                  <a href={`mailto:${email}`} className={DOCUMENT_LINK_CLASS}>
                    {email}
                  </a>
                </p>
              ) : (
                <p>{t('club_core.accountDeletion.contact.club')}</p>
              )}
              <p>
                <Link
                  href={VEREINO_PRIVACY_PATH}
                  className={DOCUMENT_LINK_CLASS}
                  data-testid="account-deletion-privacy"
                >
                  {t('club_core.accountDeletion.privacy')}
                </Link>
              </p>
            </>
          ),
        },
      ]}
    />
  )
}
